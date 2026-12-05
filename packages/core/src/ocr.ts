/** Bounds shared by the OCR interface and browser runner. */
export const OCR_LIMITS = { maxFileMB: 30, maxPages: 30, maxImagePixels: 24_000_000, pdfSide: 2600 } as const;
export const OCR_LANGUAGES = [
  { value: "eng", label: "English" },
  { value: "ara", label: "Arabic" },
  { value: "eng+ara", label: "English and Arabic" },
] as const;
export type OcrLanguage = (typeof OCR_LANGUAGES)[number]["value"];

export function checkOcrFile(size: number, pageCount = 1): void {
  if (!Number.isFinite(size) || size <= 0) throw new Error("This file is empty. Choose an image or PDF with content.");
  if (size > OCR_LIMITS.maxFileMB * 1024 * 1024) throw new Error(`Choose a file smaller than ${OCR_LIMITS.maxFileMB} MB.`);
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error("This document has no readable pages.");
  if (pageCount > OCR_LIMITS.maxPages) throw new Error(`OCR supports up to ${OCR_LIMITS.maxPages} PDF pages at once. Split the PDF first.`);
}

export function assembleOcrText(pages: string[]): string {
  const clean = pages.map((text) => text.replace(/\r\n?/g, "\n").trim());
  if (clean.length === 1) return clean[0] ?? "";
  return clean.map((text, i) => `--- Page ${i + 1} ---\n${text}`).join("\n\n");
}
