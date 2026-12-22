/// <reference lib="webworker" />
/**
 * Reads, edits and writes animated GIFs off the main thread. Decoding and quantizing hundreds of frames are long
 * synchronous calls that would freeze the tab, and a worker can be terminated instantly when the user cancels.
 * It holds the pictures of one GIF, once. They are never sent anywhere else.
 */
import {
  boomerangFrames,
  changePictures,
  changeSpeed,
  checkGifBudget,
  decodeGif,
  dropFrames,
  fitRgba,
  measureGif,
  reverseFrames,
  setDelay,
  totalDuration,
  trimFrames,
  writeGif,
  type EncodeOptions,
  type GifImage,
  type GifSource,
} from "@toolwright/core/gif-tools";
import { crc32 } from "@toolwright/core/crc32";
import { createBlobWriter } from "./blob-writer";
import { errorMessage } from "./format";
import { readInto } from "./read-into";
import { zipBlobs } from "./zip";

export interface GifInfo {
  width: number;
  height: number;
  frames: number;
  loop: number;
  durationMs: number;
}

export interface EditSettings {
  /** Frames to keep, counted from 1 and including both ends. */
  from: number;
  to: number;
  /** Keep one frame in every n. 1 keeps all. */
  keepEvery: number;
  order: "normal" | "reverse" | "boomerang";
  /** Playing speed. 1 leaves the timing alone. */
  speed: number;
  /** When set, every frame gets this delay (ms) instead. */
  fixedDelayMs: number | null;
  rotate: 0 | 90 | 180 | 270;
  flip: "none" | "horizontal" | "vertical";
  /** New width in pixels, or null to keep the size. */
  width: number | null;
  loop: number;
  maxColors: number;
  optimize: boolean;
}

export interface MakeSettings {
  /** How many pictures will come. */
  count: number;
  width: number;
  height: number;
  fit: "contain" | "cover" | "stretch";
  background: [number, number, number, number];
  delayMs: number;
  loop: number;
  maxColors: number;
  optimize: boolean;
}

/** RGBA pixels. The worker takes their memory. */
export interface RawPicture {
  width: number;
  height: number;
  pixels: ArrayBuffer;
}

export type GifRequest =
  /** A GIF with more pixels than `askAbove` over all its frames is only measured. */
  | { type: "load"; id: number; file: File; askAbove: number }
  | { type: "edit"; id: number; settings: EditSettings }
  /** Every frame of the loaded GIF as a PNG, in one ZIP. */
  | { type: "frames"; id: number }
  /** Making a GIF takes one "begin", every picture on its own, and one "finish", so that they do not all wait here at once. */
  | { type: "begin"; id: number; settings: MakeSettings }
  | { type: "picture"; id: number; picture: RawPicture }
  | { type: "finish"; id: number };

export type GifReply =
  | { type: "loaded"; id: number; info: GifInfo }
  | { type: "big"; id: number; totalPixels: number }
  | { type: "progress"; id: number; done: number; total: number }
  | { type: "ready"; id: number }
  | { type: "result"; id: number; blob: Blob; info: GifInfo }
  | { type: "frames"; id: number; zip: Blob }
  | { type: "error"; id: number; message: string };

const scope = self as unknown as { postMessage(message: GifReply, transfer?: Transferable[]): void; onmessage: ((event: MessageEvent<GifRequest>) => void) | null };
let loaded: GifImage | null = null;
let newest = 0;
let making: { settings: MakeSettings; pictures: (Uint8ClampedArray | null)[] } | null = null;

const infoOf = (source: GifSource): GifInfo => ({ width: source.width, height: source.height, frames: source.pictures.length, loop: source.loop, durationMs: totalDuration(source.pictures) });

function write(source: GifSource, id: number, options: EncodeOptions) {
  const file = createBlobWriter();
  writeGif(source, { ...options, onProgress: (done, total) => scope.postMessage({ type: "progress", id, done, total }) }, file.write);
  scope.postMessage({ type: "result", id, blob: file.finish("image/gif"), info: infoOf(source) });
}

function applyEdits(image: GifImage, s: EditSettings): GifSource {
  let frames = trimFrames(image.frames, s.from, s.to);
  if (s.keepEvery > 1) frames = dropFrames(frames, s.keepEvery);
  if (s.fixedDelayMs !== null) frames = setDelay(frames, s.fixedDelayMs);
  else if (s.speed !== 1) frames = changeSpeed(frames, s.speed);
  const source = changePictures({ ...image, frames, loop: s.loop }, s);
  // Last, so that a picture that is shown twice is changed once.
  if (s.order === "reverse") return { ...source, pictures: reverseFrames(source.pictures) };
  if (s.order === "boomerang") return { ...source, pictures: boomerangFrames(source.pictures) };
  return source;
}

async function saveFrames({ width, height, frames }: GifImage, id: number): Promise<Blob> {
  const canvas = typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(width, height);
  const context = canvas?.getContext("2d");
  if (!canvas || !context) throw new Error("This browser cannot make PNG pictures.");
  const digits = String(frames.length).length;
  let done = 0;
  const save = async (i: number) => {
    const blob = await canvas.convertToBlob({ type: "image/png" });
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    scope.postMessage({ type: "progress", id, done: ++done, total: frames.length });
    return { name: `frame-${String(i + 1).padStart(digits, "0")}.png`, blob, crc };
  };
  const pictures: ReturnType<typeof save>[] = [];
  for (const [i, { rgba }] of frames.entries()) {
    context.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
    // Each has its own copy of the canvas from here on. Firefox writes a few at a time, which is twice as fast.
    pictures.push(save(i));
    await pictures[i - 3];
  }
  return zipBlobs(await Promise.all(pictures));
}

async function answer(request: GifRequest): Promise<void> {
  const { id } = request;
  switch (request.type) {
    case "load": {
      loaded = null;
      const bytes = await readInto(request.file, new Uint8Array(request.file.size));
      if (id !== newest) return; // another file was chosen in the meantime
      const { width, height, frames } = measureGif(bytes);
      const totalPixels = width * height * frames;
      if (totalPixels > request.askAbove) return scope.postMessage({ type: "big", id, totalPixels });
      loaded = decodeGif(bytes);
      return scope.postMessage({ type: "loaded", id, info: { width, height, frames, loop: loaded.loop, durationMs: totalDuration(loaded.frames) } });
    }
    case "edit": {
      if (!loaded) throw new Error("Load a GIF first.");
      const { maxColors, optimize } = request.settings;
      return write(applyEdits(loaded, request.settings), id, { maxColors, optimize });
    }
    case "frames": {
      if (!loaded) throw new Error("Load a GIF first.");
      return scope.postMessage({ type: "frames", id, zip: await saveFrames(loaded, id) });
    }
    case "begin": {
      making = null;
      const { settings } = request;
      if (settings.count === 0) throw new Error("Add at least one picture.");
      const problem = checkGifBudget(settings.width, settings.height, settings.count);
      if (problem) throw new Error(problem);
      making = { settings, pictures: [] };
      return scope.postMessage({ type: "ready", id });
    }
    case "picture": {
      if (!making) throw new Error("Nothing is being made.");
      const { width, height, fit, background } = making.settings;
      const { picture } = request;
      making.pictures.push(fitRgba(new Uint8ClampedArray(picture.pixels), picture.width, picture.height, width, height, fit, background));
      return scope.postMessage({ type: "ready", id });
    }
    case "finish": {
      if (!making) throw new Error("Nothing is being made.");
      const { settings, pictures } = making;
      making = null;
      const { width, height, loop, delayMs, maxColors, optimize } = settings;
      return write({ width, height, loop, pictures: pictures.map((_, i) => ({ delayMs, pixels: () => pictures[i]!, done: () => (pictures[i] = null) })) }, id, { maxColors, optimize });
    }
  }
}

scope.onmessage = ({ data }) => {
  newest = data.id;
  answer(data).catch((err: unknown) => {
    making = null;
    scope.postMessage({ type: "error", id: data.id, message: errorMessage(err, "Something went wrong with this GIF.") });
  });
};
