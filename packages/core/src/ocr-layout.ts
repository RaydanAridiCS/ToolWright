/**
 * Turns the word positions OCR finds on an image into the page layout the PDF readers produce, so Image to Markdown
 * can reuse PDF to Markdown's rules for headings, lists and tables. Coordinates are scaled so that body text comes out
 * at about 11 points, the size those rules were tuned for, whatever the image's resolution.
 */
import { groupWordPieces, type WordPage, type WordPiece } from "./word-layout";

export interface OcrBox { x0: number; y0: number; x1: number; y1: number }
export interface OcrWord { text: string; bbox: OcrBox; confidence: number }
/** One line of OCR output: its words, its baseline and Tesseract's estimate of the text height. */
export interface OcrLine { words: OcrWord[]; baseline: OcrBox; rowHeight: number; bbox: OcrBox }

/** Words OCR is less sure of than this (0 to 100) are dropped: they are usually specks, lines or picture edges. */
export const OCR_MIN_WORD_CONFIDENCE = 30;
const BODY_POINTS = 11;

/** Height of a line's text, from Tesseract's row height, or its box when that is missing. */
function lineSize(line: OcrLine): number {
  return line.rowHeight > 0 ? line.rowHeight : Math.max(1, (line.bbox.y1 - line.bbox.y0) * 0.8);
}

/** The size most of the text is set in, weighted by characters, so a few big headings do not move it. */
function bodyHeight(lines: OcrLine[]): number {
  const sizes = lines.map((line) => ({ size: lineSize(line), weight: line.words.reduce((n, w) => n + w.text.length, 0) })).filter((s) => s.weight > 0).sort((a, b) => a.size - b.size);
  let remaining = sizes.reduce((n, s) => n + s.weight, 0) / 2;
  for (const s of sizes) {
    remaining -= s.weight;
    if (remaining <= 0) return s.size;
  }
  return BODY_POINTS;
}

/**
 * Marks OCR commonly reads a bullet point as ("«", "+", "°", "©"…). A line whose first word is only one of these, with
 * text after it, starts a bulleted item, so the bullet is written back as "•".
 */
const BULLET_LOOKALIKES = /^[«»+*°®©·•●▪◦‣⁃∙○■□►▶➤✓✔–—-]$/u;

function restoreBullet(words: OcrWord[]): OcrWord[] {
  const [first, second, ...rest] = words;
  if (!first || !second || !BULLET_LOOKALIKES.test(first.text.trim())) return words;
  // One piece "• Text", so the list rules see the bullet and its text together.
  return [{ ...second, text: `• ${second.text}`, bbox: { ...second.bbox, x0: first.bbox.x0 } }, ...rest];
}

export function wordPageFromOcrLayout(lines: readonly OcrLine[], width: number, height: number): WordPage {
  const kept = lines.map((line) => ({ ...line, words: restoreBullet(line.words.filter((word) => word.text.trim())).filter((word) => word.confidence >= OCR_MIN_WORD_CONFIDENCE || word.text.startsWith("• ")) })).filter((line) => line.words.length);
  const scale = kept.length ? BODY_POINTS / bodyHeight(kept) : 1;
  const pieces: WordPiece[] = [];
  for (const line of kept) {
    const size = lineSize(line) * scale;
    const { x0, y0, x1, y1 } = line.baseline;
    for (const word of line.words) {
      // The baseline is a sloped segment; read it under the middle of the word.
      const middle = (word.bbox.x0 + word.bbox.x1) / 2;
      const baseline = x1 !== x0 ? y0 + ((y1 - y0) * (middle - x0)) / (x1 - x0) : Math.max(y0, y1);
      pieces.push({ text: word.text, left: word.bbox.x0 * scale, width: (word.bbox.x1 - word.bbox.x0) * scale, baseline: (Number.isFinite(baseline) && baseline > 0 ? baseline : word.bbox.y1) * scale, size });
    }
  }
  return { width: width * scale, height: height * scale, rows: groupWordPieces(pieces), images: [] };
}
