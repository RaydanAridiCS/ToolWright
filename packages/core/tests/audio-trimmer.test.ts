import { describe, expect, it } from "vitest";
import {
  AUDIO_LIMITS,
  buildAudioOutputName,
  checkAudioFile,
  checkDecodedAudioSize,
  clampAudioRange,
  computeWaveformPeaks,
  convertChannels,
  encodeWav,
  estimateWavBytes,
  formatAudioTime,
  maxAudioSeconds,
  parseWavHeader,
  processAudioChannels,
  renderWav,
  resampleLinear,
} from "../src/audio-trimmer";

describe("audio-trimmer", () => {
  it("checks file size limits with readable messages", () => {
    expect(checkAudioFile(0, "song.mp3")).toBe("song.mp3 is empty.");
    expect(checkAudioFile(AUDIO_LIMITS.maxFileBytes + 1, "huge.wav")).toContain("limit is");
    expect(checkAudioFile(1024, "ok.wav")).toBeNull();
  });

  it("says how long audio may be for the decoded-memory limit, in minutes at the file's rate and channels", () => {
    // 512 MB of 4-byte samples: 1521.7 s of 44,100 Hz stereo, twice that in mono.
    expect(maxAudioSeconds(44_100, 2)).toBeCloseTo(1521.74, 1);
    expect(maxAudioSeconds(44_100, 1)).toBeCloseTo(3043.49, 1);
    expect(checkDecodedAudioSize(44_100 * 1500, 2, 44_100)).toBeNull();
    expect(checkDecodedAudioSize(AUDIO_LIMITS.maxDecodedBytes / 8, 2, 48_000)).toBeNull();
    expect(checkDecodedAudioSize(48_000 * 3000, 1, 48_000)).toBe(
      "This audio is 50:00.00 long. The tool opens up to about 46 minutes of mono sound at 48,000 Hz, because it holds the decoded sound in this tab's memory (512 MB at most).",
    );
    expect(checkDecodedAudioSize(44_100 * 1800, 2, 44_100)).toContain("up to about 25 minutes of stereo sound at 44,100 Hz");
    expect(checkDecodedAudioSize(0, 2, 44_100)).toBeNull();
  });

  it("clamps start and end within duration and enforces minimum length", () => {
    expect(clampAudioRange(-1, 20, 10)).toEqual({ start: 0, end: 10 });
    expect(clampAudioRange(4.0, 4.01, 10)).toEqual({ start: 4, end: 4.05 });
    expect(clampAudioRange(9.99, 10, 10)).toEqual({ start: 9.95, end: 10 });
    expect(clampAudioRange(0, 0.02, 0.02)).toEqual({ start: 0, end: 0.02 });
  });

  it("estimates WAV byte sizes and formats audio clock times", () => {
    expect(estimateWavBytes(1, 44100, 2, 16)).toBe(44 + 44100 * 2 * 2);
    expect(estimateWavBytes(2, 48000, 1, 24)).toBe(44 + 96000 * 1 * 3);
    expect(formatAudioTime(0)).toBe("0:00.00");
    expect(formatAudioTime(65.432)).toBe("1:05.43");
    expect(formatAudioTime(3661.5)).toBe("1:01:01.50");
  });

  it("builds output file names cleanly", () => {
    expect(buildAudioOutputName("podcast.mp3", true)).toBe("podcast-trimmed.wav");
    expect(buildAudioOutputName("voice.m4a", false)).toBe("voice.wav");
    expect(buildAudioOutputName(".wav", true)).toBe("audio-trimmed.wav");
  });

  it("computes normalized waveform peaks across channels", () => {
    const ch1 = new Float32Array([0.1, -0.8, 0.2, 0.3]);
    const ch2 = new Float32Array([-0.4, 0.2, 0.9, -0.1]);
    expect(computeWaveformPeaks([ch1, ch2], 2)).toEqual([
      expect.closeTo(0.8, 4),
      expect.closeTo(0.9, 4),
    ]);
    expect(computeWaveformPeaks([], 4)).toEqual([0, 0, 0, 0]);
  });

  it("converts between mono, stereo and original channel layouts", () => {
    const left = new Float32Array([1, -1]);
    const right = new Float32Array([0, 1]);
    expect(Array.from(convertChannels([left, right], "mono")[0]!)).toEqual([0.5, 0]);
    const doubled = convertChannels([left], "stereo");
    expect(doubled).toHaveLength(2);
    expect(Array.from(doubled[1]!)).toEqual([1, -1]);
  });

  it("resamples audio linearly when sample rate changes", () => {
    const src = new Float32Array([0, 0.5, 1, 0.5, 0]);
    const down = resampleLinear(src, 48000, 24000);
    expect(down.length).toBe(3);
    const same = resampleLinear(src, 44100, 44100);
    expect(Array.from(same)).toEqual(Array.from(src));
    expect(() => resampleLinear(src, 0, 44100)).toThrow(RangeError);
  });

  it("slices, applies gain and fades, and encodes a valid 16-bit WAV", () => {
    const rate = 8000;
    const samples = new Float32Array(rate * 2);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * 440 * i) / rate) * 0.5;

    const processed = processAudioChannels([samples], rate, {
      startSec: 0.5,
      endSec: 1.5,
      fadeInSec: 0.1,
      fadeOutSec: 0.1,
      gainDb: 6,
      channelMode: "stereo",
      targetSampleRate: 16000,
    });
    expect(processed.sampleRate).toBe(16000);
    expect(processed.channels).toHaveLength(2);
    expect(processed.channels[0]!.length).toBe(16000);
    expect(Math.abs(processed.channels[0]![0]!)).toBe(0);
    expect(Math.abs(processed.channels[0]![15999]!)).toBe(0);

    const wav = encodeWav(processed.channels, processed.sampleRate, 16);
    const header = parseWavHeader(wav);
    expect(header).toEqual({
      audioFormat: 1,
      channels: 2,
      sampleRate: 16000,
      byteRate: 16000 * 2 * 2,
      blockAlign: 4,
      bitsPerSample: 16,
      dataBytes: 16000 * 4,
      frameCount: 16000,
      durationSeconds: 1,
    });
  });

  it("writes the same file in blocks of any size", () => {
    const rate = 11_025;
    const channels = [3, 7, 11].map((n) => Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i / n) * 1.05));
    const base = { startSec: 0.03, endSec: 0.41, fadeInSec: 0.1, fadeOutSec: 0.05, gainDb: -2 };
    for (const options of [base, { ...base, targetSampleRate: 16_000 }, { ...base, targetSampleRate: 8000, bitDepth: 24 }, { ...base, channelMode: "mono", targetSampleRate: 44_100 }, { ...base, channelMode: "stereo" }] as const) {
      const whole = processAudioChannels(channels, rate, options);
      const file = encodeWav(whole.channels, whole.sampleRate, "bitDepth" in options ? options.bitDepth : 16);
      for (const block of [1, 97, 1024, 1_000_000]) {
        const parts: Uint8Array[] = [];
        const run = renderWav(channels, rate, options, block);
        let step = run.next();
        for (; !step.done; step = run.next()) parts.push(step.value);
        expect(Buffer.compare(Buffer.concat(parts), file), JSON.stringify({ options, block })).toBe(0);
        expect(step.value).toEqual({ sampleRate: whole.sampleRate, channels: whole.channels.length, durationSeconds: whole.channels[0]!.length / whole.sampleRate });
      }
    }
    expect(() => renderWav([], rate, base).next()).toThrow(/no sound samples/);
    // A header is enough to find out that the file would be too big.
    const long = new Float32Array(100);
    Object.defineProperty(long, "length", { value: 80_000_000 });
    expect(() => renderWav([long], 44_100, { startSec: 0, endSec: 1e6, channelMode: "stereo", bitDepth: 24, targetSampleRate: 96_000 }).next()).toThrow("would exceed 512 MB");
  });

  it("encodes 24-bit PCM WAV with accurate signed little-endian samples", () => {
    const ch = new Float32Array([0, 1, -1, 0.5]);
    const wav = encodeWav([ch], 44100, 24);
    const header = parseWavHeader(wav);
    expect(header.bitsPerSample).toBe(24);
    expect(header.blockAlign).toBe(3);
    expect(header.dataBytes).toBe(12);
    // Sample 0 = 0
    expect([wav[44], wav[45], wav[46]]).toEqual([0, 0, 0]);
    // Sample 1 = +8388607 (0x7fffff LE)
    expect([wav[47], wav[48], wav[49]]).toEqual([0xff, 0xff, 0x7f]);
    // Sample 2 = -8388608 (0x800000 LE)
    expect([wav[50], wav[51], wav[52]]).toEqual([0x00, 0x00, 0x80]);
  });

  it("refuses empty channels or invalid WAV headers", () => {
    expect(() => encodeWav([], 44100, 16)).toThrow(/no audio samples/i);
    expect(() => encodeWav([new Float32Array(10)], 100, 16)).toThrow(RangeError);
    expect(() => parseWavHeader(new Uint8Array(10))).toThrow(/44-byte header/);
    expect(() => parseWavHeader(new Uint8Array(44))).toThrow(/RIFF\/WAVE/);
  });
});
