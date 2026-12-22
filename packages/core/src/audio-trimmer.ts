/**
 * Pure audio trimming, fading, resampling, channel conversion, waveform peak sampling and PCM WAV encoding.
 * No React, DOM, Web Audio API or network calls; the browser tool decodes files with `AudioContext.decodeAudioData`
 * and passes raw `Float32Array` channel buffers in.
 */

export const AUDIO_LIMITS = {
  /** Maximum encoded input file size (300 MB). */
  maxFileBytes: 300 * 1024 * 1024,
  /** Maximum uncompressed float PCM buffer size kept in memory (512 MB, ~134M samples across channels). */
  maxDecodedBytes: 512 * 1024 * 1024,
  /** Above this decoded size the visitor is asked before a file is decoded, if its header says how long it is. */
  warnDecodedBytes: 256 * 1024 * 1024,
  /** Shortest trimmed clip in seconds. */
  minClipSeconds: 0.05,
  /** Maximum gain boost/cut in dB. */
  minGainDb: -24,
  maxGainDb: 24,
} as const;

export type WavBitDepth = 16 | 24;
export type ChannelMode = "original" | "mono" | "stereo";

export interface TrimAudioOptions {
  startSec: number;
  endSec: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  gainDb?: number;
  channelMode?: ChannelMode;
  targetSampleRate?: number;
  bitDepth?: WavBitDepth;
}

export interface WavHeaderInfo {
  audioFormat: number;
  channels: number;
  sampleRate: number;
  byteRate: number;
  blockAlign: number;
  bitsPerSample: number;
  dataBytes: number;
  frameCount: number;
  durationSeconds: number;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Returns a readable error if the file is empty or exceeds the browser size cap, or null when acceptable. */
export function checkAudioFile(bytes: number, label = "This audio file"): string | null {
  if (!(bytes > 0)) return `${label} is empty.`;
  if (bytes > AUDIO_LIMITS.maxFileBytes) {
    return `${label} is ${Math.round(bytes / 1048576)} MB. The limit is ${AUDIO_LIMITS.maxFileBytes / 1048576} MB.`;
  }
  return null;
}

/** The longest audio, in seconds, whose decoded samples fit in `AUDIO_LIMITS.maxDecodedBytes` (4 bytes per sample). */
export function maxAudioSeconds(sampleRate: number, channels: number): number {
  const rate = Math.max(1, Number.isFinite(sampleRate) ? sampleRate : 1);
  const count = Math.max(1, Number.isFinite(channels) ? Math.round(channels) : 1);
  return AUDIO_LIMITS.maxDecodedBytes / (4 * rate * count);
}

/**
 * Returns a readable error when audio of this many frames per channel would not fit in memory once decoded, or null
 * when it fits. The message gives the length of the audio and the longest length that does fit at its rate and channels.
 */
export function checkDecodedAudioSize(frames: number, channels: number, sampleRate: number): string | null {
  const count = Math.max(1, Math.round(channels));
  if (!(frames > 0) || !(sampleRate > 0) || frames * count * 4 <= AUDIO_LIMITS.maxDecodedBytes) return null;
  const fits = Math.floor(maxAudioSeconds(sampleRate, count) / 60);
  const layout = count === 1 ? "mono" : count === 2 ? "stereo" : `${count}-channel`;
  return `This audio is ${formatAudioTime(frames / sampleRate)} long. The tool opens up to about ${fits} minutes of ${layout} sound at ${Math.round(sampleRate).toLocaleString("en-US")} Hz, because it holds the decoded sound in this tab's memory (${AUDIO_LIMITS.maxDecodedBytes / 1048576} MB at most).`;
}

/** Keeps start and end inside `[0, duration]` and at least `minLength` apart. */
export function clampAudioRange(
  start: number,
  end: number,
  duration: number,
  minLength: number = AUDIO_LIMITS.minClipSeconds,
): { start: number; end: number } {
  const total = Math.max(0, Number.isFinite(duration) ? duration : 0);
  const min = Math.min(minLength, total);
  let s = Math.min(Math.max(Number.isFinite(start) ? start : 0, 0), Math.max(0, total - min));
  let e = Math.min(Math.max(Number.isFinite(end) ? end : total, 0), total);
  if (e - s < min) e = Math.min(total, s + min);
  if (e - s < min) s = Math.max(0, e - min);
  return { start: round3(s), end: round3(e) };
}

/** Estimates the exact byte size of an uncompressed RIFF/WAVE PCM file for the given duration and format. */
export function estimateWavBytes(
  durationSeconds: number,
  sampleRate: number,
  channels: number,
  bitDepth: WavBitDepth = 16,
): number {
  const safeDuration = Math.max(0, Number.isFinite(durationSeconds) ? durationSeconds : 0);
  const safeRate = Math.max(1, Math.round(Number.isFinite(sampleRate) ? sampleRate : 44100));
  const safeChannels = Math.max(1, Math.round(Number.isFinite(channels) ? channels : 1));
  const frames = Math.round(safeDuration * safeRate);
  return 44 + frames * safeChannels * (bitDepth / 8);
}

/** Formats seconds as `m:ss.dd` (or `h:mm:ss.dd` when an hour or longer). */
export function formatAudioTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalHundredths = Math.round(safe * 100);
  const hundredths = totalHundredths % 100;
  const totalSeconds = Math.floor(totalHundredths / 100);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad2(mins)}:${pad2(secs)}.${pad2(hundredths)}`
    : `${mins}:${pad2(secs)}.${pad2(hundredths)}`;
}

/** Output filename with `-trimmed.wav` or `.wav` depending on whether the clip was shortened. */
export function buildAudioOutputName(inputName: string, trimmed: boolean): string {
  const base = inputName.replace(/\.[^.]+$/, "").trim() || "audio";
  return trimmed ? `${base}-trimmed.wav` : `${base}.wav`;
}

/** Downsamples multi-channel PCM into `bucketCount` peak amplitudes in `[0, 1]` for waveform display. */
export function computeWaveformPeaks(channels: readonly Float32Array[], bucketCount: number): number[] {
  const count = Math.max(1, Math.floor(bucketCount));
  if (channels.length === 0 || (channels[0]?.length ?? 0) === 0) return Array<number>(count).fill(0);
  const totalFrames = channels[0]!.length;
  const peaks = new Array<number>(count).fill(0);

  for (let b = 0; b < count; b++) {
    const start = Math.floor((b * totalFrames) / count);
    const end = Math.max(start + 1, Math.floor(((b + 1) * totalFrames) / count));
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 256));
    for (let i = start; i < end && i < totalFrames; i += step) {
      for (let ch = 0; ch < channels.length; ch++) {
        const sample = Math.abs(channels[ch]?.[i] ?? 0);
        if (sample > peak) peak = sample;
      }
    }
    peaks[b] = Math.min(1, peak);
  }
  return peaks;
}

/** Converts channel layout to mono (average) or stereo (duplicate mono or keep first two channels). */
export function convertChannels(channels: readonly Float32Array[], mode: ChannelMode): Float32Array[] {
  if (channels.length === 0) throw new Error("This audio has no channels to export.");
  const length = channels[0]!.length;
  if (mode === "original") return channels.map((c) => new Float32Array(c));
  if (mode === "mono") {
    if (channels.length === 1) return [new Float32Array(channels[0]!)];
    const out = new Float32Array(length);
    const scale = 1 / channels.length;
    for (let i = 0; i < length; i++) {
      let sum = 0;
      for (let ch = 0; ch < channels.length; ch++) sum += channels[ch]![i] ?? 0;
      out[i] = sum * scale;
    }
    return [out];
  }
  // stereo
  if (channels.length === 1) return [new Float32Array(channels[0]!), new Float32Array(channels[0]!)];
  return [new Float32Array(channels[0]!), new Float32Array(channels[1]!)];
}

/** Linearly resamples a single channel from `fromRate` to `toRate`. */
export function resampleLinear(channel: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (!Number.isFinite(fromRate) || fromRate <= 0 || !Number.isFinite(toRate) || toRate <= 0) {
    throw new RangeError("Sample rate must be a positive number.");
  }
  if (fromRate === toRate || channel.length === 0) return new Float32Array(channel);
  return resampleWindow(channel, 0, channel.length - 1, fromRate / toRate, 0, resampledLength(channel.length, fromRate, toRate));
}

const resampledLength = (frames: number, fromRate: number, toRate: number) => Math.max(1, Math.round((frames * toRate) / fromRate));

/**
 * The output frames from `from` up to `to`. `channel` holds the input from frame `offset` on, and `last` is the last
 * frame of the whole input.
 */
function resampleWindow(channel: Float32Array, offset: number, last: number, ratio: number, from: number, to: number): Float32Array {
  const out = new Float32Array(to - from);
  for (let i = from; i < to; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = channel[Math.min(idx, last) - offset] ?? 0;
    const b = channel[Math.min(idx + 1, last) - offset] ?? a;
    out[i - from] = a + (b - a) * frac;
  }
  return out;
}

/** What to do with the sound, in whole frames, checked and with every default filled in. */
interface AudioPlan {
  startFrame: number;
  sliceFrames: number;
  gain: number;
  fadeInFrames: number;
  fadeOutFrames: number;
  channelMode: ChannelMode;
  sourceRate: number;
  targetRate: number;
  outFrames: number;
}

function planAudio(channels: readonly Float32Array[], sourceSampleRate: number, options: TrimAudioOptions): AudioPlan {
  if (channels.length === 0 || (channels[0]?.length ?? 0) === 0) {
    throw new Error("This audio file contains no sound samples.");
  }
  if (!Number.isFinite(sourceSampleRate) || sourceSampleRate <= 0) {
    throw new RangeError("Sample rate must be a positive number.");
  }

  const totalFrames = channels[0]!.length;
  const duration = totalFrames / sourceSampleRate;
  const range = clampAudioRange(options.startSec, options.endSec, duration, Math.min(AUDIO_LIMITS.minClipSeconds, duration));
  const startFrame = Math.max(0, Math.min(totalFrames - 1, Math.round(range.start * sourceSampleRate)));
  const endFrame = Math.max(startFrame + 1, Math.min(totalFrames, Math.round(range.end * sourceSampleRate)));
  const sliceFrames = endFrame - startFrame;
  const gainDb = Math.min(AUDIO_LIMITS.maxGainDb, Math.max(AUDIO_LIMITS.minGainDb, options.gainDb ?? 0));
  const fade = (seconds = 0) => Math.min(sliceFrames, Math.max(0, Math.round(seconds * sourceSampleRate)));
  const targetRate = options.targetSampleRate && options.targetSampleRate > 0 ? Math.round(options.targetSampleRate) : Math.round(sourceSampleRate);
  return {
    startFrame,
    sliceFrames,
    gain: gainDb === 0 ? 1 : 10 ** (gainDb / 20),
    fadeInFrames: fade(options.fadeInSec),
    fadeOutFrames: fade(options.fadeOutSec),
    channelMode: options.channelMode ?? "original",
    sourceRate: sourceSampleRate,
    targetRate,
    outFrames: targetRate === Math.round(sourceSampleRate) ? sliceFrames : resampledLength(sliceFrames, sourceSampleRate, targetRate),
  };
}

/** The finished sound from output frame `from` up to `to`. The result does not depend on how the sound is divided. */
function renderFrames(channels: readonly Float32Array[], plan: AudioPlan, from: number, to: number): Float32Array[] {
  const { startFrame, sliceFrames, gain, fadeInFrames, fadeOutFrames, sourceRate, targetRate } = plan;
  const resample = targetRate !== Math.round(sourceRate);
  const ratio = sourceRate / targetRate;
  // The input frames that these need. Resampling also looks at the frame after each.
  const first = resample ? Math.min(Math.floor(from * ratio), sliceFrames - 1) : from;
  const end = resample ? Math.min(Math.floor((to - 1) * ratio) + 2, sliceFrames) : to;

  const sliced = channels.map((ch) => {
    const out = new Float32Array(end - first);
    for (let i = first; i < end; i++) {
      let sample = (ch[startFrame + i] ?? 0) * gain;
      if (fadeInFrames > 0 && i < fadeInFrames) sample *= i / fadeInFrames;
      if (fadeOutFrames > 0 && i >= sliceFrames - fadeOutFrames) {
        const remaining = sliceFrames - 1 - i;
        sample *= remaining / fadeOutFrames;
      }
      out[i - first] = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
    }
    return out;
  });
  const converted = convertChannels(sliced, plan.channelMode);
  return resample ? converted.map((ch) => resampleWindow(ch, first, sliceFrames - 1, ratio, from, to)) : converted;
}

/** Slices `[startSec, endSec]`, applies optional gain and linear fade-in/fade-out, converts channels and resamples. */
export function processAudioChannels(
  channels: readonly Float32Array[],
  sourceSampleRate: number,
  options: TrimAudioOptions,
): { channels: Float32Array[]; sampleRate: number } {
  const plan = planAudio(channels, sourceSampleRate, options);
  return { channels: renderFrames(channels, plan, 0, plan.outFrames), sampleRate: plan.targetRate };
}

export interface RenderedWav {
  sampleRate: number;
  channels: number;
  durationSeconds: number;
}

/**
 * The same as `processAudioChannels` and `encodeWav` together, one block after the other, so a long sound is not in memory
 * three more times. Gives the parts of the file in order. Whoever runs it can take a break between two of them.
 */
export function* renderWav(channels: readonly Float32Array[], sourceSampleRate: number, options: TrimAudioOptions, blockFrames = 65_536): Generator<Uint8Array<ArrayBuffer>, RenderedWav> {
  const plan = planAudio(channels, sourceSampleRate, options);
  const { bitDepth = 16 } = options;
  const count = plan.channelMode === "mono" ? 1 : plan.channelMode === "stereo" ? 2 : channels.length;
  yield wavHeader(count, plan.outFrames, plan.targetRate, bitDepth);
  for (let from = 0; from < plan.outFrames; from += blockFrames) {
    yield encodeSamples(renderFrames(channels, plan, from, Math.min(from + blockFrames, plan.outFrames)), bitDepth);
  }
  return { sampleRate: plan.targetRate, channels: count, durationSeconds: plan.outFrames / plan.targetRate };
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

const WAV_HEADER_BYTES = 44;

function wavHeader(numChannels: number, numFrames: number, sampleRate: number, bitDepth: WavBitDepth): Uint8Array<ArrayBuffer> {
  if (numChannels === 0 || numFrames === 0) {
    throw new Error("There are no audio samples to write.");
  }
  const rate = Math.round(sampleRate);
  if (!Number.isFinite(rate) || rate < 1000 || rate > 384_000) {
    throw new RangeError("WAV sample rate must be between 1,000 Hz and 384,000 Hz.");
  }

  const blockAlign = numChannels * (bitDepth / 8);
  const dataBytes = numFrames * blockAlign;
  if (WAV_HEADER_BYTES + dataBytes > AUDIO_LIMITS.maxDecodedBytes) {
    throw new Error(`The exported WAV would exceed ${AUDIO_LIMITS.maxDecodedBytes / 1048576} MB. Trim a shorter clip, use mono, or lower the sample rate.`);
  }

  const out = new Uint8Array(WAV_HEADER_BYTES);
  const view = new DataView(out.buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk length
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);
  return out;
}

function encodeSamples(channels: readonly Float32Array[], bitDepth: WavBitDepth): Uint8Array<ArrayBuffer> {
  const numChannels = channels.length;
  const numFrames = channels[0]!.length;
  const sampleBytes = bitDepth / 8;
  const step = numChannels * sampleBytes;
  const out = new Uint8Array(numFrames * step);
  const highest = 2 ** (bitDepth - 1) - 1;
  channels.forEach((samples, ch) => {
    for (let i = 0, at = ch * sampleBytes; i < numFrames; i++, at += step) {
      const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
      // The same as Math.round for these numbers, and more than twice as fast.
      const value = Math.floor((s < 0 ? s * (highest + 1) : s * highest) + 0.5);
      out[at] = value;
      out[at + 1] = value >> 8;
      if (sampleBytes === 3) out[at + 2] = value >> 16;
    }
  });
  return out;
}

/** Encodes normalized `[-1, 1]` Float32 channels into an uncompressed RIFF/WAVE PCM buffer (16-bit or 24-bit). */
export function encodeWav(
  channels: readonly Float32Array[],
  sampleRate: number,
  bitDepth: WavBitDepth = 16,
): Uint8Array {
  const header = wavHeader(channels.length, channels[0]?.length ?? 0, sampleRate, bitDepth);
  const samples = encodeSamples(channels, bitDepth);
  const out = new Uint8Array(header.length + samples.length);
  out.set(header);
  out.set(samples, header.length);
  return out;
}

/** Reads and validates a RIFF/WAVE PCM header from bytes (used by tests and diagnostics). */
export function parseWavHeader(bytes: Uint8Array): WavHeaderInfo {
  if (bytes.length < 44) throw new Error("WAV file is shorter than the 44-byte header.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (off: number) => String.fromCharCode(bytes[off]!, bytes[off + 1]!, bytes[off + 2]!, bytes[off + 3]!);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a RIFF/WAVE file.");

  let pos = 12;
  let fmt: { audioFormat: number; channels: number; sampleRate: number; byteRate: number; blockAlign: number; bitsPerSample: number } | null = null;
  let dataBytes = -1;

  while (pos + 8 <= bytes.length) {
    const id = tag(pos);
    const size = view.getUint32(pos + 4, true);
    const body = pos + 8;
    if (id === "fmt " && size >= 16 && body + 16 <= bytes.length) {
      fmt = {
        audioFormat: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        byteRate: view.getUint32(body + 8, true),
        blockAlign: view.getUint16(body + 12, true),
        bitsPerSample: view.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      dataBytes = size;
      break;
    }
    pos = body + size + (size % 2);
  }

  if (!fmt || dataBytes < 0) throw new Error("WAV header is missing fmt or data chunk.");
  const frameCount = fmt.blockAlign > 0 ? Math.floor(dataBytes / fmt.blockAlign) : 0;
  return {
    ...fmt,
    dataBytes,
    frameCount,
    durationSeconds: fmt.sampleRate > 0 ? frameCount / fmt.sampleRate : 0,
  };
}
