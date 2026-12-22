import { DURATION_MISMATCH_SECONDS, checkVideoPicture, describePlayableFormats, isDurationUnderstated, realVideoLength } from "@toolwright/core/video-to-gif";
import type { RawPicture } from "./gif.worker";
import { createWatchdog, WORKER_TIMEOUTS } from "./worker-watchdog";

/**
 * Reads pictures out of a video with the browser's own player: a <video> element is pointed at the file, moved to each
 * moment with `currentTime`, and the frame it shows is copied onto a canvas. No decoder library, no WebAssembly, no upload.
 * The element is hidden and never plays sound.
 */

export interface VideoInfo {
  duration: number;
  width: number;
  height: number;
}

/** The longest the play-through that finds a video's real length may take: one hour of video at 16 times speed, plus slack. */
const PLAY_THROUGH_MAX_MS = 5 * 60_000;

export class VideoAborted extends Error {
  constructor() {
    super("Cancelled.");
    this.name = "VideoAborted";
  }
}

/** The formats this browser says it can play, for the message shown when a file cannot be read. */
export function playableVideoFormats(): string[] {
  if (typeof document === "undefined") return [];
  return describePlayableFormats((type) => document.createElement("video").canPlayType(type));
}

export function unreadableVideoMessage(name: string): string {
  const formats = playableVideoFormats();
  const list = formats.length > 0 ? `This browser can play: ${formats.join(", ")}.` : "This browser reports that it can play no video formats.";
  return `This browser could not read “${name}” as a video. ${list} Save or export the clip in one of those formats and try again.`;
}

function waitFor(target: EventTarget, events: string[], failOn: string[] = ["error"]): Promise<string> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      for (const e of events) target.removeEventListener(e, onOk);
      for (const e of failOn) target.removeEventListener(e, onFail);
    };
    const onOk = (event: Event) => (cleanup(), resolve(event.type));
    const onFail = () => (cleanup(), reject(new Error("The video stopped loading.")));
    for (const e of events) target.addEventListener(e, onOk);
    for (const e of failOn) target.addEventListener(e, onFail);
  });
}

function withTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Moves to `time` and resolves when the browser has the frame. Setting the time it is already at fires no event. */
async function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  if (Math.abs(video.currentTime - time) > 1e-4) {
    const seeked = waitFor(video, ["seeked"]);
    video.currentTime = time;
    await seeked;
  }
  if (video.readyState < 2) await waitFor(video, ["loadeddata", "canplay"]);
}

/** How far the loaded data of a video reaches, in seconds; 0 when nothing is loaded. */
function bufferedEnd(video: HTMLVideoElement): number {
  const ranges = video.buffered;
  return ranges.length > 0 ? ranges.end(ranges.length - 1) : 0;
}

/**
 * Plays the muted, hidden video to its end at the fastest speed the browser allows, so that it learns how long the file really
 * is. Firefox reads the length of an MP4 recorded by Chrome's MediaRecorder from its first fragment (about 0.1 s) and only
 * corrects it as the video plays; until then it cannot seek past that point. Gives up if no time passes for
 * `WORKER_TIMEOUTS.videoSeekMs`, and leaves the video back at the start.
 */
async function playThrough(video: HTMLVideoElement): Promise<void> {
  let stalled: ((reason: Error) => void) | null = null;
  const stall = new Promise<never>((_, reject) => {
    stalled = reject;
  });
  stall.catch(() => {});
  const watchdog = createWatchdog(WORKER_TIMEOUTS.videoSeekMs, () => stalled?.(new Error("The browser stopped playing this video while trying to find its length.")));
  const bump = () => watchdog.bump();
  video.addEventListener("timeupdate", bump);
  try {
    const finished = waitFor(video, ["ended"]);
    finished.catch(() => {});
    try {
      video.playbackRate = 16;
    } catch {
      // Some browsers refuse a fast rate; playing at normal speed still finds the length.
    }
    try {
      await video.play();
    } catch {
      throw new Error("The browser would not play this video, so it could not find its length.");
    }
    await Promise.race([finished, stall]);
  } finally {
    watchdog.clear();
    video.removeEventListener("timeupdate", bump);
    video.pause();
    video.playbackRate = 1;
  }
  await seekTo(video, 0);
}

function hiddenVideo(url: string): HTMLVideoElement {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.setAttribute("aria-hidden", "true");
  video.tabIndex = -1;
  video.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  video.src = url;
  document.body.appendChild(video);
  return video;
}

/** Stops the decoder and takes the element out of the page. The object URL is revoked by whoever made it. */
export function releaseVideo(video: HTMLVideoElement | null): void {
  if (!video) return;
  video.pause();
  video.removeAttribute("src");
  video.load();
  video.remove();
}

/**
 * Opens a video from an object URL and reads its length and picture size. Recordings made in the browser (WebM from a
 * MediaRecorder) often report an infinite length until the end has been reached once, so that case is resolved by jumping
 * to the end and back. Some MP4 recordings report a length of a fraction of a second while the file holds seconds more
 * (`buffered` shows how far it reaches); those are played through once, muted and fast, so the browser learns the real length.
 */
export async function openVideo(url: string, name: string): Promise<{ video: HTMLVideoElement; info: VideoInfo }> {
  const video = hiddenVideo(url);
  try {
    await withTimeout(waitFor(video, ["loadedmetadata"]), WORKER_TIMEOUTS.videoSeekMs, "The video took too long to open.");
    if (!Number.isFinite(video.duration)) {
      const resolved = waitFor(video, ["durationchange", "seeked"]);
      video.currentTime = 1e101;
      await withTimeout(resolved, WORKER_TIMEOUTS.videoSeekMs, "The browser could not work out how long this video is.");
      if (Number.isFinite(video.duration)) await seekTo(video, 0);
    }
    if (isDurationUnderstated(video.duration, bufferedEnd(video))) await withTimeout(playThrough(video), PLAY_THROUGH_MAX_MS, "The browser took too long to find how long this video is.");
    const length = realVideoLength(video.duration, bufferedEnd(video));
    if (Number.isFinite(video.duration) && length - video.duration > DURATION_MISMATCH_SECONDS) {
      throw new Error(`This browser reads only the first ${video.duration.toFixed(1)} s of this video, though the file holds about ${length.toFixed(1)} s, so the later frames cannot be read. Try another browser, or save the clip again.`);
    }
    const info = { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
    const problem = checkVideoPicture(info.width, info.height, info.duration);
    if (problem) throw new Error(problem);
    await seekTo(video, 0);
    return { video, info };
  } catch (err) {
    releaseVideo(video);
    // A file the browser cannot decode fails here with a bare "stopped loading"; say which formats do work.
    const readable = err instanceof Error && /no picture|how long|too long|only the first|find its length/.test(err.message);
    throw readable ? err : new Error(unreadableVideoMessage(name));
  }
}

/**
 * Copies the frames at `times` (seconds) onto a canvas of the given size and gives their pixels one after the other. Stops with an error if the
 * browser takes longer than `WORKER_TIMEOUTS.videoSeekMs` to produce the next frame. When `signal` is aborted it stops at once,
 * even in the middle of a seek, and throws {@link VideoAborted}; this is what happens when the video is released under it.
 */
export async function* readVideoFrames(
  video: HTMLVideoElement,
  times: readonly number[],
  width: number,
  height: number,
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): AsyncGenerator<RawPicture> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot read pictures from a video.");
  let stalled: ((reason: Error) => void) | null = null;
  const stall = new Promise<never>((_, reject) => {
    stalled = reject;
  });
  const watchdog = createWatchdog(WORKER_TIMEOUTS.videoSeekMs, () => stalled?.(new Error("The browser stopped producing frames from this video. Try a shorter clip or a smaller width.")));
  const { signal } = options;
  let onAbort: (() => void) | null = null;
  const aborted = new Promise<never>((_, reject) => {
    if (!signal) return;
    onAbort = () => reject(new VideoAborted());
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  aborted.catch(() => {});
  try {
    for (let i = 0; i < times.length; i++) {
      if (signal?.aborted) throw new VideoAborted();
      await Promise.race([seekTo(video, times[i]!), stall, aborted]);
      ctx.drawImage(video, 0, 0, width, height);
      yield { width, height, pixels: ctx.getImageData(0, 0, width, height).data.buffer };
      watchdog.bump();
      options.onProgress?.(i + 1, times.length);
    }
  } finally {
    watchdog.clear();
    if (onAbort) signal?.removeEventListener("abort", onAbort);
    stall.catch(() => {});
  }
}

/** One frame on its own. */
export async function readVideoFrame(video: HTMLVideoElement, time: number, width: number, height: number, signal?: AbortSignal): Promise<RawPicture> {
  for await (const picture of readVideoFrames(video, [time], width, height, { signal })) return picture;
  throw new VideoAborted();
}
