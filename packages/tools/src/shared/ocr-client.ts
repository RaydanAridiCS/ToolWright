import { checkOcrFile, OCR_LIMITS, timeLeft, type OcrLanguage } from "@toolwright/core/ocr";
import type { OcrLine } from "@toolwright/core/ocr-layout";
import { createThumbnailer, type PageThumbnailer } from "./pdf-raster";
import { createWatchdog, WORKER_TIMEOUTS, type WorkerWatchdog } from "./worker-watchdog";

export interface OcrProgress {
  label: string;
  percent: number;
  /** How many pages a stop would keep. Missing until the first one is read. */
  finished?: number;
}
export interface OcrResult {
  /** The text of each page that was read, from the first on. Shorter than `pageCount` when the run was stopped or failed. */
  pages: string[];
  pageCount: number;
  /** Why it did not reach the last page, if that was not the visitor's wish. */
  problem?: string;
  textLayers: (Uint8Array | null)[];
  skippedPages: number;
  /** Lines with word positions, when `layout` was asked for. */
  layouts: (OcrLine[] | null)[];
}
export interface OcrOptions {
  pdfTextOnly?: boolean;
  skipExistingText?: boolean;
  /** Also return where each word is, for layout. */
  layout?: boolean;
  /** Stops reading and gives the pages that are finished. Before the first one is, it cancels like `signal`. */
  finish?: AbortSignal;
}

interface RawLine { words?: { text?: string; confidence?: number; bbox?: OcrLine["bbox"] }[]; baseline?: OcrLine["baseline"]; rowAttributes?: { rowHeight?: number }; bbox?: OcrLine["bbox"] }
interface RawBlock { paragraphs?: { lines?: RawLine[] }[] }

/** Keep only what layout needs from Tesseract's block tree. */
function layoutLines(blocks: RawBlock[] | null | undefined): OcrLine[] {
  const zero = { x0: 0, y0: 0, x1: 0, y1: 0 };
  return (blocks ?? []).flatMap((block) => (block.paragraphs ?? []).flatMap((paragraph) => (paragraph.lines ?? []).map((line): OcrLine => ({
    words: (line.words ?? []).map((word) => ({ text: String(word.text ?? ""), confidence: Number(word.confidence ?? 0), bbox: word.bbox ?? zero })),
    baseline: line.baseline ?? zero, rowHeight: Number(line.rowAttributes?.rowHeight ?? 0), bbox: line.bbox ?? zero,
  }))));
}

/** Use Tesseract's serial worker protocol so cancellation can terminate even engine initialization.
 * Runtime assets come from the lockfile's package; browser tests exercise this protocol end to end. */
export async function recognizeDocument(file: File, language: OcrLanguage, isPdf: boolean, signal: AbortSignal, onProgress: (progress: OcrProgress) => void, options: OcrOptions = {}): Promise<OcrResult> {
  checkOcrFile(file.size);
  const stopped = () => { if (signal.aborted || options.finish?.aborted) throw new DOMException("Cancelled", "AbortError"); };
  stopped();
  onProgress({ label: "Loading the text recognition engine", percent: 0 });
  const worker = new Worker("/ocr/worker.min.js");
  let renderer: PageThumbnailer | undefined;
  let pageIndex = 0;
  let pageCount = 1;
  let serial = 0;
  let left: string | null = null;
  const pages: string[] = [];
  const textLayers: (Uint8Array | null)[] = [];
  const layouts: (OcrLine[] | null)[] = [];
  const skip: boolean[] = [];
  const result = (problem?: string): OcrResult => ({ pages, pageCount, problem, textLayers, skippedPages: skip.slice(0, pages.length).filter(Boolean).length, layouts });
  let fatalError: Error | null = null;
  let pending: { id: string; resolve: (data: unknown) => void; reject: (error: Error) => void; watchdog: WorkerWatchdog } | null = null;
  const fail = (error: Error) => {
    if (pending) { pending.watchdog.clear(); pending.reject(error); pending = null; }
  };
  const terminate = () => { worker.terminate(); renderer?.dispose(); fail(new DOMException("Cancelled", "AbortError")); };
  signal.addEventListener("abort", terminate, { once: true });
  options.finish?.addEventListener("abort", terminate, { once: true });
  worker.onerror = () => { fatalError = new Error("The OCR engine could not load. Check your connection and try again."); fail(fatalError); };
  worker.onmessageerror = () => { fatalError = new Error("The OCR engine returned unreadable data. Try again."); fail(fatalError); };
  worker.onmessage = ({ data: message }) => {
    if (signal.aborted || options.finish?.aborted || message.jobId !== pending?.id) return;
    if (message.status === "progress") {
      pending?.watchdog.bump();
      const reading = message.data.status === "recognizing text";
      onProgress({
        label: reading ? [`Reading page ${pageIndex + 1} of ${pageCount}`, left].filter(Boolean).join(", ") : "Loading the engine and selected language",
        finished: pageCount > 1 && pages.some((_, index) => !skip[index]) ? pages.length : undefined,
        percent: reading ? Math.round(((pageIndex + Math.max(0, Math.min(1, Number(message.data.progress) || 0))) / pageCount) * 100) : 0,
      });
    } else if (message.status === "reject") {
      fail(new Error("Text recognition failed. Check your connection, try a clearer image, or choose a smaller document."));
    } else if (message.status === "resolve" && pending) {
      pending.watchdog.clear();
      pending.resolve(message.data);
      pending = null;
    }
  };
  function job(action: string, payload: unknown): Promise<unknown> {
    stopped();
    if (fatalError) throw fatalError;
    const id = String(++serial);
    return new Promise((resolve, reject) => {
      const watchdog = createWatchdog(WORKER_TIMEOUTS.ocrMs, () => {
        worker.terminate();
        fail(new Error("Recognition took too long without progress. Try a smaller document or reload the page."));
      });
      pending = { id, resolve, reject, watchdog };
      worker.postMessage({ workerId: "ocr", jobId: id, action, payload });
    });
  }
  try {
    if (isPdf) {
      renderer = await createThumbnailer(file, OCR_LIMITS.pdfSide);
      stopped();
      pageCount = renderer.pageCount;
    }
    if (renderer && options.skipExistingText) {
      for (let index = 0; index < pageCount; index++) {
        stopped();
        onProgress({ label: `Checking existing text on page ${index + 1} of ${pageCount}`, percent: 0 });
        skip.push(await renderer.hasText(index));
      }
      if (skip.every(Boolean)) return { pages: Array(pageCount).fill(""), pageCount, textLayers: Array(pageCount).fill(null), skippedPages: pageCount, layouts: Array(pageCount).fill(null) };
    }
    // Only the pages that have to be read count.
    checkOcrFile(file.size, pageCount - skip.filter(Boolean).length);
    const assets = `${window.location.origin}/ocr`;
    await job("load", { options: { lstmOnly: true, corePath: `${assets}/core`, logging: false } });
    await job("loadLanguage", { langs: language, options: { langPath: `${assets}/lang`, gzip: true, lstmOnly: true, cacheMethod: "write" } });
    await job("initialize", { langs: language, oem: 1, config: {} });
    stopped();
    const toRead = () => Array.from({ length: pageCount - pageIndex - 1 }, (_, i) => skip[pageIndex + 1 + i]).filter((skipped) => !skipped).length;
    const pageMs: number[] = [];
    for (pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      stopped();
      if (skip[pageIndex]) { pages.push(""); textLayers.push(null); layouts.push(null); continue; }
      const started = performance.now();
      const image = renderer ? await renderer.render(pageIndex) : file;
      stopped();
      const pixels = new Uint8Array(await image.arrayBuffer());
      const read = await job("recognize", { image: pixels, options: { pdfTextOnly: true }, output: { text: true, pdf: !!options.pdfTextOnly, blocks: !!options.layout } }) as { text: string; pdf?: Uint8Array; blocks?: RawBlock[] | null };
      stopped();
      if (options.pdfTextOnly && !read.pdf) throw new Error("The searchable text layer could not be created. Try again.");
      pages.push(read.text);
      layouts.push(options.layout ? layoutLines(read.blocks) : null);
      textLayers.push(read.pdf ? new Uint8Array(read.pdf) : null);
      pageMs.push(performance.now() - started);
      left = timeLeft(pageMs, toRead());
    }
    onProgress({ label: "Finished reading", percent: 100 });
    return result();
  } catch (err) {
    // Pages that only had text before are no result of this run.
    if (signal.aborted || !pages.some((_, index) => !skip[index])) {
      stopped();
      throw err;
    }
    return result(options.finish?.aborted ? undefined : err instanceof Error ? err.message : "Text recognition failed.");
  } finally {
    signal.removeEventListener("abort", terminate);
    options.finish?.removeEventListener("abort", terminate);
    fail(new DOMException("Cancelled", "AbortError"));
    renderer?.dispose();
    worker.terminate();
  }
}
