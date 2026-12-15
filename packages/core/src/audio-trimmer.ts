/**
 * Pure audio trimming, fading, resampling, channel conversion, waveform peak sampling and PCM WAV encoding.
 * No React, DOM, Web Audio API or network calls; the browser tool decodes files with `AudioContext.decodeAudioData`
 * and passes raw `Float32Array` channel buffers in.
 */

export const AUDIO_LIMITS = {
  /** Maximum encoded input file size (200 MB). */
  maxFileBytes: 200 * 1024 * 1024,
  /** Maximum uncompressed float PCM buffer size kept in memory (256 MB, ~67M samples across channels). */
  maxDecodedBytes: 256 * 1024 * 1024,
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
  const outLength = Math.max(1, Math.round((channel.length * toRate) / fromRate));
  const out = new Float32Array(outLength);
  const ratio = fromRate / toRate;
  const last = channel.length - 1;
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = channel[Math.min(idx, last)] ?? 0;
    const b = channel[Math.min(idx + 1, last)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/** Slices `[startSec, endSec]`, applies optional gain and linear fade-in/fade-out, converts channels and resamples. */
export function processAudioChannels(
  channels: readonly Float32Array[],
  sourceSampleRate: number,
  options: TrimAudioOptions,
): { channels: Float32Array[]; sampleRate: number } {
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
  const gainLinear = gainDb === 0 ? 1 : 10 ** (gainDb / 20);

  const fadeInFrames = Math.min(sliceFrames, Math.max(0, Math.round((options.fadeInSec ?? 0) * sourceSampleRate)));
  const fadeOutFrames = Math.min(sliceFrames, Math.max(0, Math.round((options.fadeOutSec ?? 0) * sourceSampleRate)));

  const sliced = channels.map((ch) => {
    const out = new Float32Array(sliceFrames);
    for (let i = 0; i < sliceFrames; i++) {
      let sample = (ch[startFrame + i] ?? 0) * gainLinear;
      if (fadeInFrames > 0 && i < fadeInFrames) sample *= i / fadeInFrames;
      if (fadeOutFrames > 0 && i >= sliceFrames - fadeOutFrames) {
        const remaining = sliceFrames - 1 - i;
        sample *= remaining / fadeOutFrames;
      }
      out[i] = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
    }
    return out;
  });

  const channelMode = options.channelMode ?? "original";
  const converted = convertChannels(sliced, channelMode);

  const targetRate = options.targetSampleRate && options.targetSampleRate > 0 ? Math.round(options.targetSampleRate) : Math.round(sourceSampleRate);
  const resampled = targetRate === Math.round(sourceSampleRate)
    ? converted
    : converted.map((ch) => resampleLinear(ch, sourceSampleRate, targetRate));

  return { channels: resampled, sampleRate: targetRate };
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

/** Encodes normalized `[-1, 1]` Float32 channels into an uncompressed RIFF/WAVE PCM buffer (16-bit or 24-bit). */
export function encodeWav(
  channels: readonly Float32Array[],
  sampleRate: number,
  bitDepth: WavBitDepth = 16,
): Uint8Array {
  if (channels.length === 0 || (channels[0]?.length ?? 0) === 0) {
    throw new Error("There are no audio samples to write.");
  }
  const rate = Math.round(sampleRate);
  if (!Number.isFinite(rate) || rate < 1000 || rate > 384_000) {
    throw new RangeError("WAV sample rate must be between 1,000 Hz and 384,000 Hz.");
  }

  const numChannels = channels.length;
  const numFrames = channels[0]!.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = rate * blockAlign;
  const dataBytes = numFrames * blockAlign;
  const totalBytes = 44 + dataBytes;

  if (totalBytes > AUDIO_LIMITS.maxDecodedBytes) {
    throw new Error("The exported WAV would exceed 256 MB. Trim a shorter clip, use mono, or lower the sample rate.");
  }

  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk length
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  if (bitDepth === 16) {
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const s = Math.max(-1, Math.min(1, channels[ch]![i] ?? 0));
        const int16 = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
        view.setInt16(offset, Math.max(-32768, Math.min(32767, int16)), true);
        offset += 2;
      }
    }
  } else {
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const s = Math.max(-1, Math.min(1, channels[ch]![i] ?? 0));
        const int24 = s < 0 ? Math.round(s * 8388608) : Math.round(s * 8388607);
        const clamped = Math.max(-8388608, Math.min(8388607, int24));
        const unsigned = clamped < 0 ? clamped + 0x1000000 : clamped;
        out[offset] = unsigned & 0xff;
        out[offset + 1] = (unsigned >> 8) & 0xff;
        out[offset + 2] = (unsigned >> 16) & 0xff;
        offset += 3;
      }
    }
  }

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
