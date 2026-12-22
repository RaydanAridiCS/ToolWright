/**
 * Browser-side HEIC/HEIF conversion helper.
 *
 * Strategy:
 * 1. Validate container bounds and ISO BMFF `ftyp` header in pure TypeScript (`@toolwright/core/heic-to-jpg`).
 * 2. Try the browser's own native decoder (`createImageBitmap`) first — zero extra bytes downloaded on
 *    browsers that support HEIC natively (such as Safari on macOS/iOS).
 * 3. Only if native decoding fails, start the dedicated classic worker at `/heic/worker.js`, which loads
 *    the separate, unmodified WebAssembly decoder under `/heic/`. WebAssembly never runs on pages.
 */

import { checkImagePixels } from "@toolwright/core/file-limits";
import {
  HEIC_LIMITS,
  embedExifIntoJpeg,
  embedExifIntoPng,
  extractHeicExifTiff,
  inspectHeicContainer,
  normalizeHeicOptions,
  type HeicConvertOptions,
} from "@toolwright/core/heic-to-jpg";
import { blobToBytes, checkBigCanvas } from "./image";
import { WORKER_TIMEOUTS, createWatchdog, type WorkerWatchdog } from "./worker-watchdog";

export type HeicDecoderEngine = "native" | "libheif";

export interface HeicDecodedResult {
  blob: Blob;
  width: number;
  height: number;
  mime: "image/jpeg" | "image/png";
  engine: HeicDecoderEngine;
  metadataKept: boolean;
  metadataNote?: string;
}

interface PendingJob {
  id: number;
  resolve: (value: { width: number; height: number; rgba: Uint8ClampedArray<ArrayBuffer> }) => void;
  reject: (err: Error) => void;
  watchdog: WorkerWatchdog;
  cleanupAbort?: () => void;
}

let worker: Worker | null = null;
let nextId = 1;
let currentJob: PendingJob | null = null;

function disposeWorker(reason?: Error) {
  if (worker) {
    try {
      worker.terminate();
    } catch {
      // ignore termination errors
    }
    worker = null;
  }
  if (currentJob) {
    const job = currentJob;
    currentJob = null;
    job.watchdog.clear();
    job.cleanupAbort?.();
    if (reason) job.reject(reason);
  }
}

function ensureWorker(): Worker {
  if (worker) return worker;
  const instance = new Worker("/heic/worker.js");
  instance.onmessage = (event: MessageEvent) => {
    const data = event.data as
      | { id: number; type: "progress"; stage?: string }
      | { id: number; type: "result"; width: number; height: number; rgba: ArrayBuffer }
      | { id: number; type: "error"; error?: string }
      | undefined;
    if (!data || !currentJob || data.id !== currentJob.id) return;

    if (data.type === "progress") {
      currentJob.watchdog.bump();
      return;
    }

    const job = currentJob;
    currentJob = null;
    job.watchdog.clear();
    job.cleanupAbort?.();

    if (data.type === "result") {
      job.resolve({
        width: data.width,
        height: data.height,
        rgba: new Uint8ClampedArray(data.rgba),
      });
    } else {
      job.reject(new Error(data.error || "Could not decode this HEIC image."));
    }
  };
  instance.onerror = (event) => {
    disposeWorker(new Error(event.message || "The local HEIC decoder worker crashed."));
  };
  worker = instance;
  return instance;
}

function decodeViaWorker(bytes: Uint8Array, signal?: AbortSignal): Promise<{ width: number; height: number; rgba: Uint8ClampedArray<ArrayBuffer> }> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException("Conversion cancelled.", "AbortError"));
  }
  if (typeof Worker === "undefined") {
    return Promise.reject(new Error("Web Workers are not available in this browser."));
  }

  // Copy into a dedicated ArrayBuffer so transferring it never detaches the caller's bytes (needed for optional EXIF).
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);

  return new Promise((resolve, reject) => {
    const id = nextId++;
    const w = ensureWorker();
    const watchdog = createWatchdog(WORKER_TIMEOUTS.heicMs, () => {
      disposeWorker(new Error("Decoding timed out after 60 seconds and the worker was restarted."));
    });

    const onAbort = () => {
      disposeWorker(new DOMException("Conversion cancelled.", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    currentJob = {
      id,
      resolve,
      reject,
      watchdog,
      cleanupAbort: () => signal?.removeEventListener("abort", onAbort),
    };

    w.postMessage({ id, buffer: copy.buffer }, [copy.buffer]);
  });
}

async function encodeCanvas(
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  width: number,
  height: number,
  mime: "image/jpeg" | "image/png",
  quality: number,
): Promise<Blob> {
  checkImagePixels(width, height, HEIC_LIMITS.maxPixels, HEIC_LIMITS.maxDimension);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.width = canvas.height = 0;
    throw new Error("Your browser does not support canvas, which this tool needs.");
  }
  checkBigCanvas(canvas, ctx);
  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  draw(ctx, width, height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, mime === "image/jpeg" ? quality : undefined),
  );
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("Could not encode the converted image. It may be too large for this browser.");
  return blob;
}

async function tryNativeHeicDecode(
  file: Blob,
  mime: "image/jpeg" | "image/png",
  quality: number,
): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const { width, height } = bitmap;
      checkImagePixels(width, height, HEIC_LIMITS.maxPixels, HEIC_LIMITS.maxDimension);
      const blob = await encodeCanvas(
        (ctx, w, h) => {
          ctx.drawImage(bitmap, 0, 0, w, h);
        },
        width,
        height,
        mime,
        quality,
      );
      return { blob, width, height };
    } finally {
      bitmap.close();
    }
  } catch (err) {
    if (err instanceof Error && (err.name === "FileLimitError" || err.name === "CanvasTooLargeError")) throw err;
    return null;
  }
}

/**
 * Converts a single HEIC/HEIF file to JPG or PNG in the browser.
 * Tries the browser's own decoder first and falls back to `/heic/worker.js` only when needed.
 */
export async function convertHeicFile(
  file: File,
  rawOptions: Partial<HeicConvertOptions> = {},
  signal?: AbortSignal,
): Promise<HeicDecodedResult> {
  if (signal?.aborted) {
    throw new DOMException("Conversion cancelled.", "AbortError");
  }

  const options = normalizeHeicOptions(rawOptions);
  const mime: "image/jpeg" | "image/png" = options.format === "png" ? "image/png" : "image/jpeg";
  const inputBytes = new Uint8Array(await file.arrayBuffer());
  inspectHeicContainer(inputBytes, file.name);

  if (signal?.aborted) {
    throw new DOMException("Conversion cancelled.", "AbortError");
  }

  let blob: Blob;
  let width: number;
  let height: number;
  let engine: HeicDecoderEngine;

  const nativeResult = await tryNativeHeicDecode(file, mime, options.quality);
  if (nativeResult) {
    blob = nativeResult.blob;
    width = nativeResult.width;
    height = nativeResult.height;
    engine = "native";
  } else {
    const decoded = await decodeViaWorker(inputBytes, signal);
    width = decoded.width;
    height = decoded.height;
    blob = await encodeCanvas(
      (ctx, w, h) => {
        const imageData = new ImageData(decoded.rgba, w, h);
        ctx.putImageData(imageData, 0, 0);
      },
      width,
      height,
      mime,
      options.quality,
    );
    engine = "libheif";
  }

  let metadataKept = false;
  let metadataNote: string | undefined;

  if (options.keepMetadata) {
    const tiff = extractHeicExifTiff(inputBytes);
    if (!tiff) {
      metadataNote = "No EXIF metadata block was found in this HEIC file.";
    } else {
      const encodedBytes = await blobToBytes(blob);
      const embedded =
        mime === "image/jpeg" ? embedExifIntoJpeg(encodedBytes, tiff) : embedExifIntoPng(encodedBytes, tiff);
      blob = new Blob([embedded.data as Uint8Array<ArrayBuffer>], { type: mime });
      metadataKept = embedded.embedded;
      if (!embedded.embedded && embedded.reason) {
        metadataNote = embedded.reason;
      }
    }
  }

  return {
    blob,
    width,
    height,
    mime,
    engine,
    metadataKept,
    metadataNote,
  };
}

/** Terminates any cached HEIC worker (e.g. on page unmount or manual reset). */
export function resetHeicWorker() {
  disposeWorker();
}
