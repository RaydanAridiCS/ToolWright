/// <reference lib="webworker" />
/**
 * Runs the "Keep text" mode off the main thread. Parsing and saving a large PDF are long synchronous calls
 * that would freeze the tab, and a worker can be terminated instantly when the user cancels.
 * The bytes arrive once, are kept here, and are never sent anywhere else.
 */
import {
  analyzePdf,
  assessPhotographic,
  compressPdfImages,
  CompressCancelled,
  effectiveMaxImageDpi,
  searchPdfUnderTarget,
  stripJpegExif,
  type CompressResult,
  type CompressSettings,
  type PdfAnalysis,
  type PdfTargetProgress,
  type Recompress,
} from "@toolwright/core/pdf-compress";

export interface TargetCompressWorkerResult {
  hit: boolean;
  attempts: number;
  rounds: number;
  settings: CompressSettings | null;
  result: CompressResult | null;
}

export type WorkerRequest =
  | { type: "load"; bytes: Uint8Array }
  | { type: "analyze"; id: number }
  | { type: "compress"; id: number; settings: CompressSettings }
  | { type: "compress-target"; id: number; targetBytes: number };

export type WorkerReply =
  | { type: "analysis"; id: number; analysis: PdfAnalysis }
  | { type: "progress"; id: number; done: number; total: number }
  | { type: "target-progress"; id: number; progress: PdfTargetProgress }
  | { type: "result"; id: number; result: CompressResult }
  | { type: "target-result"; id: number; result: TargetCompressWorkerResult }
  | { type: "error"; id: number; message: string; cancelled?: boolean };

const scope = self as unknown as { postMessage(message: WorkerReply, transfer?: Transferable[]): void; onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null };
let bytes: Uint8Array | null = null;

/** Decodes a JPEG, scales it to the target size and encodes it again. Null means "leave this image alone". */
const recompress: Recompress = async (job) => {
  let bitmap: ImageBitmap | null = null;
  try {
    // A PDF ignores the EXIF orientation tag, but browsers apply it when decoding (even with imageOrientation: "none"),
    // so the tag is cut out first. If the decoded size still differs from the PDF's, leave the image alone.
    bitmap = await createImageBitmap(new Blob([stripJpegExif(job.data) as BlobPart], { type: "image/jpeg" }), { imageOrientation: "none" });
    if (bitmap.width !== job.width || bitmap.height !== job.height) return null;

    // Fast photographic assessment: sample at 64x64 to measure entropy and variance
    const sampleWidth = Math.min(64, job.width);
    const sampleHeight = Math.min(64, job.height);
    const sampleCanvas = new OffscreenCanvas(sampleWidth, sampleHeight);
    const sampleCtx = sampleCanvas.getContext("2d");
    let isPhoto = true;
    if (sampleCtx) {
      sampleCtx.drawImage(bitmap, 0, 0, sampleWidth, sampleHeight);
      const imgData = sampleCtx.getImageData(0, 0, sampleWidth, sampleHeight);
      isPhoto = assessPhotographic(imgData.data, sampleWidth, sampleHeight).isPhoto;
    }

    // Preserve sharpness on line art, diagrams and logos by keeping quality at 85% or higher
    const quality = isPhoto ? job.quality : Math.max(job.quality, 0.85);

    const canvas = new OffscreenCanvas(job.targetWidth, job.targetHeight);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, job.targetWidth, job.targetHeight);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
    if (blob.type !== "image/jpeg") return null;
    return { data: new Uint8Array(await blob.arrayBuffer()), width: job.targetWidth, height: job.targetHeight, components: 3, isPhoto };
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
};

const messageOf = (err: unknown) => (err instanceof Error && err.message ? err.message : "The PDF could not be processed.");

scope.onmessage = async (event) => {
  const request = event.data;
  if (request.type === "load") {
    bytes = request.bytes;
    return;
  }
  const { id } = request;
  try {
    if (!bytes) throw new Error("The PDF was not loaded.");
    if (request.type === "analyze") {
      scope.postMessage({ type: "analysis", id, analysis: await analyzePdf(bytes) });
    } else if (request.type === "compress-target") {
      const analysis = await analyzePdf(bytes);
      const startDpi = effectiveMaxImageDpi(analysis);
      const search = await searchPdfUnderTarget(
        request.targetBytes,
        async (settings) => {
          const res = await compressPdfImages(bytes!, settings, recompress);
          return { size: res.outcome.after, result: res };
        },
        {
          startDpi,
          onProgress: (progress) => scope.postMessage({ type: "target-progress", id, progress }),
        },
      );
      const bestResult = search.best?.payload.result ?? null;
      const reply: TargetCompressWorkerResult = {
        hit: search.hit,
        attempts: search.attempts,
        rounds: search.rounds,
        settings: search.best?.settings ?? null,
        result: bestResult,
      };
      scope.postMessage({ type: "target-result", id, result: reply }, bestResult?.data ? [bestResult.data.buffer as ArrayBuffer] : []);
    } else {
      const result = await compressPdfImages(bytes, request.settings, recompress, { onProgress: (p) => scope.postMessage({ type: "progress", id, ...p }) });
      scope.postMessage({ type: "result", id, result }, result.data ? [result.data.buffer as ArrayBuffer] : []);
    }
  } catch (err) {
    scope.postMessage({ type: "error", id, message: messageOf(err), cancelled: err instanceof CompressCancelled });
  }
};
