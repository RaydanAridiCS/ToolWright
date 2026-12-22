import { describe, expect, it } from "vitest";
import { encodeGif, GIF_LIMITS } from "../src/gif-tools";
import {
  VIDEO_GIF_LIMITS,
  checkVideoFile,
  checkVideoPicture,
  clampClipRange,
  describePlayableFormats,
  estimateGifBytes,
  formatClock,
  frameDelayMs,
  isDurationUnderstated,
  planVideoGif,
  realVideoLength,
} from "../src/video-to-gif";

const plan = (over: Partial<Parameters<typeof planVideoGif>[0]> = {}) => planVideoGif({ start: 0, end: 10, fps: 10, width: 480, sourceWidth: 1920, sourceHeight: 1080, ...over });

describe("limits", () => {
  it("stay inside what the GIF encoder accepts", () => {
    expect(VIDEO_GIF_LIMITS.maxFrames).toBeLessThanOrEqual(GIF_LIMITS.maxFrames);
    expect(VIDEO_GIF_LIMITS.maxTotalPixels).toBeLessThanOrEqual(GIF_LIMITS.maxTotalPixels);
    expect(VIDEO_GIF_LIMITS.maxWidth).toBeLessThanOrEqual(GIF_LIMITS.maxSide);
    expect(VIDEO_GIF_LIMITS.minDelayMs).toBe(GIF_LIMITS.minDelayMs);
  });
});

describe("frameDelayMs", () => {
  it("rounds to the hundredths of a second a GIF stores", () => {
    expect(frameDelayMs(10)).toBe(100);
    expect(frameDelayMs(15)).toBe(70);
    expect(frameDelayMs(25)).toBe(40);
    expect(frameDelayMs(30)).toBe(30);
    expect(frameDelayMs(1)).toBe(1000);
  });
  it("never goes under the 20 ms a browser can show, and survives bad input", () => {
    expect(frameDelayMs(100)).toBe(20);
    expect(frameDelayMs(0)).toBe(100);
    expect(frameDelayMs(Number.NaN)).toBe(100);
  });
});

describe("clampClipRange", () => {
  it("keeps the range inside the clip", () => {
    expect(clampClipRange(-3, 99, 10)).toEqual({ start: 0, end: 10 });
  });
  it("keeps the ends apart, moving the end first and the start when the end is at the edge", () => {
    expect(clampClipRange(4, 4, 10)).toEqual({ start: 4, end: 4.1 });
    expect(clampClipRange(10, 10, 10)).toEqual({ start: 9.9, end: 10 });
    expect(clampClipRange(6, 2, 10).end - clampClipRange(6, 2, 10).start).toBeCloseTo(0.1);
  });
  it("copes with a clip shorter than the minimum and with bad numbers", () => {
    expect(clampClipRange(0, 1, 0.05)).toEqual({ start: 0, end: 0.05 });
    expect(clampClipRange(Number.NaN, Number.NaN, 8)).toEqual({ start: 0, end: 8 });
    expect(clampClipRange(0, 1, Number.POSITIVE_INFINITY)).toEqual({ start: 0, end: 0 });
  });
});

describe("planVideoGif", () => {
  it("lays one frame every delay across the clip, and keeps the picture's shape", () => {
    const p = plan();
    expect(p.width).toBe(480);
    expect(p.height).toBe(270);
    expect(p.delayMs).toBe(100);
    expect(p.times).toHaveLength(100);
    expect(p.times[0]).toBe(0);
    expect(p.times[1]).toBe(0.1);
    expect(p.times.at(-1)).toBe(9.9);
    expect(p.clipSeconds).toBe(10);
    expect(p.notes).toEqual([]);
  });

  it("starts the frames where the clip starts, and never reaches the end", () => {
    const p = plan({ start: 2.5, end: 4, fps: 10 });
    expect(p.times[0]).toBe(2.5);
    expect(p.times).toHaveLength(15);
    expect(Math.max(...p.times)).toBeLessThan(4);
  });

  it("makes a frame time follow the delay, so playback lasts as long as the clip (15 fps is really 70 ms)", () => {
    const p = plan({ fps: 15, end: 7 });
    expect(p.delayMs).toBe(70);
    expect(p.times).toHaveLength(100);
    expect(p.fps).toBeCloseTo(1000 / 70);
    expect(p.times[1]! - p.times[0]!).toBeCloseTo(0.07);
  });

  it("always makes at least one frame, even for the shortest clip", () => {
    const p = plan({ start: 1, end: 1.1, fps: 1 });
    expect(p.times).toEqual([1]);
  });

  it("does not make a GIF wider than its video, and says so", () => {
    const p = plan({ width: 800, sourceWidth: 640, sourceHeight: 360 });
    expect(p.width).toBe(640);
    expect(p.height).toBe(360);
    expect(p.notes.join(" ")).toMatch(/video's own 640 px/);
  });

  it("caps the width and says so", () => {
    const p = plan({ width: 3000, sourceWidth: 3840, sourceHeight: 2160, end: 1, fps: 5 });
    expect(p.width).toBe(VIDEO_GIF_LIMITS.maxWidth);
    expect(p.notes.join(" ")).toMatch(/capped at 1280 px/);
  });

  it("lowers the frame rate before cutting the clip when there are too many frames", () => {
    // 120 s at 10 per second is 1,200 frames; 600 frames fit if the rate drops to 5 per second.
    const p = plan({ end: 120, fps: 10, width: 320 });
    expect(p.times.length).toBeLessThanOrEqual(VIDEO_GIF_LIMITS.maxFrames);
    expect(p.delayMs).toBe(200);
    expect(p.clipSeconds).toBe(120);
    expect(p.notes).toHaveLength(1);
    expect(p.notes[0]).toMatch(/lowered from 10 to 5 per second/);
  });

  it("cuts the end of the clip only when the rate has hit its floor, and says how much was kept", () => {
    const p = plan({ end: 300, fps: 10, width: 320 });
    expect(p.times).toHaveLength(VIDEO_GIF_LIMITS.maxFrames);
    expect(p.delayMs).toBe(200);
    expect(p.clipSeconds).toBe(120);
    expect(p.notes[0]).toMatch(/end was cut/);
    expect(p.notes[0]).toMatch(/first 120 s of the 300 s/);
  });

  it("holds the pixel budget over all frames, not only the frame count", () => {
    const p = plan({ end: 30, fps: 10, width: 1280, sourceWidth: 1920, sourceHeight: 1080 });
    expect(p.times.length * p.width * p.height).toBeLessThanOrEqual(VIDEO_GIF_LIMITS.maxTotalPixels);
    expect(p.notes.length).toBeGreaterThan(0);
  });

  it("never plans more than the limits for any width, rate or length", () => {
    for (const width of [16, 320, 480, 960, 1280]) {
      for (const fps of [1, 5, 10, 15, 30]) {
        for (const end of [0.5, 5, 30, 120, 3600]) {
          const p = plan({ width, fps, end });
          expect(p.times.length).toBeGreaterThanOrEqual(1);
          expect(p.times.length).toBeLessThanOrEqual(VIDEO_GIF_LIMITS.maxFrames);
          expect(p.times.length * p.width * p.height).toBeLessThanOrEqual(VIDEO_GIF_LIMITS.maxTotalPixels);
          expect(p.delayMs).toBeGreaterThanOrEqual(VIDEO_GIF_LIMITS.minDelayMs);
        }
      }
    }
  });

  it("scales a very tall picture down so that one frame fits", () => {
    const p = plan({ width: 1280, sourceWidth: 1280, sourceHeight: 80_000, end: 1, fps: 1 });
    expect(p.width * p.height).toBeLessThanOrEqual(VIDEO_GIF_LIMITS.maxTotalPixels);
    expect(p.notes.join(" ")).toMatch(/scaled down/);
  });

  it("refuses a clip with no length", () => {
    expect(() => plan({ start: 3, end: 3 })).toThrow(/after the start/);
    expect(() => plan({ sourceWidth: 0 })).toThrow(/picture size/);
  });

  it("falls back to the default width and rate for blank fields", () => {
    const p = plan({ width: Number.NaN, fps: Number.NaN, end: 1 });
    expect(p.width).toBe(480);
    expect(p.delayMs).toBe(100);
  });
});

describe("estimateGifBytes", () => {
  it("is the first frame's size times the number of frames", () => {
    expect(estimateGifBytes(2000, 50)).toBe(100_000);
  });
  it("is 0 when there is nothing to estimate", () => {
    expect(estimateGifBytes(0, 50)).toBe(0);
    expect(estimateGifBytes(2000, 0)).toBe(0);
  });
  it("is in the right range for a real one-frame GIF written by the encoder", () => {
    const rgba = new Uint8ClampedArray(64 * 48 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = (i / 4) % 64 < 32 ? 200 : 20;
      rgba[i + 1] = 100;
      rgba[i + 2] = 50;
      rgba[i + 3] = 255;
    }
    const one = encodeGif({ width: 64, height: 48, frames: [{ rgba, delayMs: 100 }], loop: 0 }).length;
    const ten = encodeGif({ width: 64, height: 48, frames: Array.from({ length: 10 }, () => ({ rgba, delayMs: 100 })), loop: 0 }, { optimize: false }).length;
    const estimate = estimateGifBytes(one, 10);
    expect(estimate).toBeGreaterThan(ten * 0.5);
    expect(estimate).toBeLessThan(ten * 2);
  });
});

describe("checks", () => {
  it("refuses an empty or oversized file with a reason", () => {
    expect(checkVideoFile(0)).toMatch(/empty/);
    expect(checkVideoFile(2100 * 1024 * 1024, "clip.mp4")).toBe("clip.mp4 is 2100 MB. The limit is 2 GB.");
    expect(checkVideoFile(2 * 1024 ** 3)).toBeNull();
    expect(checkVideoFile(10 * 1024 * 1024)).toBeNull();
  });
  it("refuses a file without a picture or without a length", () => {
    expect(checkVideoPicture(0, 0, 10)).toMatch(/no picture/);
    expect(checkVideoPicture(640, 360, Number.POSITIVE_INFINITY)).toMatch(/how long/);
    expect(checkVideoPicture(640, 360, 0)).toMatch(/how long/);
    expect(checkVideoPicture(640, 360, 12)).toBeNull();
  });
});

describe("realVideoLength", () => {
  it("uses the buffered end when the reported length is far shorter, as Firefox does for a Chrome MediaRecorder MP4", () => {
    // The values Firefox reported for a 3 second clip recorded by Chrome: duration 0.098, buffered end 2.945.
    expect(isDurationUnderstated(0.098, 2.945)).toBe(true);
    expect(realVideoLength(0.098, 2.945)).toBe(2.945);
  });
  it("keeps the reported length when the buffered end agrees with it, within rounding", () => {
    expect(realVideoLength(10, 10)).toBe(10);
    expect(realVideoLength(10.004, 10.001)).toBe(10.004);
    expect(realVideoLength(10, 10.15)).toBe(10);
    expect(isDurationUnderstated(10, 10.15)).toBe(false);
  });
  it("keeps the reported length when only part of the file has loaded", () => {
    expect(realVideoLength(600, 12)).toBe(600);
    expect(isDurationUnderstated(600, 12)).toBe(false);
  });
  it("does not trust an empty or missing buffer", () => {
    expect(realVideoLength(5, 0)).toBe(5);
    expect(realVideoLength(5, Number.NaN)).toBe(5);
    expect(isDurationUnderstated(5, Number.POSITIVE_INFINITY)).toBe(false);
  });
  it("falls back to the buffered end when the reported length is not a number", () => {
    expect(realVideoLength(Number.NaN, 4)).toBe(4);
    expect(realVideoLength(Number.POSITIVE_INFINITY, 4)).toBe(4);
    expect(realVideoLength(Number.NaN, 0)).toBeNaN();
  });
});

describe("describePlayableFormats", () => {
  it("lists what the browser says it can play, and nothing it rejects", () => {
    const canPlay = (type: string) => (type.startsWith("video/webm") ? "probably" : type === "video/quicktime" ? "maybe" : "");
    expect(describePlayableFormats(canPlay)).toEqual(["WebM (VP8)", "WebM (VP9)", "WebM (AV1)", "QuickTime (MOV)"]);
    expect(describePlayableFormats(() => "")).toEqual([]);
  });
});

describe("formatClock", () => {
  it("writes minutes, seconds and hundredths", () => {
    expect(formatClock(0)).toBe("0:00.00");
    expect(formatClock(7.5)).toBe("0:07.50");
    expect(formatClock(65.25)).toBe("1:05.25");
    expect(formatClock(3723)).toBe("1:02:03.00");
    expect(formatClock(Number.NaN)).toBe("0:00.00");
  });
});
