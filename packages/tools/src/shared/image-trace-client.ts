import { FileLimitError } from "@toolwright/core/file-limits";
import { MAX_TRACE_PIXELS } from "@toolwright/core/image-trace-limits";
import type { TraceOptions, TraceResult } from "@toolwright/core/image-trace";
import type { TraceReply, TraceRequest } from "./image-trace.worker";
import { loadImage, type LoadedImage } from "./image";
import { createWatchdog, WORKER_TIMEOUTS } from "./worker-watchdog";

export class TraceAborted extends Error {
  constructor() {
    super("Tracing was cancelled.");
    this.name = "TraceAborted";
  }
}

export interface DecodedPicture {
  width: number;
  height: number;
  pixels: ArrayBuffer;
  /** Set when the picture was made smaller to fit the tracing limit: its original size. */
  shrunkFrom?: { width: number; height: number };
}

/** Read a picture file into pixels, shrinking it if it is above the tracing limit. Needs the browser. */
export async function decodePicture(file: File): Promise<DecodedPicture> {
  let image: LoadedImage;
  try {
    image = await loadImage(file);
  } catch (err) {
    if (err instanceof FileLimitError) throw err;
    throw new Error("This picture could not be read. Use a PNG, JPG, WebP, GIF or BMP file.");
  }
  try {
    const shrink = Math.min(1, Math.sqrt(MAX_TRACE_PIXELS / (image.width * image.height)));
    const width = Math.max(1, Math.floor(image.width * shrink));
    const height = Math.max(1, Math.floor(image.height * shrink));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("This browser cannot read pictures.");
    context.imageSmoothingQuality = "high";
    context.drawImage(image.source, 0, 0, width, height);
    const data = context.getImageData(0, 0, width, height).data;
    return { width, height, pixels: data.buffer, shrunkFrom: shrink < 1 ? { width: image.width, height: image.height } : undefined };
  } finally {
    image.dispose();
  }
}

/** Trace in a worker. `cancel()` stops it at once; a stalled worker is terminated automatically. */
export function traceInWorker(
  picture: DecodedPicture,
  options: TraceOptions,
  timeoutMs: number = WORKER_TIMEOUTS.imageTraceMs,
): { promise: Promise<TraceResult>; cancel(): void } {
  const worker = new Worker(new URL("./image-trace.worker.ts", import.meta.url), { type: "module" });
  let reject: (reason: unknown) => void = () => {};
  let watchdog: ReturnType<typeof createWatchdog> | null = null;
  const promise = new Promise<TraceResult>((res, rej) => {
    reject = rej;
    watchdog = createWatchdog(timeoutMs, () => {
      worker.terminate();
      rej(new Error("Tracing timed out. Try a smaller image or fewer colours."));
    });
    worker.onmessage = (event: MessageEvent<TraceReply>) => {
      watchdog?.clear();
      worker.terminate();
      if (event.data.type === "result") res(event.data.result);
      else rej(new Error(event.data.message));
    };
    worker.onerror = () => {
      watchdog?.clear();
      worker.terminate();
      rej(new Error("Tracing failed in this browser."));
    };
  });
  // The pixels are copied, so the same decoded picture can be traced again with other settings.
  const request: TraceRequest = { width: picture.width, height: picture.height, pixels: picture.pixels.slice(0), options };
  worker.postMessage(request, [request.pixels]);
  return {
    promise,
    cancel() {
      watchdog?.clear();
      worker.terminate();
      reject(new TraceAborted());
    },
  };
}
