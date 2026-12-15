import { describe, expect, it } from "vitest";
import { probeAudio } from "../src/audio-probe";
import { encodeWav } from "../src/audio-trimmer";

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

/** One MPEG audio frame of `length` bytes: the 4-byte header, zeros, and an optional tag placed after the side information. */
function mp3Frame(
  header: number[],
  length: number,
  tagAt?: number,
  tag?: number[],
): number[] {
  const frame = new Array<number>(length).fill(0);
  header.forEach((b, i) => (frame[i] = b));
  if (tagAt !== undefined && tag) tag.forEach((b, i) => (frame[tagAt + i] = b));
  return frame;
}

// MPEG-1 layer III, 128 kbit/s, 44,100 Hz, stereo: 417 bytes a frame, 1,152 samples a frame.
const V1_STEREO = [0xff, 0xfb, 0x90, 0x00];
// MPEG-2 layer III, 32 kbit/s, 22,050 Hz, mono: 104 bytes a frame, 576 samples a frame.
const V2_MONO = [0xff, 0xf3, 0x40, 0xc0];

function oggPage(packet: number[]): Uint8Array {
  return new Uint8Array([
    ...ascii("OggS"),
    0,
    2,
    ...new Array<number>(20).fill(0),
    1,
    packet.length,
    ...packet,
  ]);
}

describe("probeAudio", () => {
  it("reads the rate, channels and length of a WAV file", () => {
    const wav = encodeWav(
      [new Float32Array(11_025), new Float32Array(11_025)],
      22_050,
      16,
    );
    expect(probeAudio(wav)).toEqual({
      format: "wav",
      sampleRate: 22_050,
      channels: 2,
      durationSeconds: 0.5,
    });
  });

  it("reads a FLAC stream information block", () => {
    // 96,000 Hz, 2 channels, 24 bits, 288,000 samples (3 seconds).
    const streamInfo = [
      ...new Array<number>(10).fill(0),
      0x17,
      0x70,
      0x03,
      0x70,
      0x00,
      0x04,
      0x65,
      0x00,
      ...new Array<number>(16).fill(0),
    ];
    const flac = new Uint8Array([
      ...ascii("fLaC"),
      0x00,
      0x00,
      0x00,
      0x22,
      ...streamInfo,
    ]);
    expect(probeAudio(flac)).toEqual({
      format: "flac",
      sampleRate: 96_000,
      channels: 2,
      durationSeconds: 3,
    });
  });

  it("leaves the length out when a FLAC file does not state its sample count", () => {
    const streamInfo = [
      ...new Array<number>(10).fill(0),
      0x0a,
      0xc4,
      0x40,
      0xf0,
      0x00,
      0x00,
      0x00,
      0x00,
      ...new Array<number>(16).fill(0),
    ];
    const flac = new Uint8Array([
      ...ascii("fLaC"),
      0x80,
      0x00,
      0x00,
      0x22,
      ...streamInfo,
    ]);
    expect(probeAudio(flac)).toEqual({
      format: "flac",
      sampleRate: 44_100,
      channels: 1,
    });
  });

  it("reads an MP3 with a Xing frame count, after an ID3 tag", () => {
    const xing = [...ascii("Xing"), 0, 0, 0, 1, 0, 0, 0, 100];
    const id3 = [
      ...ascii("ID3"),
      3,
      0,
      0,
      0,
      0,
      0x02,
      0x01,
      ...new Array<number>(257).fill(0x55),
    ];
    const mp3 = new Uint8Array([
      ...id3,
      ...mp3Frame(V1_STEREO, 417, 36, xing),
      ...mp3Frame(V1_STEREO, 417),
    ]);
    const probe = probeAudio(mp3);
    expect(probe).toMatchObject({
      format: "mp3",
      sampleRate: 44_100,
      channels: 2,
    });
    expect(probe?.durationSeconds).toBeCloseTo((100 * 1152) / 44_100, 6);
  });

  it("reads a low-rate mono MP3 with an Info tag", () => {
    const info = [...ascii("Info"), 0, 0, 0, 1, 0, 0, 0x01, 0x00];
    const mp3 = new Uint8Array([
      ...mp3Frame(V2_MONO, 104, 13, info),
      ...mp3Frame(V2_MONO, 104),
    ]);
    const probe = probeAudio(mp3);
    expect(probe).toMatchObject({
      format: "mp3",
      sampleRate: 22_050,
      channels: 1,
    });
    expect(probe?.durationSeconds).toBeCloseTo((256 * 576) / 22_050, 6);
  });

  it("gives the rate but no length for an MP3 without a frame count", () => {
    const mp3 = new Uint8Array([
      ...mp3Frame(V1_STEREO, 417),
      ...mp3Frame(V1_STEREO, 417),
    ]);
    expect(probeAudio(mp3)).toEqual({
      format: "mp3",
      sampleRate: 44_100,
      channels: 2,
    });
  });

  it("does not take four stray bytes for an MP3 frame", () => {
    const stray = new Uint8Array([
      ...new Array<number>(50).fill(0x20),
      ...V1_STEREO,
      ...new Array<number>(900).fill(0x20),
    ]);
    expect(probeAudio(stray)).toBeNull();
  });

  it("reads Ogg Vorbis and reports 48,000 Hz for Ogg Opus", () => {
    const vorbis = oggPage([
      1,
      ...ascii("vorbis"),
      0,
      0,
      0,
      0,
      2,
      0x44,
      0xac,
      0x00,
      0x00,
      ...new Array<number>(14).fill(0),
    ]);
    expect(probeAudio(vorbis)).toEqual({
      format: "ogg-vorbis",
      sampleRate: 44_100,
      channels: 2,
    });
    // Recorded at 16,000 Hz (the header field), but Opus always decodes at 48,000 Hz.
    const opus = oggPage([
      ...ascii("OpusHead"),
      1,
      1,
      0x38,
      0x01,
      0x80,
      0x3e,
      0x00,
      0x00,
      0,
      0,
      0,
    ]);
    expect(probeAudio(opus)).toEqual({
      format: "ogg-opus",
      sampleRate: 48_000,
      channels: 1,
    });
  });

  it("returns null for formats it does not read, and for bytes that are not audio", () => {
    const m4a = new Uint8Array([
      0,
      0,
      0,
      0x1c,
      ...ascii("ftypM4A "),
      ...new Array<number>(200).fill(0),
    ]);
    expect(probeAudio(m4a)).toBeNull();
    expect(probeAudio(new Uint8Array(0))).toBeNull();
    expect(
      probeAudio(new Uint8Array(ascii("this is text, not audio"))),
    ).toBeNull();
    expect(
      probeAudio(
        new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WAVE")]),
      ),
    ).toBeNull();
    expect(
      probeAudio(new Uint8Array([...ascii("fLaC"), 0, 0, 0, 0x22, 1, 2, 3])),
    ).toBeNull();
  });
});
