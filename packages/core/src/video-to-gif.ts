/**
 * Planning for Video to GIF: which moments of a clip become frames, how big the GIF is, how long each frame shows, and
 * what had to be cut to keep a browser tab alive. Pure functions only: reading the video happens in the tool, writing the
 * GIF in `gif-tools.ts`. Keep this file free of React, the DOM and the network.
 */

/** Limits that keep a tab from running out of memory. Each frame is width x height x 4 bytes, once, while it waits to be encoded. */
export const VIDEO_GIF_LIMITS = {
  /** The most frames one GIF may have. Lower than the encoder's own limit (1,000). */
  maxFrames: 600,
  /** The widest GIF. Wider pictures make very large files anyway. */
  maxWidth: 1280,
  /** Total pixels over all frames (width x height x frames). 60 million is about 240 MB of pixel data. Lower than the encoder's 120 million. */
  maxTotalPixels: 60_000_000,
  /** Above this many pixels the page says how much memory the GIF takes while it is made. */
  warnTotalPixels: 30_000_000,
  /** The biggest video file the tool opens. The file is streamed by the browser, not read into memory. */
  maxFileBytes: 2 * 1024 * 1024 * 1024,
  /** Frame rate choices. */
  minFps: 1,
  maxFps: 30,
  /** When a clip has too many frames, the frame rate is lowered, but not below this; after that the end of the clip is cut. */
  floorFps: 5,
  /** The shortest clip. */
  minClipSeconds: 0.1,
  /** Browsers show a delay of 10 ms or less as 100 ms, and GIF stores delays in hundredths of a second. */
  minDelayMs: 20,
} as const;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export const DEFAULT_GIF_WIDTH = 480;
export const DEFAULT_GIF_FPS = 10;

/** How long each frame shows. GIF keeps delays in hundredths of a second, so this rounds to the nearest 10 ms. */
export function frameDelayMs(fps: number): number {
  const safe = Number.isFinite(fps) && fps > 0 ? fps : DEFAULT_GIF_FPS;
  return Math.max(VIDEO_GIF_LIMITS.minDelayMs, Math.round(1000 / safe / 10) * 10);
}

/** Keeps a chosen start and end inside the clip and at least `minLength` apart, moving the end first. */
export function clampClipRange(start: number, end: number, duration: number, minLength: number = VIDEO_GIF_LIMITS.minClipSeconds): { start: number; end: number } {
  const total = Math.max(0, Number.isFinite(duration) ? duration : 0);
  const min = Math.min(minLength, total);
  let s = Math.min(Math.max(Number.isFinite(start) ? start : 0, 0), Math.max(0, total - min));
  let e = Math.min(Math.max(Number.isFinite(end) ? end : total, 0), total);
  if (e - s < min) e = Math.min(total, s + min);
  if (e - s < min) s = Math.max(0, e - min);
  return { start: round3(s), end: round3(e) };
}

/** A readable reason a video file cannot be opened, or null. */
export function checkVideoFile(bytes: number, label = "This video"): string | null {
  if (!(bytes > 0)) return `${label} is empty.`;
  if (bytes > VIDEO_GIF_LIMITS.maxFileBytes) return `${label} is ${Math.round(bytes / 1048576)} MB. The limit is ${VIDEO_GIF_LIMITS.maxFileBytes / 1024 ** 3} GB.`;
  return null;
}

/** A readable reason a video cannot be turned into frames, or null. Audio-only files report a size of 0 x 0. */
export function checkVideoPicture(width: number, height: number, duration: number): string | null {
  if (!(width > 0 && height > 0)) return "This file has no picture, so there is nothing to make a GIF from.";
  if (!Number.isFinite(duration) || duration <= 0) return "The browser could not tell how long this video is.";
  return null;
}

/**
 * How far past `duration` the buffered end may be before the reported length is not believed. Browsers round times, so a few
 * milliseconds of difference is normal; a clip whose header says 0.1 s and whose data runs for 3 s is not.
 */
export const DURATION_MISMATCH_SECONDS = 0.2;

/**
 * True when the length a browser reports is shorter than the video it has actually loaded. Firefox does this for MP4 files
 * recorded by Chrome's MediaRecorder: the header holds the length of the first fragment (`duration` 0.098) while
 * `buffered` ends at the real end (2.945). Seeking past `duration` then lands on `duration`, so every frame would be the same.
 */
export function isDurationUnderstated(duration: number, bufferedEnd: number): boolean {
  if (!Number.isFinite(bufferedEnd) || bufferedEnd <= 0) return false;
  if (!Number.isFinite(duration) || duration < 0) return true;
  return bufferedEnd - duration > DURATION_MISMATCH_SECONDS;
}

/**
 * The real length of a video: the larger of what the player reports and how far its data reaches. Only a reported length that
 * is shorter than the buffered end is corrected, never a longer one, because `buffered` can stop before the end of a long file.
 */
export function realVideoLength(duration: number, bufferedEnd: number): number {
  return isDurationUnderstated(duration, bufferedEnd) ? bufferedEnd : duration;
}

export interface VideoGifPlanInput {
  /** Seconds into the video where the GIF starts and ends. */
  start: number;
  end: number;
  fps: number;
  /** The width asked for. */
  width: number;
  sourceWidth: number;
  sourceHeight: number;
}

export interface VideoGifPlan {
  width: number;
  height: number;
  /** How long each frame shows, in milliseconds. */
  delayMs: number;
  /** The frame rate the delay really gives. */
  fps: number;
  /** The moments in the video, in seconds, that become frames. */
  times: number[];
  /** How many seconds of the video the GIF covers (and how long it plays once). */
  clipSeconds: number;
  /** What was changed from what was asked for, in plain words. Empty when nothing was. */
  notes: string[];
}

const fpsLabel = (fps: number) => (Number.isInteger(fps) ? String(fps) : fps.toFixed(1));

/**
 * Chooses the frames. The picture size and the frame budget are fixed first; if the clip has too many frames for the
 * budget, the frame rate is lowered (never below 5 per second, or the rate asked for if that is lower), and only then is
 * the end of the clip cut. Every change is returned as a note for the page to show.
 */
export function planVideoGif(input: VideoGifPlanInput): VideoGifPlan {
  const { start, end, sourceWidth, sourceHeight } = input;
  const clip = end - start;
  if (!(clip > 0) || !Number.isFinite(clip)) throw new Error("The end must come after the start.");
  if (!(sourceWidth > 0 && sourceHeight > 0)) throw new Error("The video has no picture size.");
  const notes: string[] = [];

  let width = Math.round(Number.isFinite(input.width) && input.width > 0 ? input.width : DEFAULT_GIF_WIDTH);
  if (width > sourceWidth) {
    width = sourceWidth;
    notes.push(`The width was kept at the video's own ${sourceWidth} px: making a GIF wider than its video adds no detail.`);
  }
  if (width > VIDEO_GIF_LIMITS.maxWidth) {
    width = VIDEO_GIF_LIMITS.maxWidth;
    notes.push(`The width was capped at ${VIDEO_GIF_LIMITS.maxWidth} px.`);
  }
  let height = Math.max(1, Math.round((sourceHeight * width) / sourceWidth));
  if (width * height > VIDEO_GIF_LIMITS.maxTotalPixels) {
    const scale = Math.sqrt(VIDEO_GIF_LIMITS.maxTotalPixels / (width * height));
    width = Math.max(1, Math.floor(width * scale));
    height = Math.max(1, Math.floor((sourceHeight * width) / sourceWidth));
    notes.push(`The picture was scaled down to ${width} × ${height} px so that even one frame stays within the ${VIDEO_GIF_LIMITS.maxTotalPixels / 1e6} million pixel limit.`);
  }

  const askedFps = Math.min(VIDEO_GIF_LIMITS.maxFps, Math.max(VIDEO_GIF_LIMITS.minFps, Number.isFinite(input.fps) && input.fps > 0 ? input.fps : DEFAULT_GIF_FPS));
  let delayMs = frameDelayMs(askedFps);
  const budget = Math.max(1, Math.min(VIDEO_GIF_LIMITS.maxFrames, Math.floor(VIDEO_GIF_LIMITS.maxTotalPixels / (width * height))));
  const framesFor = (delay: number) => Math.max(1, Math.ceil((clip * 1000) / delay - 1e-9));
  let frames = framesFor(delayMs);

  if (frames > budget) {
    const floorDelay = frameDelayMs(Math.min(askedFps, VIDEO_GIF_LIMITS.floorFps));
    const neededDelay = Math.ceil((clip * 1000) / budget / 10) * 10;
    const reason = budget === VIDEO_GIF_LIMITS.maxFrames ? `${budget} frames` : `${budget} frames at ${width} × ${height} px (${VIDEO_GIF_LIMITS.maxTotalPixels / 1e6} million pixels in all)`;
    if (neededDelay <= floorDelay) {
      delayMs = Math.max(delayMs, neededDelay);
      frames = framesFor(delayMs);
      notes.push(`The frame rate was lowered from ${fpsLabel(askedFps)} to ${fpsLabel(round3(1000 / delayMs))} per second so the clip fits in ${reason}.`);
    } else {
      delayMs = floorDelay;
      frames = Math.min(budget, framesFor(delayMs));
      notes.push(
        `The clip is too long for ${reason}. The frame rate was lowered to ${fpsLabel(round3(1000 / delayMs))} per second and the end was cut: the GIF covers the first ${round3((frames * delayMs) / 1000)} s of the ${round3(clip)} s you chose.`,
      );
    }
  }

  const times: number[] = [];
  for (let i = 0; i < frames; i++) times.push(round3(Math.min(start + (i * delayMs) / 1000, end - 0.001)));
  return { width, height, delayMs, fps: 1000 / delayMs, times, clipSeconds: Math.min(clip, (frames * delayMs) / 1000), notes };
}

/**
 * A rough size for the finished GIF: the size of the first frame written as a one-frame GIF with the same settings, times
 * the number of frames. Later frames can be smaller (Optimize keeps only what changes) or larger (more detail), so this is a
 * guide, not a promise; the real size is shown once the GIF is made.
 */
export function estimateGifBytes(firstFrameBytes: number, frames: number): number {
  if (!(firstFrameBytes > 0) || !(frames > 0)) return 0;
  return Math.round(firstFrameBytes * frames);
}

const FORMAT_PROBES: readonly (readonly [label: string, type: string])[] = [
  ["MP4 (H.264)", 'video/mp4; codecs="avc1.42E01E"'],
  ["MP4 (H.265)", 'video/mp4; codecs="hvc1.1.6.L93.B0"'],
  ["MP4 (AV1)", 'video/mp4; codecs="av01.0.05M.08"'],
  ["WebM (VP8)", 'video/webm; codecs="vp8"'],
  ["WebM (VP9)", 'video/webm; codecs="vp9"'],
  ["WebM (AV1)", 'video/webm; codecs="av01.0.05M.08"'],
  ["QuickTime (MOV)", "video/quicktime"],
  ["Ogg (Theora)", 'video/ogg; codecs="theora"'],
];

/** The video formats a browser says it can play, from its `canPlayType`. "" means it cannot; "maybe" and "probably" mean it can try. */
export function describePlayableFormats(canPlayType: (type: string) => string): string[] {
  return FORMAT_PROBES.filter(([, type]) => canPlayType(type) !== "").map(([label]) => label);
}

/** "0:07.50" for 7.5 seconds, "1:02:03.00" past an hour. */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const total = Math.floor(safe);
  const hundredths = Math.min(99, Math.round((safe - total) * 100));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = `${String(s).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
