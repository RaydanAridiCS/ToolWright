import { OCR_LIMITS } from "./ocr";
import { cleanText } from "./pdf-to-text";

/** The caps on text and pictures are for the whole document: 20,000 characters and 1,000 pieces for each page, and two pictures on five. */
export const WORD_LIMITS = { maxFileMB: 100, maxPages: 300, warnPages: 100, maxOcrPages: OCR_LIMITS.maxPages, maxCharacters: 6_000_000, maxPieces: 300_000, maxImages: 120, maxImageBytes: 72 * 1024 * 1024, maxImagePixels: 10_000_000 } as const;
export type WordFamily = "sans" | "serif" | "mono";
export interface WordSpan { text: string; size: number; bold?: boolean; italic?: boolean; family?: WordFamily }
export interface WordPiece extends WordSpan { left: number; baseline: number; width: number }
export interface WordCell { spans: WordSpan[]; left: number; top: number; width: number; size: number; baseline: number }
export interface WordRow { cells: WordCell[]; top: number; baseline: number; size: number }
export interface WordImage { data: Uint8Array; left: number; top: number; width: number; height: number }
export interface WordPage { width: number; height: number; rows: WordRow[]; images: WordImage[] }
export type WordBlock =
  | { kind: "paragraph"; top: number; cells: WordCell[]; heading?: 1 | 2; bullet: boolean }
  | { kind: "table"; top: number; rows: WordRow[] }
  | { kind: "image"; top: number; image: WordImage };

export const cellText = (cell: WordCell) => cell.spans.map((span) => span.text).join("");
export function rightToLeft(text: string): boolean {
  const letters = Array.from(text).filter((char) => /\p{Letter}/u.test(char));
  return letters.length > 0 && letters.filter((char) => /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(char)).length > letters.length / 2;
}

export function checkWordFile(bytes: number, pages = 1): void {
  if (!Number.isFinite(bytes) || bytes <= 0) throw new Error("Choose a PDF with content.");
  if (bytes > WORD_LIMITS.maxFileMB * 1024 * 1024) throw new Error(`Choose a PDF smaller than ${WORD_LIMITS.maxFileMB} MB.`);
  if (!Number.isInteger(pages) || pages < 1 || pages > WORD_LIMITS.maxPages) throw new Error(`This converter supports up to ${WORD_LIMITS.maxPages} pages. Split the PDF first.`);
}

/** Group nearby runs, preserving their individual font emphasis. Widely separated cells stay separate. */
export function groupWordPieces(pieces: readonly WordPiece[]): WordRow[] {
  const valid = pieces.filter((piece) => piece.text && [piece.left, piece.baseline, piece.width, piece.size].every(Number.isFinite) && piece.width >= 0 && piece.size > 0)
    .map((piece) => ({ ...piece, text: cleanText(piece.text), size: Math.max(6, Math.min(48, piece.size)) }))
    .filter((piece) => piece.text.trim()).sort((a, b) => a.baseline - b.baseline || a.left - b.left);
  const rows: { pieces: WordPiece[]; baseline: number; size: number }[] = [];
  for (const piece of valid) {
    const last = rows.at(-1);
    if (last && Math.abs(last.baseline - piece.baseline) <= Math.max(2, Math.min(last.size, piece.size) * 0.35)) {
      last.pieces.push(piece); last.size = Math.max(last.size, piece.size);
    } else rows.push({ pieces: [piece], baseline: piece.baseline, size: piece.size });
  }
  return rows.map((row) => {
    const rtl = rightToLeft(row.pieces.map((piece) => piece.text).join(" "));
    row.pieces.sort((a, b) => rtl ? b.left - a.left : a.left - b.left);
    const cells: WordCell[] = [];
    for (const piece of row.pieces) {
      const last = cells.at(-1);
      const gap = !last ? Infinity : rtl ? last.left - piece.left - piece.width : piece.left - last.left - last.width;
      if (last && gap <= Math.max(14, row.size * 1.6)) {
        if (gap > piece.size * 0.22 && !/\s$/.test(last.spans.at(-1)?.text ?? "") && !/^\s/.test(piece.text)) last.spans.push({ text: " ", size: piece.size });
        last.spans.push({ text: piece.text, size: piece.size, bold: piece.bold, italic: piece.italic, family: piece.family });
        const right = Math.max(last.left + last.width, piece.left + piece.width);
        last.left = Math.min(last.left, piece.left); last.width = right - last.left; last.size = Math.max(last.size, piece.size);
      } else cells.push({ spans: [{ text: piece.text, size: piece.size, bold: piece.bold, italic: piece.italic, family: piece.family }], left: piece.left, width: piece.width, size: piece.size, baseline: row.baseline, top: row.baseline - piece.size * 0.85 });
    }
    return { cells, baseline: row.baseline, size: row.size, top: cells.reduce((top, cell) => Math.min(top, cell.top), Infinity) };
  });
}

function bodySize(page: WordPage): number {
  const sizes = page.rows.flatMap((row) => row.cells.flatMap((cell) => cell.spans)).sort((a, b) => a.size - b.size);
  let remaining = sizes.reduce((sum, span) => sum + span.text.length, 0) / 2;
  for (const span of sizes) { remaining -= span.text.length; if (remaining <= 0) return span.size; }
  return 11;
}

export interface DetectedTableSpan {
  startIndex: number;
  endIndex: number;
  top: number;
  bottom: number;
  rows: WordRow[];
  /** Sorted horizontal split positions (in PDF points) between adjacent columns. */
  columnBounds: number[];
}

const TABLE_CELL_DATA = /^[\s\p{Sc}(+-]*[\p{Number}]+[\p{Number}\s.,%:/()-]*$/u;

interface ColumnBand {
  left: number;
  right: number;
}

/**
 * Match a candidate row's sorted cells to existing column bands (supporting left, right, or center alignment
 * and sparse rows with blank cells). Returns the matched column indices or null if the row does not fit.
 */
function matchRowToBands(cells: readonly WordCell[], bands: readonly ColumnBand[]): number[] | null {
  if (cells.length < 2 || cells.length > bands.length) return null;
  const matched: number[] = [];
  let minCol = 0;

  for (const cell of cells) {
    const cellLeft = cell.left;
    const cellRight = cell.left + Math.max(cell.width, 1);
    const cellMid = (cellLeft + cellRight) / 2;
    let bestCol = -1;
    let bestScore = Infinity;

    for (let col = minCol; col < bands.length; col++) {
      const band = bands[col]!;
      const bandMid = (band.left + band.right) / 2;
      const leftDiff = Math.abs(cellLeft - band.left);
      const rightDiff = Math.abs(cellRight - band.right);
      const midDiff = Math.abs(cellMid - bandMid);
      const overlaps = cellLeft <= band.right + 6 && cellRight >= band.left - 6;

      // Ensure matching this cell to `col` does not intrude into neighbouring bands.
      const prevBand = col > 0 ? bands[col - 1]! : null;
      const nextBand = col + 1 < bands.length ? bands[col + 1]! : null;
      if (prevBand && cellLeft < prevBand.right - 2) continue;
      if (nextBand && cellRight > nextBand.left + 2) continue;

      if (leftDiff <= 10 || rightDiff <= 10 || midDiff <= 10 || overlaps) {
        const score = Math.min(leftDiff, rightDiff, midDiff);
        if (score < bestScore) {
          bestScore = score;
          bestCol = col;
        }
      }
    }
    if (bestCol === -1) return null;
    matched.push(bestCol);
    minCol = bestCol + 1;
  }
  return matched;
}

function detectTableAt(page: WordPage, startIndex: number): DetectedTableSpan | null {
  const row = page.rows[startIndex]!;
  if (row.cells.length < 2 || row.cells.length > 12) return null;
  const firstSorted = [...row.cells].sort((a, b) => a.left - b.left);
  const bands: ColumnBand[] = firstSorted.map((cell) => ({ left: cell.left, right: cell.left + Math.max(cell.width, 1) }));
  const candidate: WordRow[] = [row];

  for (let next = startIndex + 1; next < page.rows.length; next++) {
    const other = page.rows[next]!;
    if (other.baseline - candidate.at(-1)!.baseline > Math.max(row.size, other.size) * 3.2) break;
    const sorted = [...other.cells].sort((a, b) => a.left - b.left);
    const cols = matchRowToBands(sorted, bands);
    if (!cols) break;
    for (let i = 0; i < sorted.length; i++) {
      const cell = sorted[i]!;
      const band = bands[cols[i]!]!;
      band.left = Math.min(band.left, cell.left);
      band.right = Math.max(band.right, cell.left + Math.max(cell.width, 1));
    }
    candidate.push(other);
  }

  const header = row.cells.every((cell) => cell.spans.some((span) => span.bold));
  const data = candidate.slice(1).some((item) => item.cells.some((cell) => TABLE_CELL_DATA.test(cellText(cell))));
  const enoughRows = (candidate.length >= 3 && (header || data)) || (candidate.length === 2 && header && data);
  if (!enoughRows) return null;
  const bottom = candidate.at(-1)!.baseline;
  if (page.images.some((image) => image.top > row.top && image.top < bottom)) return null;

  const columnBounds: number[] = [];
  for (let i = 0; i < bands.length - 1; i++) {
    columnBounds.push(Math.round(((bands[i]!.right + bands[i + 1]!.left) / 2) * 10) / 10);
  }
  return { startIndex, endIndex: startIndex + candidate.length - 1, top: row.top, bottom, rows: candidate, columnBounds };
}

/** Detect all aligned tables on one PDF page, returning rows and editable column split boundaries. */
export function detectPageTables(page: WordPage): DetectedTableSpan[] {
  const tables: DetectedTableSpan[] = [];
  for (let index = 0; index < page.rows.length; index++) {
    const found = detectTableAt(page, index);
    if (found) {
      tables.push(found);
      index = found.endIndex;
    }
  }
  return tables;
}

const bulletPattern = /^[\u2022\u25cf\u25aa\u25e6\-\u2013]\s+/u;
export function layoutWordPage(page: WordPage, detectTables = true): WordBlock[] {
  const base = bodySize(page);
  const blocks: WordBlock[] = [];
  for (let index = 0; index < page.rows.length; index++) {
    const row = page.rows[index]!;
    if (detectTables) {
      const table = detectTableAt(page, index);
      if (table) {
        blocks.push({ kind: "table", top: table.top, rows: table.rows });
        index = table.endIndex;
        continue;
      }
    }
    for (const cell of row.cells) {
      const text = cellText(cell).trim();
      const heading = text.length < 160 && cell.size >= base * 1.3 ? (cell.size >= base * 1.65 ? 1 : 2) : undefined;
      const bullet = bulletPattern.test(text);
      const last = blocks.at(-1);
      const previous = last?.kind === "paragraph" ? last.cells.at(-1) : undefined;
      // A line that starts "2." or "3)" begins a new numbered item rather than continuing the one above.
      const numbered = /^\d{1,3}[.)]\s+\S/u.test(text);
      const merge = row.cells.length === 1 && previous && last?.kind === "paragraph" && !last.heading && !last.bullet && !heading && !bullet && !numbered
        && Math.abs(previous.size - cell.size) < 1 && Math.abs(previous.left - cell.left) < cell.size
        && cell.baseline - previous.baseline > 0 && cell.baseline - previous.baseline <= cell.size * 1.85
        && !page.images.some((image) => image.top > previous.top && image.top < cell.top);
      if (merge && last?.kind === "paragraph") last.cells.push(cell);
      else blocks.push({ kind: "paragraph", top: cell.top, cells: [cell], heading, bullet });
    }
  }
  blocks.push(...page.images.map((image): WordBlock => ({ kind: "image", top: image.top, image })));
  return blocks.sort((a, b) => a.top - b.top);
}

/** OCR returns plain text; keep its paragraphs editable without pretending to recover scan formatting. */
export function wordPageFromOcr(text: string, width: number, height: number): WordPage {
  let baseline = 48;
  const rows: WordRow[] = [];
  for (const line of cleanText(text).replace(/\r\n?/g, "\n").split("\n")) {
    if (line.trim()) rows.push({ baseline, top: baseline - 10, size: 11, cells: [{ left: 48, top: baseline - 10, baseline, width: Math.max(1, width - 96), size: 11, spans: [{ text: line.trim(), size: 11, family: "sans" }] }] });
    baseline += line.trim() ? 14 : 10;
  }
  return { width, height, rows, images: [] };
}

export function paragraphSpans(cells: WordCell[], bullet = false): WordSpan[] {
  const output: WordSpan[] = [];
  for (const cell of cells) {
    const spans = cell.spans.map((span) => ({ ...span }));
    if (output.length && spans.length) {
      const last = output.at(-1)!;
      if (/[a-z]-$/.test(last.text) && /^[a-z]/.test(spans[0]!.text)) last.text = last.text.slice(0, -1);
      else if (!/\s$/.test(last.text) && !/^\s/.test(spans[0]!.text)) output.push({ text: " ", size: spans[0]!.size });
    }
    output.push(...spans);
  }
  if (bullet && output[0]) output[0].text = output[0].text.replace(bulletPattern, "");
  return output;
}
