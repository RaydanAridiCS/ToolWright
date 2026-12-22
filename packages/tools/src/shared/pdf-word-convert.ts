import { checkWordFile, WORD_LIMITS, wordPageFromOcr, type WordPage } from "@toolwright/core/word-layout";
import type { OcrLanguage } from "@toolwright/core/ocr";
import { recognizeDocument, type OcrProgress } from "./ocr-client";
import { buildWord } from "./word-client";

export type WordReadMode = "auto" | "text" | "ocr";
interface ReadOptions { mode: WordReadMode; language: OcrLanguage; includeImages: boolean; signal: AbortSignal; /** Stops reading scans and keeps the pages up to there. */ finish?: AbortSignal; onProgress: (progress: OcrProgress) => void }

export interface PdfLayout {
  /** From the first page on. Fewer than `pageCount` when reading scans was stopped or failed. */
  pages: WordPage[];
  pageCount: number;
  problem?: string;
  ocrPages: number;
  skippedImages: number;
}

/**
 * Reads positioned text from every page. Pages without text (scans) go through OCR in automatic mode, and every page
 * does in OCR mode. Shared by PDF to Word and PDF to Markdown.
 */
export async function readPdfLayout(file: File, options: ReadOptions): Promise<PdfLayout> {
  checkWordFile(file.size);
  const check = () => { if (options.signal.aborted) throw new DOMException("Cancelled", "AbortError"); };
  const { readWordPages } = await import("./pdf-raster");
  const read = await readWordPages(file, { includeImages: options.includeImages && options.mode !== "ocr", signal: options.signal,
    onProgress: (done, total) => options.onProgress({ label: `Reading PDF page ${Math.min(done + 1, total)} of ${total}`, percent: Math.round(done / total * 100) }) });
  check();
  const missing = read.pages.map((page, index) => page.rows.length === 0 ? index : -1).filter((index) => index >= 0);
  const pageCount = read.pages.length;
  let ocrPages = 0;
  let problem: string | undefined;
  if (options.mode === "ocr" || (options.mode === "auto" && missing.length)) {
    if ((options.mode === "ocr" ? read.pages : missing).length > WORD_LIMITS.maxOcrPages) throw new Error(`OCR supports up to ${WORD_LIMITS.maxOcrPages} PDF pages. Split the PDF, or choose Existing text only.`);
    const ocr = await recognizeDocument(file, options.language, true, options.signal, options.onProgress, { skipExistingText: options.mode === "auto", finish: options.finish });
    check();
    problem = ocr.problem;
    read.pages.length = ocr.pages.length;
    for (const [index, page] of read.pages.entries()) {
      if (options.mode === "ocr" || !page.rows.length) {
        read.pages[index] = wordPageFromOcr(ocr.pages[index] ?? "", page.width, page.height);
        ocrPages++;
      }
    }
  }
  check();
  return { pages: read.pages, pageCount, problem, ocrPages, skippedImages: read.skippedImages };
}

export async function convertPdfToWord(file: File, options: ReadOptions & { detectTables: boolean }) {
  const read = await readPdfLayout(file, options);
  options.onProgress({ label: "Creating editable Word paragraphs and tables", percent: 100 });
  const output = await buildWord(read.pages, file.name.replace(/\.pdf$/i, ""), options.detectTables, options.signal);
  if (options.signal.aborted) throw new DOMException("Cancelled", "AbortError");
  return { ...output, done: read.pages.length, pageCount: read.pageCount, problem: read.problem, ocrPages: read.ocrPages, emptyPages: read.pages.filter((page) => !page.rows.length).length, skippedImages: read.skippedImages };
}
