/** Bounds shared by the OCR interface and browser runner. */
export const OCR_LIMITS = { maxFileMB: 100, maxPages: 100, /** From here on the page says that it takes long. */ warnPages: 30, maxImagePixels: 24_000_000, pdfSide: 2600 } as const;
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

/** Said before a long run: it costs time and not memory. */
export function longOcrNote(pageCount: number): string | null {
  if (pageCount <= OCR_LIMITS.warnPages) return null;
  return `Reading ${pageCount} pages takes a while. The time left is shown once the first pages are done. You can stop at any time and keep the finished pages.`;
}

/** The time left, worked out from the pages that are done. Null until there are enough of them to say anything. */
export function timeLeft(pageMs: readonly number[], pagesLeft: number): string | null {
  if (pageMs.length < 2 || pagesLeft < 1) return null;
  const minutes = ((pageMs.reduce((sum, ms) => sum + ms, 0) / pageMs.length) * pagesLeft) / 60_000;
  if (minutes < 1) return "less than a minute left";
  const whole = Math.round(minutes);
  return `about ${whole} ${whole === 1 ? "minute" : "minutes"} left`;
}

/** What a result holds that was stopped, by the visitor or by a problem, before the last page. */
export function stoppedNote(done: number, total: number, problem?: string): string {
  return `${problem ? `${problem} Reading stopped` : "Stopped"} after page ${done} of ${total}. The finished pages are kept below.`;
}

export function assembleOcrText(pages: string[]): string {
  const clean = pages.map((text) => text.replace(/\r\n?/g, "\n").trim());
  if (clean.length === 1) return clean[0] ?? "";
  return clean.map((text, i) => `--- Page ${i + 1} ---\n${text}`).join("\n\n");
}
