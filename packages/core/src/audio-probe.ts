/**
 * Reads the sample rate, channel count and, where the header states it, the length of an audio file from its bytes.
 *
 * A browser's `decodeAudioData` resamples everything to the rate of the audio context it runs in, so the decoded buffer
 * does not say what rate the file was stored at. Reading it from the header lets a tool decode at the file's own rate.
 * Only formats whose header states the rate without doubt are read: WAV, FLAC, MP3 (MPEG audio layer III) and Ogg
 * (Vorbis and Opus). Anything else returns null and the caller keeps the rate the browser chose.
 *
 * Pure: no DOM, no Web Audio, no network.
 */

import { parseWavHeader } from "./audio-trimmer";

export type AudioProbeFormat =
  "wav" | "flac" | "mp3" | "ogg-vorbis" | "ogg-opus";

export interface AudioProbe {
  format: AudioProbeFormat;
  /** The rate the decoded samples naturally have. Opus always decodes at 48,000 Hz, whatever the recording rate was. */
  sampleRate: number;
  channels: number;
  /** Length in seconds, only when the header states it (WAV, FLAC, and MP3 files with a Xing or Info frame count). */
  durationSeconds?: number;
}

const MIN_RATE = 3000;
const MAX_RATE = 384_000;
/** How far past the start (or past an ID3 tag) to look for the first MP3 frame. */
const MP3_SCAN_BYTES = 128 * 1024;

const MP3_KBPS_V1 = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
] as const;
const MP3_KBPS_V2 = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160,
] as const;
const MP3_BASE_RATES = [44_100, 48_000, 32_000] as const;

const hasAscii = (bytes: Uint8Array, offset: number, text: string): boolean => {
  if (offset < 0 || offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++)
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  return true;
};

const u32be = (bytes: Uint8Array, o: number): number =>
  ((bytes[o]! << 24) |
    (bytes[o + 1]! << 16) |
    (bytes[o + 2]! << 8) |
    bytes[o + 3]!) >>>
  0;
const u32le = (bytes: Uint8Array, o: number): number =>
  ((bytes[o + 3]! << 24) |
    (bytes[o + 2]! << 16) |
    (bytes[o + 1]! << 8) |
    bytes[o]!) >>>
  0;

function plausible(sampleRate: number, channels: number): boolean {
  return (
    Number.isInteger(sampleRate) &&
    sampleRate >= MIN_RATE &&
    sampleRate <= MAX_RATE &&
    Number.isInteger(channels) &&
    channels >= 1 &&
    channels <= 32
  );
}

/** Length of an ID3v2 tag at the start of the bytes, or 0 when there is none. */
function id3v2Length(bytes: Uint8Array): number {
  if (bytes.length < 10 || !hasAscii(bytes, 0, "ID3")) return 0;
  const [a, b, c, d] = [bytes[6]!, bytes[7]!, bytes[8]!, bytes[9]!];
  if ((a | b | c | d) & 0x80) return 0;
  const size = (a << 21) | (b << 14) | (c << 7) | d;
  return 10 + size + (bytes[5]! & 0x10 ? 10 : 0);
}

function probeWav(bytes: Uint8Array): AudioProbe | null {
  if (!hasAscii(bytes, 0, "RIFF") || !hasAscii(bytes, 8, "WAVE")) return null;
  try {
    const header = parseWavHeader(bytes);
    if (!plausible(header.sampleRate, header.channels)) return null;
    const probe: AudioProbe = {
      format: "wav",
      sampleRate: header.sampleRate,
      channels: header.channels,
    };
    // The length is only certain for plain PCM and float data whose size fits inside the file.
    const linear =
      header.audioFormat === 1 ||
      header.audioFormat === 3 ||
      header.audioFormat === 0xfffe;
    if (
      linear &&
      header.blockAlign > 0 &&
      header.dataBytes > 0 &&
      header.dataBytes <= bytes.length
    )
      probe.durationSeconds = header.durationSeconds;
    return probe;
  } catch {
    return null;
  }
}

function probeFlac(bytes: Uint8Array, start: number): AudioProbe | null {
  // "fLaC", a 4-byte block header, then STREAMINFO: 10 bytes of block and frame sizes, 20 bits of sample rate,
  // 3 bits of channels minus one, 5 bits of sample size minus one, 36 bits of total samples.
  if (!hasAscii(bytes, start, "fLaC") || start + 26 > bytes.length) return null;
  if ((bytes[start + 4]! & 0x7f) !== 0) return null;
  const o = start + 18;
  const sampleRate =
    (bytes[o]! << 12) | (bytes[o + 1]! << 4) | (bytes[o + 2]! >> 4);
  const channels = ((bytes[o + 2]! >> 1) & 0x07) + 1;
  if (!plausible(sampleRate, channels)) return null;
  const totalSamples = (bytes[o + 3]! & 0x0f) * 2 ** 32 + u32be(bytes, o + 4);
  const probe: AudioProbe = { format: "flac", sampleRate, channels };
  if (totalSamples > 0) probe.durationSeconds = totalSamples / sampleRate;
  return probe;
}

function probeOgg(bytes: Uint8Array): AudioProbe | null {
  if (!hasAscii(bytes, 0, "OggS") || bytes.length < 28) return null;
  const packet = 27 + bytes[26]!;
  if (hasAscii(bytes, packet, "OpusHead") && packet + 10 <= bytes.length) {
    const channels = bytes[packet + 9]!;
    return plausible(48_000, channels)
      ? { format: "ogg-opus", sampleRate: 48_000, channels }
      : null;
  }
  if (
    bytes[packet] === 1 &&
    hasAscii(bytes, packet + 1, "vorbis") &&
    packet + 16 <= bytes.length
  ) {
    const channels = bytes[packet + 11]!;
    const sampleRate = u32le(bytes, packet + 12);
    return plausible(sampleRate, channels)
      ? { format: "ogg-vorbis", sampleRate, channels }
      : null;
  }
  return null;
}

interface Mp3Frame {
  sampleRate: number;
  channels: number;
  /** Bytes from this frame's header to the next one. */
  length: number;
  /** Samples per channel that one frame holds. */
  samples: number;
  mpeg1: boolean;
}

/** Reads an MPEG audio layer III frame header at `pos`, or null when the bytes there are not one. */
function mp3FrameAt(bytes: Uint8Array, pos: number): Mp3Frame | null {
  if (pos < 0 || pos + 4 > bytes.length) return null;
  const b1 = bytes[pos + 1]!;
  const b2 = bytes[pos + 2]!;
  if (bytes[pos] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const version = (b1 >> 3) & 0x03; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5, 1 = reserved
  const layer = (b1 >> 1) & 0x03; // 1 = layer III
  const bitrateIndex = b2 >> 4;
  const rateIndex = (b2 >> 2) & 0x03;
  if (
    version === 1 ||
    layer !== 1 ||
    bitrateIndex === 0 ||
    bitrateIndex === 15 ||
    rateIndex === 3
  )
    return null;
  const mpeg1 = version === 3;
  const sampleRate =
    MP3_BASE_RATES[rateIndex]! / (mpeg1 ? 1 : version === 2 ? 2 : 4);
  const kbps = (mpeg1 ? MP3_KBPS_V1 : MP3_KBPS_V2)[bitrateIndex]!;
  const samples = mpeg1 ? 1152 : 576;
  const padding = (b2 >> 1) & 0x01;
  const length =
    Math.floor(((samples / 8) * kbps * 1000) / sampleRate) + padding;
  const channels = bytes[pos + 3]! >> 6 === 3 ? 1 : 2;
  return { sampleRate, channels, length, samples, mpeg1 };
}

function probeMp3(bytes: Uint8Array, start: number): AudioProbe | null {
  const end = Math.min(bytes.length - 4, start + MP3_SCAN_BYTES);
  for (let pos = start; pos <= end; pos++) {
    if (bytes[pos] !== 0xff) continue;
    const frame = mp3FrameAt(bytes, pos);
    if (!frame) continue;
    // Two bytes can look like a frame header by chance, so the next frame must be there and agree.
    const next = mp3FrameAt(bytes, pos + frame.length);
    if (
      !next ||
      next.sampleRate !== frame.sampleRate ||
      next.mpeg1 !== frame.mpeg1
    )
      continue;
    const probe: AudioProbe = {
      format: "mp3",
      sampleRate: frame.sampleRate,
      channels: frame.channels,
    };
    // Encoders put a "Xing" (variable rate) or "Info" (constant rate) tag with the frame count after the side
    // information of the first frame.
    const sideInfo = frame.mpeg1
      ? frame.channels === 1
        ? 17
        : 32
      : frame.channels === 1
        ? 9
        : 17;
    const tag = pos + 4 + sideInfo;
    if (
      (hasAscii(bytes, tag, "Xing") || hasAscii(bytes, tag, "Info")) &&
      tag + 12 <= bytes.length &&
      u32be(bytes, tag + 4) & 0x01
    ) {
      const frames = u32be(bytes, tag + 8);
      if (frames > 0)
        probe.durationSeconds = (frames * frame.samples) / frame.sampleRate;
    }
    return probe;
  }
  return null;
}

/**
 * What the header of an audio file says about it, or null when the format is not one of WAV, FLAC, MP3 or Ogg
 * (Vorbis, Opus), or the header cannot be read with certainty.
 */
export function probeAudio(bytes: Uint8Array): AudioProbe | null {
  const afterTag = id3v2Length(bytes);
  return (
    probeWav(bytes) ??
    probeFlac(bytes, afterTag) ??
    probeOgg(bytes) ??
    probeMp3(bytes, afterTag)
  );
}
