import { checkWordFile, WORD_LIMITS, wordPageFromOcr, type WordPage } from "@toolwright/core/word-layout";
import type { OcrLanguage } from "@toolwright/core/ocr";
import { recognizeDocument, type OcrProgress } from "./ocr-client";
import { buildWord } from "./word-client";

export type WordReadMode = "auto" | "text" | "ocr";
interface ReadOptions { mode: WordReadMode; language: OcrLanguage; includeImages: boolean; signal: AbortSignal; onProgress: (progress: OcrProgress) => void }

/**
 * Reads positioned text from every page. Pages without text (scans) go through OCR in automatic mode, and every page
 * does in OCR mode. Shared by PDF to Word and PDF to Markdown.
 */
export async function readPdfLayout(file: File, options: ReadOptions): Promise<{ pages: WordPage[]; ocrPages: number; skippedImages: number }> {
  checkWordFile(file.size);
  const check = () => { if (options.signal.aborted) throw new DOMException("Cancelled", "AbortError"); };
  const { readWordPages } = await import("./pdf-raster");
  const read = await readWordPages(file, { includeImages: options.includeImages && options.mode !== "ocr", signal: options.signal,
    onProgress: (done, total) => options.onProgress({ label: `Reading PDF page ${Math.min(done + 1, total)} of ${total}`, percent: Math.round(done / total * 100) }) });
  check();
  const missing = read.pages.map((page, index) => page.rows.length === 0 ? index : -1).filter((index) => index >= 0);
  let ocrPages = 0;
  if (options.mode === "ocr" || (options.mode === "auto" && missing.length)) {
    if (read.pages.length > WORD_LIMITS.maxOcrPages) throw new Error("OCR supports up to 30 PDF pages. Split the PDF, or choose Existing text only.");
    const ocr = await recognizeDocument(file, options.language, true, options.signal, options.onProgress, { skipExistingText: options.mode === "auto" });
    check();
    for (const [index, page] of read.pages.entries()) {
      if (options.mode === "ocr" || !page.rows.length) {
        read.pages[index] = wordPageFromOcr(ocr.pages[index] ?? "", page.width, page.height);
        ocrPages++;
      }
    }
  }
  check();
  return { pages: read.pages, ocrPages, skippedImages: read.skippedImages };
}

export async function convertPdfToWord(file: File, options: ReadOptions & { detectTables: boolean }) {
  const read = await readPdfLayout(file, options);
  options.onProgress({ label: "Creating editable Word paragraphs and tables", percent: 100 });
  const output = await buildWord(read.pages, file.name.replace(/\.pdf$/i, ""), options.detectTables, options.signal);
  if (options.signal.aborted) throw new DOMException("Cancelled", "AbortError");
  return { ...output, ocrPages: read.ocrPages, emptyPages: read.pages.filter((page) => !page.rows.length).length, skippedImages: read.skippedImages };
}
