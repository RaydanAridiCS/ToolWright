/**
 * Draws and reads PDF pages with PDF.js: for Compress PDF's "Smallest file" mode (rebuild a PDF from page pictures),
 * for the page previews in the PDF Page Organizer, and for PDF to Images and PDF to Text.
 *
 * This is the only file that may mention `pdfjs-dist` (a test enforces it), and PDF.js is imported only when a
 * file is actually drawn, so nothing from it reaches the shared bundles or the page chunks. The renderer, its worker,
 * fonts and character maps are all served from this site (see scripts/copy-pdfjs-assets.mjs); nothing is fetched elsewhere.
 */
import { COMPRESS_LIMITS, CompressCancelled, createImagePdfBuilder, planRaster, type CompressProgress, type CompressSettings } from "@toolwright/core/pdf-compress";
import { PdfError } from "@toolwright/core/pdf";
import { PdfCancelled, PAGE_IMAGE_LIMITS, formatInfo, normalizeQuality, overBudget, planPageImage, type PageImageFormat } from "@toolwright/core/pdf-to-images";
import { TEXT_LIMITS, assemblePage, toPieces, type TextOptions } from "@toolwright/core/pdf-to-text";
import { groupTextLines, guessFont, sampleTextColors, type PageTextLine, type Rgb, type TextRunLike } from "@toolwright/core/pdf-edit";
import { QUALITIES, REDACT_LIMITS, boxPixelRects, matchBoxes, multiplyMatrix, type RasterPage, type RedactBox, type RedactQuality, type SearchSpec, type ShareOfPiece } from "@toolwright/core/redact-pdf";
import { checkWordFile, groupWordPieces, WORD_LIMITS, type WordImage, type WordPage, type WordPiece } from "@toolwright/core/word-layout";
import { readInto } from "./read-into";

export interface RasterResult {
  data: Uint8Array;
  pages: number;
  /** Pages drawn at a lower resolution than asked, to stay under the canvas size limit. */
  cappedPages: number;
}

export interface RasterOptions {
  onProgress?: (progress: CompressProgress) => void;
  signal?: AbortSignal;
}

const ASSETS = "/pdfjs/";

type Pdfjs = typeof import("pdfjs-dist");
type PdfDocument = Awaited<ReturnType<Pdfjs["getDocument"]>["promise"]>;

interface OpenPdf {
  pdfjs: Pdfjs;
  pdf: PdfDocument;
  /** Frees the document and stops PDF.js's worker. Safe to call more than once. */
  close(): Promise<void>;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The page could not be encoded."))), type, quality));
}

/** What PDF.js asks for at a time when it reads only parts of a file. With 64 or 512 KB it needed more memory. */
const PART_BYTES = 256 * 1024;

/** Lets PDF.js read the parts of a file that it needs, straight from the disk, in place of a copy of the whole file. */
async function partsOf(file: File, pdfjs: Pdfjs) {
  const read = async (begin: number, end: number) => new Uint8Array(await file.slice(begin, end).arrayBuffer());
  class FileParts extends pdfjs.PDFDataRangeTransport {
    override requestDataRange(begin: number, end: number) {
      // If the file is gone, the page keeps its placeholder.
      read(begin, end).then((chunk) => this.onDataRange(begin, chunk), () => this.abort());
    }
  }
  return { range: new FileParts(file.size, await read(0, PART_BYTES)), rangeChunkSize: PART_BYTES, disableAutoFetch: true, disableStream: true };
}

export interface PreviewOptions {
  /**
   * How many pages the file has, for tools that take big files. PDF.js looks at every page once when it opens a file, so
   * reading in parts saves memory only where pages are much bigger than a part.
   */
  pages?: number;
  /** Stops the opening, which can take seconds. */
  signal?: AbortSignal;
}

/** Loads PDF.js (once per page load, cached by the module system) and opens a file in a fresh worker. */
async function openPdf(file: File, { pages, signal }: PreviewOptions = {}): Promise<OpenPdf> {
  if (typeof Worker === "undefined") throw new PdfError("This browser cannot draw pages.");
  // Loaded here and nowhere else: this is what keeps ~1.7 MB of PDF.js out of everything that does not need it.
  // The minified build has no type declarations of its own; it exports the same API as the main entry.
  // @ts-expect-error TS7016: no declaration file for the .min.mjs build
  const pdfjs: Pdfjs = await import("pdfjs-dist/build/pdf.min.mjs");
  const stopIfClosed = () => {
    if (signal?.aborted) throw new PdfError("The previews were closed.");
  };
  stopIfClosed();

  // The worker is a plain file served from this site, not bundled: the bundler rewrites worker entries into a
  // classic-script wrapper, and PDF.js's worker never completes its handshake inside that wrapper.
  const worker = new Worker(`${ASSETS}pdf.worker.min.mjs`, { type: "module" });
  let loading: ReturnType<Pdfjs["getDocument"]> | null = null;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await loading?.destroy().catch(() => undefined);
    worker.terminate();
  };
  signal?.addEventListener("abort", () => void close(), { once: true });

  try {
    const origin = window.location.origin;
    const inParts = pages !== undefined && file.size > pages * PART_BYTES * 2;
    const content = inParts ? await partsOf(file, pdfjs) : { data: await readInto(file, new Uint8Array(file.size), { signal }) };
    stopIfClosed();
    loading = pdfjs.getDocument({
      ...content,
      // The declared type of `port` is too narrow; PDF.js accepts any Worker here.
      worker: new pdfjs.PDFWorker({ port: worker as never }),
      // The production Content Security Policy has no 'wasm-unsafe-eval', so the JavaScript decoders are used.
      useWasm: false,
      wasmUrl: `${origin}${ASSETS}wasm/`,
      cMapUrl: `${origin}${ASSETS}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${origin}${ASSETS}standard_fonts/`,
      enableXfa: false,
    });
    const pdf = await loading.promise.catch((err: unknown) => {
      const name = err instanceof Error ? err.name : "";
      if (name === "PasswordException") throw new PdfError("This PDF is password-protected. Remove the password first.");
      throw new PdfError("This PDF could not be read. It may be corrupted or not a PDF.");
    });
    return { pdfjs, pdf, close };
  } catch (err) {
    await close();
    throw err;
  }
}

interface WordBitmap { width: number; height: number; kind?: number; data?: Uint8Array | Uint8ClampedArray; bitmap?: ImageBitmap }

/** The operator list can arrive before decoded image objects. Wait for the object's readiness callback. */
function readWordBitmap(page: PdfPage, id: string, signal: AbortSignal): Promise<WordBitmap | null> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new PdfCancelled()); return; }
    const objects = id.startsWith("g_") ? page.commonObjs : page.objs;
    let settled = false;
    const finish = (image: WordBitmap | null, error?: Error) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal.removeEventListener("abort", abort);
      if (error) reject(error); else resolve(image);
    };
    const abort = () => finish(null, new PdfCancelled());
    const timer = setTimeout(() => finish(null), 20_000);
    signal.addEventListener("abort", abort, { once: true });
    try {
      const available = objects.get(id, (image: WordBitmap | null) => finish(image));
      if (available) finish(available as WordBitmap);
    } catch { finish(null); }
  });
}

async function wordImagePng(image: WordBitmap, matrix: number[], viewport: number[], pageWidth: number, pageHeight: number): Promise<WordImage | null> {
  if (!(image.width > 0 && image.height > 0) || image.width * image.height > WORD_LIMITS.maxImagePixels) return null;
  const m = multiplyMatrix(viewport, matrix) as [number, number, number, number, number, number];
  const xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]];
  const ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]];
  const left = Math.max(0, Math.min(...xs)), top = Math.max(0, Math.min(...ys)), width = Math.min(pageWidth, Math.max(...xs)) - left, height = Math.min(pageHeight, Math.max(...ys)) - top;
  if (width < 2 || height < 2 || width * height > pageWidth * pageHeight * 0.7 || left + width < 0 || top + height < 0 || left > pageWidth || top > pageHeight) return null;
  const raw = document.createElement("canvas"), canvas = document.createElement("canvas");
  try {
    let drawable: CanvasImageSource;
    if (image.bitmap) drawable = image.bitmap;
    else {
      if (!image.data) return null;
      raw.width = image.width; raw.height = image.height;
      const rawContext = raw.getContext("2d");
      if (!rawContext) return null;
      const pixels = rawContext.createImageData(image.width, image.height);
      if (image.kind === 3) pixels.data.set(image.data);
      for (let index = 0; image.kind !== 3 && index < image.width * image.height; index++) {
        const out = index * 4;
        if (image.kind === 2) { pixels.data[out] = image.data[index * 3]!; pixels.data[out + 1] = image.data[index * 3 + 1]!; pixels.data[out + 2] = image.data[index * 3 + 2]!; pixels.data[out + 3] = 255; }
        else if (image.kind === 1) {
          const byte = image.data[Math.floor(index / image.width) * Math.ceil(image.width / 8) + Math.floor(index % image.width / 8)]!;
          const value = (byte >> (7 - index % image.width % 8)) & 1 ? 255 : 0;
          pixels.data[out] = pixels.data[out + 1] = pixels.data[out + 2] = value; pixels.data[out + 3] = 255;
        } else return null;
      }
      rawContext.putImageData(pixels, 0, 0); drawable = raw;
    }
    const scale = Math.min(2, 1800 / Math.max(width, height));
    canvas.width = Math.max(1, Math.ceil(width * scale)); canvas.height = Math.max(1, Math.ceil(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.setTransform(scale * m[0] / image.width, scale * m[1] / image.width, -scale * m[2] / image.height, -scale * m[3] / image.height, scale * (m[4] + m[2] - left), scale * (m[5] + m[3] - top));
    context.drawImage(drawable, 0, 0, image.width, image.height);
    const blob = await toBlob(canvas, "image/png", 1);
    return { data: new Uint8Array(await blob.arrayBuffer()), left, top, width, height };
  } finally { raw.width = raw.height = canvas.width = canvas.height = 0; }
}

/** Read text geometry and supported raster images for an editable Word export. */
export async function readWordPages(file: File, options: { includeImages: boolean; signal: AbortSignal; onProgress?: (done: number, total: number) => void }): Promise<{ pages: WordPage[]; skippedImages: number }> {
  checkWordFile(file.size);
  let open: OpenPdf | null = null;
  const check = () => { if (options.signal.aborted) throw new PdfCancelled(); };
  const abort = () => { void open?.close(); };
  options.signal.addEventListener("abort", abort, { once: true });
  try {
    check(); open = await openPdf(file); check();
    checkWordFile(file.size, open.pdf.numPages);
    const pages: WordPage[] = [];
    let imageCount = 0, imageBytes = 0, skippedImages = 0, characters = 0, pieceCount = 0;
    for (let index = 0; index < open.pdf.numPages; index++) {
      check(); options.onProgress?.(index, open.pdf.numPages);
      const page = await open.pdf.getPage(index + 1);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const operators = await page.getOperatorList(); check();
      const pieces: WordPiece[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        if (!item.str.trim()) {
          // PDF.js often reports the space between two styled runs as its own item; keep it, or the words run together.
          const last = pieces.at(-1);
          if (item.str && last && !/\s$/.test(last.text)) last.text += " ";
          continue;
        }
        characters += item.str.length;
        pieceCount++;
        if (characters > WORD_LIMITS.maxCharacters || pieceCount > WORD_LIMITS.maxPieces) throw new PdfError("This PDF contains too much text. Split it into smaller documents first.");
        const style = content.styles[item.fontName];
        let font: { name?: string; bold?: boolean; black?: boolean; italic?: boolean } | undefined;
        try { font = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : undefined; } catch { font = undefined; }
        const face = guessFont(font?.name, style?.fontFamily);
        const transform = open.pdfjs.Util.transform(viewport.transform, item.transform);
        const width = Math.abs(item.width) * Math.hypot(viewport.transform[0]!, viewport.transform[1]!);
        pieces.push({ text: item.str, left: transform[4]! - (transform[0]! < 0 ? width : 0), baseline: transform[5]!, width, size: Math.hypot(transform[2]!, transform[3]!) || item.height || 11,
          bold: font?.bold || font?.black || face.bold, italic: font?.italic || face.italic, family: face.family });
      }
      const images: WordImage[] = [];
      if (options.includeImages) {
        let matrix = [1, 0, 0, 1, 0, 0];
        const stack: number[][] = [];
        for (let op = 0; op < operators.fnArray.length; op++) {
          check();
          const fn = operators.fnArray[op], args = operators.argsArray[op] as unknown[];
          if (fn === open.pdfjs.OPS.save) stack.push([...matrix]);
          else if (fn === open.pdfjs.OPS.restore) matrix = stack.pop() ?? [1, 0, 0, 1, 0, 0];
          else if (fn === open.pdfjs.OPS.transform) matrix = multiplyMatrix(matrix, args as number[]);
          else if (fn === open.pdfjs.OPS.paintFormXObjectBegin) { stack.push([...matrix]); if (Array.isArray(args[0])) matrix = multiplyMatrix(matrix, args[0] as number[]); }
          else if (fn === open.pdfjs.OPS.paintFormXObjectEnd) matrix = stack.pop() ?? [1, 0, 0, 1, 0, 0];
          else if (fn === open.pdfjs.OPS.paintImageXObject || fn === open.pdfjs.OPS.paintInlineImageXObject) {
            if (imageCount >= WORD_LIMITS.maxImages || imageBytes > WORD_LIMITS.maxImageBytes) { skippedImages++; continue; }
            try {
              let image: WordBitmap;
              if (fn === open.pdfjs.OPS.paintInlineImageXObject) image = args[0] as WordBitmap;
              else {
                const id = String(args[0]);
                const available = await readWordBitmap(page, id, options.signal);
                if (!available) { skippedImages++; continue; }
                image = available;
              }
              const png = await wordImagePng(image, matrix, viewport.transform, viewport.width, viewport.height); check();
              if (png) { images.push(png); imageCount++; imageBytes += png.data.length; } else skippedImages++;
            } catch { check(); skippedImages++; }
          } else if ([open.pdfjs.OPS.paintImageXObjectRepeat, open.pdfjs.OPS.paintImageMaskXObject, open.pdfjs.OPS.paintInlineImageXObjectGroup].includes(fn!)) skippedImages++;
        }
      }
      pages.push({ width: viewport.width, height: viewport.height, rows: groupWordPieces(pieces), images });
      page.cleanup();
    }
    options.onProgress?.(pages.length, pages.length);
    return { pages, skippedImages };
  } catch (err) { check(); throw err; }
  finally { options.signal.removeEventListener("abort", abort); await open?.close(); }
}

export async function rasterizePdf(file: File, settings: CompressSettings, options: RasterOptions = {}): Promise<RasterResult> {
  const { onProgress, signal } = options;
  const cancelled = () => signal?.aborted === true;
  if (cancelled()) throw new CompressCancelled();

  const canvas = document.createElement("canvas");
  let rendering: { cancel(): void } | null = null;
  const onAbort = () => rendering?.cancel();
  signal?.addEventListener("abort", onAbort);
  let open: OpenPdf | null = null;

  try {
    open = await openPdf(file);
    const { pdfjs, pdf } = open;
    if (cancelled()) throw new CompressCancelled();

    if (pdf.numPages > COMPRESS_LIMITS.maxSmallestPages) {
      throw new PdfError(`This PDF has ${pdf.numPages} pages. Smallest file is limited to ${COMPRESS_LIMITS.maxSmallestPages}. Split the file first, or use Keep text.`);
    }

    const metadata = await pdf.getMetadata().catch(() => null);
    const info = (metadata?.info ?? {}) as { Title?: unknown; Author?: unknown };
    const builder = await createImagePdfBuilder();
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new PdfError("This browser cannot draw pages.");
    let cappedPages = 0;

    for (let number = 1; number <= pdf.numPages; number++) {
      if (cancelled()) throw new CompressCancelled();
      onProgress?.({ done: number - 1, total: pdf.numPages });
      try {
        const page = await pdf.getPage(number);
        const plan = planRaster(page.view as [number, number, number, number], page.rotate, settings.maxDpi);
        if (plan.capped) cappedPages++;
        const viewport = page.getViewport({ scale: plan.scale });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        // JPEG has no transparency: paint paper first, or empty areas would turn black.
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        const task = page.render({ canvas, canvasContext: context, viewport, annotationMode: pdfjs.AnnotationMode.ENABLE });
        rendering = task;
        await task.promise;
        rendering = null;
        const blob = await toBlob(canvas, "image/jpeg", settings.quality / 100);
        await builder.addPage(new Uint8Array(await blob.arrayBuffer()), plan.widthPt, plan.heightPt);
        page.cleanup();
      } catch (err) {
        if (cancelled()) throw new CompressCancelled();
        if (err instanceof PdfError) throw err;
        throw new PdfError(`Page ${number} could not be drawn. Your original file is untouched.`);
      }
    }
    onProgress?.({ done: pdf.numPages, total: pdf.numPages });
    const data = await builder.finish({ title: typeof info.Title === "string" ? info.Title : undefined, author: typeof info.Author === "string" ? info.Author : undefined });
    return { data, pages: pdf.numPages, cappedPages };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    canvas.width = canvas.height = 0;
    await open?.close();
  }
}

export interface PageThumbnailer {
  pageCount: number;
  /** Whether a page already has non-whitespace text, including a previous OCR layer. */
  hasText(pageIndex: number): Promise<boolean>;
  /** Draws one page (zero-based) as a JPEG with its longer side `maxSide` pixels (default: the size given to `createThumbnailer`), turned the way the PDF itself says. Draws happen one at a time. */
  render(pageIndex: number, maxSide?: number): Promise<Blob>;
  /** The lines of selectable text on one page, in points on the page as shown, with the page colour behind each and the colour of its letters. */
  readTextLines(pageIndex: number): Promise<SampledTextLine[]>;
  dispose(): void;
}

export interface SampledTextLine extends PageTextLine {
  background: Rgb;
  ink: Rgb;
}

/** Opens a PDF for previews. `maxSide` is the longer side of each thumbnail in pixels. */
export async function createThumbnailer(file: File, maxSide = 160, options: PreviewOptions = {}): Promise<PageThumbnailer> {
  const open = await openPdf(file, options);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    await open.close();
    throw new PdfError("This browser cannot draw pages.");
  }
  let queue: Promise<unknown> = Promise.resolve();
  let disposed = false;

  return {
    pageCount: open.pdf.numPages,
    async hasText(pageIndex) {
      if (disposed) throw new Error("The previews were closed.");
      const page = await open.pdf.getPage(pageIndex + 1);
      const content = await page.getTextContent();
      return content.items.some((item) => "str" in item && item.str.trim().length > 0);
    },
    render(pageIndex, size = maxSide) {
      const job = queue.then(async () => {
        if (disposed) throw new Error("The previews were closed.");
        const page = await open.pdf.getPage(pageIndex + 1);
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: size / Math.max(natural.width, natural.height) });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport, annotationMode: open.pdfjs.AnnotationMode.ENABLE }).promise;
        const blob = await toBlob(canvas, "image/jpeg", size > 400 ? 0.9 : 0.8);
        page.cleanup();
        return blob;
      });
      queue = job.catch(() => undefined);
      return job;
    },
    readTextLines(pageIndex) {
      const job = queue.then(async () => {
        if (disposed) throw new Error("The previews were closed.");
        const page = await open.pdf.getPage(pageIndex + 1);
        const natural = page.getViewport({ scale: 1 });
        // Drawing the page loads its fonts (so their bold and italic flags can be read) and gives the pixels for the colours.
        const scale = Math.min(3, 2400 / Math.max(natural.width, natural.height, 1));
        const viewport = page.getViewport({ scale });
        const sampler = document.createElement("canvas");
        sampler.width = Math.max(1, Math.ceil(viewport.width));
        sampler.height = Math.max(1, Math.ceil(viewport.height));
        const ctx = sampler.getContext("2d", { alpha: false, willReadFrequently: true });
        if (!ctx) throw new PdfError("This browser cannot draw pages.");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, sampler.width, sampler.height);
        await page.render({ canvas: sampler, canvasContext: ctx, viewport, annotationMode: open.pdfjs.AnnotationMode.DISABLE }).promise;
        const content = await page.getTextContent();
        const runs: TextRunLike[] = (content.items as unknown[]).flatMap((item) => {
          const it = item as { str?: unknown; transform?: unknown; width?: unknown; fontName?: unknown };
          if (typeof it.str !== "string" || !Array.isArray(it.transform) || typeof it.width !== "number") return [];
          const fontName = typeof it.fontName === "string" ? it.fontName : "";
          const style = (content.styles as Record<string, { ascent?: number; descent?: number; fontFamily?: string } | undefined>)[fontName];
          let face: { bold?: unknown; italic?: unknown; black?: unknown } | undefined;
          try {
            face = fontName && page.commonObjs.has(fontName) ? (page.commonObjs.get(fontName) as typeof face) : undefined;
          } catch {
            face = undefined;
          }
          return [{ str: it.str, transform: it.transform as number[], width: it.width, ascent: style?.ascent, descent: style?.descent, fontFamily: style?.fontFamily, bold: face?.bold === true || face?.black === true, italic: face?.italic === true }];
        });
        const lines = groupTextLines(runs, natural.transform);
        const pixels = ctx.getImageData(0, 0, sampler.width, sampler.height).data;
        const sampled = lines.map((line) => ({ ...line, ...sampleTextColors(pixels, sampler.width, sampler.height, { left: line.left * scale, top: line.top * scale, width: line.width * scale, height: line.height * scale }) }));
        sampler.width = sampler.height = 0;
        page.cleanup();
        return sampled;
      });
      queue = job.catch(() => undefined);
      return job;
    },
    dispose() {
      disposed = true;
      canvas.width = canvas.height = 0;
      void open.close();
    },
  };
}

/* ----------------------------------------------------------------------------------------------- */
/* PDF to Images                                                                                    */
/* ----------------------------------------------------------------------------------------------- */

export interface PageImage {
  /** Zero-based page number. */
  pageIndex: number;
  blob: Blob;
  width: number;
  height: number;
  /** Drawn at a lower resolution than asked, to stay under the canvas size limit. */
  capped: boolean;
}

export interface PageImagesOptions {
  /** Zero-based pages to draw, in order. */
  pageIndexes: number[];
  dpi: number;
  format: PageImageFormat;
  /** 40 to 100, for JPG and WebP. */
  quality: number;
  signal?: AbortSignal;
  onProgress?: (progress: CompressProgress) => void;
  /** Called with each finished picture, so the page can show progress as it happens. */
  onPage?: (image: PageImage) => void;
}

export interface PageImagesResult {
  images: PageImage[];
  pageCount: number;
  /** The run stopped early because the pictures together grew too large to keep in memory. */
  stoppedEarly: boolean;
}

/** Draws the chosen pages one at a time as PNG, JPG or WebP pictures. Nothing leaves the tab. */
export async function renderPagesToImages(file: File, options: PageImagesOptions): Promise<PageImagesResult> {
  const { pageIndexes, dpi, signal, onProgress, onPage } = options;
  const cancelled = () => signal?.aborted === true;
  if (cancelled()) throw new PdfCancelled();
  const info = formatInfo(options.format);
  const quality = normalizeQuality(options.quality);

  const canvas = document.createElement("canvas");
  let rendering: { cancel(): void } | null = null;
  const onAbort = () => rendering?.cancel();
  signal?.addEventListener("abort", onAbort);
  let open: OpenPdf | null = null;

  try {
    open = await openPdf(file);
    const { pdfjs, pdf } = open;
    if (cancelled()) throw new PdfCancelled();
    if (pageIndexes.some((i) => !Number.isInteger(i) || i < 0 || i >= pdf.numPages)) throw new PdfError("A selected page does not exist in this PDF.");
    if (pageIndexes.length > PAGE_IMAGE_LIMITS.maxPages) throw new PdfError(`At most ${PAGE_IMAGE_LIMITS.maxPages} pages can be drawn in one run.`);

    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new PdfError("This browser cannot draw pages.");
    const images: PageImage[] = [];
    let totalBytes = 0;
    let stoppedEarly = false;

    for (const [position, pageIndex] of pageIndexes.entries()) {
      if (cancelled()) throw new PdfCancelled();
      if (overBudget(totalBytes)) {
        stoppedEarly = true;
        break;
      }
      onProgress?.({ done: position, total: pageIndexes.length });
      try {
        const page = await pdf.getPage(pageIndex + 1);
        const plan = planPageImage(page.view as [number, number, number, number], page.rotate, dpi);
        const viewport = page.getViewport({ scale: plan.scale });
        // A tiny rounding error (792 × 150 ÷ 72 is 1650.0000000000002) must not add a stray row of pixels.
        canvas.width = Math.max(1, Math.ceil(viewport.width - 1e-4));
        canvas.height = Math.max(1, Math.ceil(viewport.height - 1e-4));
        // PDF pages have no paper of their own: paint it, or JPG would turn black where nothing is drawn.
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        const task = page.render({ canvas, canvasContext: context, viewport, annotationMode: pdfjs.AnnotationMode.ENABLE });
        rendering = task;
        await task.promise;
        rendering = null;
        const blob = await toBlob(canvas, info.mime, quality);
        page.cleanup();
        const image: PageImage = { pageIndex, blob, width: canvas.width, height: canvas.height, capped: plan.capped };
        totalBytes += blob.size;
        images.push(image);
        onPage?.(image);
      } catch (err) {
        if (cancelled()) throw new PdfCancelled();
        if (err instanceof PdfError) throw err;
        throw new PdfError(`Page ${pageIndex + 1} could not be drawn. Your original file is untouched.`);
      }
    }
    onProgress?.({ done: images.length, total: pageIndexes.length });
    return { images, pageCount: pdf.numPages, stoppedEarly };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    canvas.width = canvas.height = 0;
    await open?.close();
  }
}

/* ----------------------------------------------------------------------------------------------- */
/* PDF to Text                                                                                      */
/* ----------------------------------------------------------------------------------------------- */

export interface PdfTextOptions extends TextOptions {
  /** At most this many pages (default: what PDF to Text takes). */
  maxPages?: number;
  signal?: AbortSignal;
  onProgress?: (progress: CompressProgress) => void;
}

export interface PdfTextResult {
  /** One string per page, in page order. */
  pages: string[];
  pageCount: number;
  /** Reading stopped because the text passed the size limit. */
  truncated: boolean;
}

/** Reads the text layer of every page. Pictures of text (scans) give empty pages; there is no OCR. */
export async function extractPdfText(file: File, options: PdfTextOptions): Promise<PdfTextResult> {
  const { signal, onProgress } = options;
  const cancelled = () => signal?.aborted === true;
  if (cancelled()) throw new PdfCancelled();
  let open: OpenPdf | null = null;
  try {
    open = await openPdf(file);
    const { pdf } = open;
    const { maxPages = TEXT_LIMITS.maxPages } = options;
    if (pdf.numPages > maxPages) throw new PdfError(`This PDF has ${pdf.numPages} pages. At most ${maxPages} can be read at once; split it first.`);
    const pages: string[] = [];
    let characters = 0;
    let truncated = false;
    for (let number = 1; number <= pdf.numPages; number++) {
      if (cancelled()) throw new PdfCancelled();
      onProgress?.({ done: number - 1, total: pdf.numPages });
      if (characters > TEXT_LIMITS.maxCharacters) {
        truncated = true;
        break;
      }
      try {
        const page = await pdf.getPage(number);
        const content = await page.getTextContent();
        const text = assemblePage(toPieces(content.items as unknown[]), { joinHyphens: options.joinHyphens });
        characters += text.length;
        pages.push(text);
        page.cleanup();
      } catch {
        if (cancelled()) throw new PdfCancelled();
        throw new PdfError(`The text on page ${number} could not be read. Your original file is untouched.`);
      }
    }
    onProgress?.({ done: pages.length, total: pdf.numPages });
    return { pages, pageCount: pdf.numPages, truncated };
  } finally {
    await open?.close();
  }
}

/* ----------------------------------------------------------------------------------------------- */
/* Redact PDF                                                                                       */
/* ----------------------------------------------------------------------------------------------- */

export interface FoundText extends RedactBox {
  /** The text that was found inside the box. */
  text: string;
}

export interface FindTextResult {
  found: FoundText[];
  pageCount: number;
  /** Pages with no text layer at all (scans and pictures), which a search cannot see into. */
  pagesWithoutText: number[];
}

/** Searches the text layer of every page and returns a box around each match, in points on the page as shown. */
export async function findTextBoxes(file: File, spec: SearchSpec, options: { signal?: AbortSignal; onProgress?: (progress: CompressProgress) => void } = {}): Promise<FindTextResult> {
  const { signal, onProgress } = options;
  if (signal?.aborted) throw new PdfCancelled();
  let open: OpenPdf | null = null;
  try {
    open = await openPdf(file);
    const { pdf, pdfjs } = open;
    if (pdf.numPages > TEXT_LIMITS.maxPagesToCompare) throw new PdfError(`This PDF has ${pdf.numPages} pages. At most ${TEXT_LIMITS.maxPagesToCompare} can be searched at once.`);
    const canvas = document.createElement("canvas");
    const found: FoundText[] = [];
    const pagesWithoutText: number[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      if (signal?.aborted) throw new PdfCancelled();
      onProgress?.({ done: number - 1, total: pdf.numPages });
      try {
        const page = await pdf.getPage(number);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const items = (content.items as unknown[]).flatMap((item) => {
          const it = item as { str?: unknown; transform?: unknown; width?: unknown; dir?: unknown; fontName?: unknown };
          return typeof it.str === "string" && Array.isArray(it.transform) && typeof it.width === "number"
            ? [{ str: it.str, transform: it.transform as number[], width: it.width, dir: typeof it.dir === "string" ? it.dir : undefined, font: typeof it.fontName === "string" ? it.fontName : undefined }]
            : [];
        });
        if (!items.some((i) => i.str.trim() !== "")) pagesWithoutText.push(number - 1);
        else {
          const measure = await letterMeasurer(page, pdfjs, canvas);
          for (const box of matchBoxes(items, viewport.transform, 1, spec, 1.5, measure)) found.push({ page: number - 1, left: box.left, top: box.top, width: box.width, height: box.height, text: box.text });
        }
        page.cleanup();
      } catch {
        if (signal?.aborted) throw new PdfCancelled();
        throw new PdfError(`The text on page ${number} could not be read.`);
      }
    }
    onProgress?.({ done: pdf.numPages, total: pdf.numPages });
    canvas.width = canvas.height = 0;
    return { found, pageCount: pdf.numPages, pagesWithoutText };
  } finally {
    await open?.close();
  }
}

type PdfPage = Awaited<ReturnType<PdfDocument["getPage"]>>;

/**
 * Where inside a piece of text each letter sits. Splitting a piece in proportion to its letter count is wrong for ordinary
 * fonts (an "i" is narrower than an "m"), and a box that stops short leaves the end of a word readable. So the page is drawn
 * once, tiny, which makes PDF.js load its fonts; then the real letters of the real font are measured on a canvas, and
 * the result is scaled to the width PDF.js reports for the whole piece (which already counts letter and word spacing).
 * When a piece's font cannot be found, or the text runs right to left, the whole piece is covered.
 */
async function letterMeasurer(page: PdfPage, pdfjs: Pdfjs, canvas: HTMLCanvasElement): Promise<ShareOfPiece> {
  const natural = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 16 / Math.max(natural.width, natural.height, 1) });
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return () => null;
  try {
    await page.render({ canvas, canvasContext: context, viewport, annotationMode: pdfjs.AnnotationMode.DISABLE }).promise;
  } catch {
    return () => null;
  }
  const loaded = new Set<string>();
  for (const face of document.fonts) if (face.status === "loaded") loaded.add(face.family.replace(/^["']|["']$/g, ""));
  const families = new Map<string, string | null>();
  const familyOf = (fontName: string | undefined): string | null => {
    if (!fontName) return null;
    if (!families.has(fontName)) {
      let family: string | null = null;
      try {
        const loadedName = (page.commonObjs.get(fontName) as { loadedName?: unknown } | undefined)?.loadedName;
        if (typeof loadedName === "string" && loaded.has(loadedName)) family = loadedName;
      } catch {
        family = null;
      }
      families.set(fontName, family);
    }
    return families.get(fontName) ?? null;
  };
  const measuring = document.createElement("canvas").getContext("2d");
  if (!measuring) return () => null;

  return (item, from, to) => {
    const family = familyOf(item.font);
    if (!family || item.str.length === 0) return null;
    measuring.font = `100px "${family}"`;
    // One letter at a time: PDF.js places letters by their advance widths, with no kerning or ligatures.
    const edges = new Array<number>(item.str.length + 1).fill(0);
    let at = 0;
    for (const ch of item.str) {
      const w = measuring.measureText(ch).width;
      const base = edges[at] as number;
      for (let k = 0; k < ch.length; k++) edges[at + k + 1] = base + (w * (k + 1)) / ch.length;
      at += ch.length;
    }
    const total = edges[item.str.length] as number;
    if (!(total > 0)) return null;
    return [(edges[from] as number) / total, (edges[to] as number) / total];
  };
}

export interface RedactRenderOptions {
  /** Zero-based pages to draw as pictures. */
  pageIndexes: number[];
  boxes: readonly RedactBox[];
  quality: RedactQuality;
  signal?: AbortSignal;
  onProgress?: (progress: CompressProgress) => void;
}

export interface RedactRenderResult {
  pages: Map<number, RasterPage>;
  /** Pages drawn at a lower resolution than asked, to stay under the canvas size limit. */
  cappedPages: number;
}

/** Draws each page, paints its boxes solid black into the pixels, and encodes the result. Nothing else of the page survives. */
export async function renderRedactedPages(file: File, options: RedactRenderOptions): Promise<RedactRenderResult> {
  const { pageIndexes, boxes, quality, signal, onProgress } = options;
  const cancelled = () => signal?.aborted === true;
  if (cancelled()) throw new PdfCancelled();
  const info = QUALITIES[quality];
  if (pageIndexes.length > REDACT_LIMITS.maxRasterPages) throw new PdfError(`${pageIndexes.length} pages would be drawn as pictures. At most ${REDACT_LIMITS.maxRasterPages} can be done at once; mark fewer pages or split the file first.`);

  const canvas = document.createElement("canvas");
  let rendering: { cancel(): void } | null = null;
  const onAbort = () => rendering?.cancel();
  signal?.addEventListener("abort", onAbort);
  let open: OpenPdf | null = null;
  try {
    open = await openPdf(file);
    const { pdfjs, pdf } = open;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new PdfError("This browser cannot draw pages.");
    const pages = new Map<number, RasterPage>();
    let cappedPages = 0;
    for (const [position, pageIndex] of pageIndexes.entries()) {
      if (cancelled()) throw new PdfCancelled();
      onProgress?.({ done: position, total: pageIndexes.length });
      try {
        if (pageIndex < 0 || pageIndex >= pdf.numPages) throw new PdfError(`Page ${pageIndex + 1} does not exist in this PDF.`);
        const page = await pdf.getPage(pageIndex + 1);
        const plan = planRaster(page.view as [number, number, number, number], page.rotate, info.dpi);
        if (plan.capped) cappedPages++;
        const viewport = page.getViewport({ scale: plan.scale });
        canvas.width = Math.max(1, Math.ceil(viewport.width - 1e-4));
        canvas.height = Math.max(1, Math.ceil(viewport.height - 1e-4));
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        const task = page.render({ canvas, canvasContext: context, viewport, annotationMode: pdfjs.AnnotationMode.ENABLE });
        rendering = task;
        await task.promise;
        rendering = null;
        // Paint last, over everything, in pure black and with no transparency.
        context.fillStyle = "#000000";
        for (const r of boxPixelRects(boxes.filter((b) => b.page === pageIndex), { width: plan.widthPt, height: plan.heightPt }, canvas.width, canvas.height)) {
          context.fillRect(r.x, r.y, r.width, r.height);
        }
        const blob = await toBlob(canvas, info.format === "png" ? "image/png" : "image/jpeg", info.jpeg);
        pages.set(pageIndex, { image: new Uint8Array(await blob.arrayBuffer()), kind: info.format, widthPt: plan.widthPt, heightPt: plan.heightPt });
        page.cleanup();
      } catch (err) {
        if (cancelled()) throw new PdfCancelled();
        if (err instanceof PdfError) throw err;
        throw new PdfError(`Page ${pageIndex + 1} could not be drawn. Your original file is untouched.`);
      }
    }
    onProgress?.({ done: pageIndexes.length, total: pageIndexes.length });
    return { pages, cappedPages };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    canvas.width = canvas.height = 0;
    await open?.close();
  }
}
