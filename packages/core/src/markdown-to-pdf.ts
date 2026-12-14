/**
 * Markdown to PDF: lays out Markdown as real, selectable PDF text with headings, wrapped paragraphs, lists, task
 * lists, code blocks, quotes, tables that break across pages (repeating their header row), clickable links and
 * bookmarks for the headings. Latin, Cyrillic, Greek and Vietnamese text print. With `rightToLeft`, Arabic and Hebrew
 * print too: each paragraph, list, quote and table takes its direction from its first strong letter, and each line is
 * put in display order as a whole before its pieces are drawn. Indic scripts, Thai, Chinese, Japanese and Korean are
 * refused with a message, because they need other shapers or very large fonts.
 */
import { PDFDocument, PDFName, PDFNull, PDFNumber, PDFString, rgb, type PDFPage, type PDFRef } from "pdf-lib";
import { PAGE_SIZES, PdfError } from "./pdf";
import { createTextPainter, type FontFamily, type FontLoader, type TextPainter } from "./pdf-text";
import { hasRtl, paragraphDirection, visualRuns, type TextDirection } from "./bidi-text";
import { writeOutline, type NewOutlineItem } from "./pdf-outline";
import { documentTitle, parseMarkdownDocument, type MdAlign, type MdBlock, type MdInline } from "./markdown-document";

export type MarkdownPdfPageSize = "a4" | "letter";
export interface MarkdownPdfOptions {
  pageSize?: MarkdownPdfPageSize;
  /** Body text size in points. */
  fontSize?: number;
  /** Page margin in points (24 to 108). Default 56. */
  margin?: number;
  /** Whether explicit pageBreak blocks start a new PDF page. Default true. */
  keepPageBreaks?: boolean;
  pageNumbers?: boolean;
  /** Document title stored in the PDF. Defaults to the first heading. */
  title?: string;
  /** Source description used in error messages (defaults to "The Markdown"). */
  sourceLabel?: string;
  /** Loads Noto Sans for text the standard PDF fonts cannot print. Without it, such characters are left out. */
  loadFont?: FontLoader;
  /** Print Arabic and Hebrew, set right to left. Without it, documents with those letters are refused. */
  rightToLeft?: boolean;
}
export interface MarkdownPdfResult {
  data: Uint8Array;
  pages: number;
  /** Characters that could not be printed (such as emoji) and were left out. */
  skipped: string[];
  /** Number of embedded images that could not be decoded and were left out. */
  skippedImages: number;
}

export const MARKDOWN_PDF_MAX_PAGES = 500;
const MARGIN = 56;
type Color = { r: number; g: number; b: number };
const hex = (value: number): Color => ({ r: ((value >> 16) & 255) / 255, g: ((value >> 8) & 255) / 255, b: (value & 255) / 255 });
const INK = hex(0x1f2328), MUTED = hex(0x59636e), LINK = hex(0x0b57d0), RULE = hex(0xd0d7de), CODE_BG = hex(0xf3f4f6);
const color = (c: Color) => rgb(c.r, c.g, c.b);
const HEADING_SCALE = [2, 1.6, 1.3, 1.15, 1, 0.9] as const;

interface Style { family: FontFamily; bold: boolean; italic: boolean; size: number; color: Color; code?: boolean; strike?: boolean; href?: string }
/** One word (with the space after it) of a line, in typed order. `source` is the painter of the whole run it came from. */
interface Item { painter: TextPainter; width: number; ink: number; style: Style; text: string; source: TextPainter }
interface Line { items: Item[]; width: number; size: number }
/** A piece of a line in display order, in one style and one direction; `left` and `right` are its blank edges. */
interface Piece { painter: TextPainter; style: Style; width: number; left: number; right: number }

/**
 * Put a line in display order as a whole (UAX #9), then cut it where the style changes. Each piece has one direction:
 * Arabic or Hebrew is shaped and ordered by its painter; other text in a right-to-left piece (spaces, punctuation) is
 * reversed here with its brackets mirrored.
 */
function displayPieces(line: Line, direction: TextDirection): Piece[] {
  const spans: { start: number; end: number; item: Item }[] = [];
  let text = "";
  for (const item of line.items) {
    spans.push({ start: text.length, end: text.length + item.text.length, item });
    text += item.text;
  }
  // The space that ends a line is not shown, so it does not push a right-aligned line away from its edge.
  text = text.replace(/\s+$/, "");
  const pieces: Piece[] = [];
  for (const run of visualRuns(text, direction)) {
    const parts: { item: Item; logical: string; mirrored: string }[] = [];
    for (const span of spans) {
      const start = Math.max(run.start, span.start), end = Math.min(run.end, span.end);
      if (start >= end) continue;
      const logical = text.slice(start, end), mirrored = run.text.slice(start - run.start, end - run.start);
      const last = parts[parts.length - 1];
      if (last && last.item.style === span.item.style && last.item.source === span.item.source) {
        last.logical += logical;
        last.mirrored += mirrored;
      } else parts.push({ item: span.item, logical, mirrored });
    }
    if (run.rtl) parts.reverse();
    for (const { item, logical, mirrored } of parts) {
      const { source, style } = item;
      const shaped = run.rtl && hasRtl(logical);
      const shown = run.rtl && !shaped ? [...mirrored].reverse().join("") : logical;
      const painter = source.slice(shown, shaped ? "rtl" : "ltr");
      const visual = shaped ? [...logical].reverse().join("") : shown;
      const blank = (match: RegExpExecArray | null) => (match?.[0] ? source.slice(match[0]).width(style.size) : 0);
      pieces.push({ painter, style, width: painter.width(style.size), left: blank(/^\s+/.exec(visual)), right: blank(/\s+$/.exec(visual)) });
    }
  }
  return pieces;
}

/** Script letters the PDF fonts here do not have, so the whole document is refused rather than printed with holes. */
const UNSUPPORTED_SCRIPT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Thai}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Ethiopic}]/u;

function allText(blocks: MdBlock[], out: string[] = []): string[] {
  for (const block of blocks) {
    if (block.kind === "heading" || block.kind === "paragraph") out.push(...block.inlines.map((run) => run.text));
    else if (block.kind === "list") block.items.forEach((item) => allText(item.blocks, out));
    else if (block.kind === "quote") allText(block.blocks, out);
    else if (block.kind === "code") out.push(block.text);
    else if (block.kind === "table") [block.header, ...block.rows].forEach((row) => row.forEach((cell) => out.push(...cell.map((run) => run.text))));
  }
  return out;
}

class Writer {
  page!: PDFPage;
  y = 0;
  readonly pages: PDFPage[] = [];
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
  skippedImages = 0;
  /** A list marker waiting for the first line of its item. */
  marker: ((page: PDFPage, baseline: number, size: number) => void) | null = null;
  private painters = new Map<string, Promise<TextPainter>>();

  constructor(
    readonly doc: PDFDocument,
    readonly size: { width: number; height: number },
    readonly base: number,
    readonly margin: number,
    readonly keepPageBreaks: boolean,
    readonly sourceLabel: string,
    readonly skip: Set<string>,
    readonly loadFont?: FontLoader,
    readonly rightToLeft = false,
  ) {
    this.bottom = margin;
    this.top = size.height - margin;
    this.width = size.width - margin * 2;
    this.newPage();
  }

  newPage() {
    if (this.pages.length >= MARKDOWN_PDF_MAX_PAGES) {
      throw new PdfError(`The PDF would be longer than ${MARKDOWN_PDF_MAX_PAGES} pages. Split ${this.sourceLabel.toLowerCase()} into parts.`);
    }
    this.page = this.doc.addPage([this.size.width, this.size.height]);
    this.pages.push(this.page);
    this.y = this.top;
  }

  get atTop() { return this.y >= this.top - 0.01; }

  /** Start a new page unless `height` still fits on this one. */
  ensure(height: number) {
    if (this.y - height < this.bottom && !this.atTop) this.newPage();
  }

  clean(text: string) {
    return this.skip.size ? [...text].filter((ch) => !this.skip.has(ch)).join("") : text;
  }

  painter(text: string, style: Pick<Style, "family" | "bold" | "italic">): Promise<TextPainter> {
    const key = `${style.family}${style.bold ? "b" : ""}${style.italic ? "i" : ""}\u0000${text}`;
    let painter = this.painters.get(key);
    if (!painter) this.painters.set(key, (painter = createTextPainter(this.doc, text, { ...style, loadFont: this.loadFont, label: this.sourceLabel, rightToLeft: this.rightToLeft })));
    return painter;
  }

  /** The direction of a block from its first strong letter, or `fallback` when it has none. Always left to right without `rightToLeft`. */
  direction(text: string, fallback: TextDirection): TextDirection {
    return this.rightToLeft ? paragraphDirection(text, fallback) : "ltr";
  }

  /** Break runs of text into lines no wider than `maxWidth`. */
  async layout(runs: MdInline[], base: Omit<Style, "family"> & { family?: FontFamily }, maxWidth: number): Promise<Line[]> {
    const lines: Line[] = [];
    let line: Line = { items: [], width: 0, size: base.size };
    const push = () => { lines.push(line); line = { items: [], width: 0, size: base.size }; };
    for (const run of runs) {
      const style: Style = { family: run.code ? "mono" : base.family ?? "sans", bold: !!(base.bold || run.bold), italic: !!(base.italic || run.italic), size: run.code ? base.size * 0.9 : base.size,
        color: run.href ? LINK : base.color, code: run.code, strike: run.strike, href: run.href };
      const text = this.clean(run.code ? run.text : run.text.replace(/[ \t\n]+/g, " "));
      if (text) {
        const painter = await this.painter(text, style);
        for (const piece of text.match(/\S+\s*|\s+/g) ?? []) {
          const word = piece.trimEnd();
          if (!word && !line.items.length) continue;
          const ink = word ? painter.slice(word).width(style.size) : 0;
          const full = painter.slice(piece).width(style.size);
          if (line.items.length && line.width + ink > maxWidth) {
            push();
            if (!word) continue;
          }
          if (ink > maxWidth) {
            // A word longer than the line (a long link or file path) is broken between characters.
            let chunk = "";
            for (const ch of word) {
              if (chunk && painter.slice(chunk + ch).width(style.size) > maxWidth) {
                const width = painter.slice(chunk).width(style.size);
                line.items.push({ painter: painter.slice(chunk), width, ink: width, style, text: chunk, source: painter });
                line.width = width;
                push();
                chunk = "";
              }
              chunk += ch;
            }
            const rest = chunk + piece.slice(word.length);
            const width = painter.slice(rest).width(style.size);
            line.items.push({ painter: painter.slice(rest), width, ink: painter.slice(chunk).width(style.size), style, text: rest, source: painter });
            line.width += width;
            continue;
          }
          line.items.push({ painter: painter.slice(piece), width: full, ink, style, text: piece, source: painter });
          line.width += full;
          line.size = Math.max(line.size, style.size);
        }
      }
      if (run.br) push();
    }
    if (line.items.length) push();
    return lines;
  }

  /**
   * Draw one line inside the band from `x` to `x + width`, at the current position. Returns the baseline. Without an
   * alignment, a right-to-left line is aligned right and any other line left.
   */
  drawLine(line: Line, x: number, lineHeight: number, align: MdAlign = null, width = 0, direction: TextDirection = "ltr"): number {
    if (direction === "rtl" || line.items.some((item) => hasRtl(item.text))) return this.drawDisplayLine(line, x, lineHeight, align, width, direction);
    const baseline = this.y - (lineHeight - line.size) / 2 - line.size * 0.8;
    const ink = line.items.length ? line.width - (line.items[line.items.length - 1]!.width - line.items[line.items.length - 1]!.ink) : 0;
    let cursor = align === "right" ? x + width - ink : align === "center" ? x + (width - ink) / 2 : x;
    if (this.marker) { this.marker(this.page, baseline, line.size); this.marker = null; }
    for (const [index, item] of line.items.entries()) {
      const { style } = item;
      const next = line.items[index + 1];
      // Underline and strike through the space before the next word of the same link or deleted text, as browsers do.
      const span = next && next.style.href === style.href && next.style.strike === style.strike ? item.width : item.ink;
      if (style.code && item.ink > 0) this.page.drawRectangle({ x: cursor - 1.5, y: baseline - style.size * 0.28, width: item.ink + 3, height: style.size * 1.2, color: color(CODE_BG) });
      item.painter.draw(this.page, { x: cursor, y: baseline, size: style.size, color: style.color });
      if (style.href || style.strike) {
        const at = style.strike ? baseline + style.size * 0.3 : baseline - style.size * 0.12;
        this.page.drawLine({ start: { x: cursor, y: at }, end: { x: cursor + span, y: at }, thickness: Math.max(0.5, style.size / 18), color: color(style.color) });
      }
      if (style.href && item.ink > 0) this.link(cursor, baseline - style.size * 0.25, span, style.size * 1.15, style.href);
      cursor += item.width;
    }
    return baseline;
  }

  /** `drawLine` for a line with Arabic or Hebrew, or one that runs right to left: drawn piece by piece in display order. */
  private drawDisplayLine(line: Line, x: number, lineHeight: number, align: MdAlign, width: number, direction: TextDirection): number {
    const baseline = this.y - (lineHeight - line.size) / 2 - line.size * 0.8;
    const pieces = displayPieces(line, direction);
    const total = pieces.reduce((sum, piece) => sum + piece.width, 0);
    const side = align ?? (direction === "rtl" ? "right" : "left");
    let cursor = side === "right" ? x + width - total : side === "center" ? x + (width - total) / 2 : x;
    if (this.marker) { this.marker(this.page, baseline, line.size); this.marker = null; }
    const placed = pieces.map((piece) => {
      const at = cursor;
      cursor += piece.width;
      return { ...piece, x: at };
    });
    for (const { painter, style, x: at, width: pieceWidth, left, right } of placed) {
      const ink = pieceWidth - left - right;
      if (style.code && ink > 0) this.page.drawRectangle({ x: at + left - 1.5, y: baseline - style.size * 0.28, width: ink + 3, height: style.size * 1.2, color: color(CODE_BG) });
      painter.draw(this.page, { x: at, y: baseline, size: style.size, color: style.color });
    }
    // Underline and strike through neighbouring pieces of the same link or deleted text in one stroke, spaces included.
    for (let i = 0; i < placed.length; ) {
      const first = placed[i]!;
      let j = i;
      while (j + 1 < placed.length && placed[j + 1]!.style.href === first.style.href && placed[j + 1]!.style.strike === first.style.strike) j++;
      const last = placed[j]!;
      const from = first.x + first.left, to = last.x + last.width - last.right;
      const { style } = first;
      if ((style.href || style.strike) && to > from) {
        const at = style.strike ? baseline + style.size * 0.3 : baseline - style.size * 0.12;
        this.page.drawLine({ start: { x: from, y: at }, end: { x: to, y: at }, thickness: Math.max(0.5, style.size / 18), color: color(style.color) });
        if (style.href) this.link(from, baseline - style.size * 0.25, to - from, style.size * 1.15, style.href);
      }
      i = j + 1;
    }
    return baseline;
  }

  link(x: number, y: number, width: number, height: number, href: string) {
    const annot = this.doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [x, y, x + width, y + height], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(href) } });
    this.page.node.addAnnot(this.doc.context.register(annot));
  }
}

/** `dir` is the direction of the enclosing block, used by blocks that have no strong letter of their own. */
interface Context { left: number; width: number; color: Color; bars: number[]; tight: boolean; depth: number; dir: TextDirection }

const inlineText = (runs: MdInline[]) => runs.map((run) => run.text).join("");

/** Draw the quote bars of `ctx` beside a band of the page that was just filled. */
function bars(w: Writer, ctx: Context, top: number, height: number) {
  for (const x of ctx.bars) w.page.drawLine({ start: { x, y: top }, end: { x, y: top - height }, thickness: 3, color: color(RULE) });
}

/** Leave vertical space, keeping quote bars unbroken. Space at the top of a page is dropped. */
function gap(w: Writer, ctx: Context, height: number) {
  if (w.atTop) return;
  const space = Math.min(height, w.y - w.bottom);
  bars(w, ctx, w.y, space);
  w.y -= space;
}

async function paragraph(w: Writer, ctx: Context, runs: MdInline[], style: Omit<Style, "family">, lineHeight: number, keep = 0): Promise<Line[]> {
  const lines = await w.layout(runs, style, ctx.width);
  const direction = w.direction(inlineText(runs), ctx.dir);
  lines.forEach((line, i) => {
    const height = Math.max(lineHeight, line.size * 1.45);
    w.ensure(i === 0 ? height + keep : height);
    w.drawLine(line, ctx.left, height, null, ctx.width, direction);
    bars(w, ctx, w.y, height);
    w.y -= height;
  });
  return lines;
}

const BULLETS = ["•", "–", "·"];

async function list(w: Writer, ctx: Context, block: Extract<MdBlock, { kind: "list" }>) {
  const size = w.base;
  const last = block.start + block.items.length - 1;
  const numberWidth = block.ordered ? (await w.painter(`${last}.`, { family: "sans", bold: false, italic: false })).width(size) : 0;
  const indent = Math.max(18, numberWidth + 8);
  const tight = !block.loose;
  // A right-to-left list puts its markers on the right and indents its items from the right.
  const dir = w.direction(allText(block.items.flatMap((item) => item.blocks)).join("\n"), ctx.dir);
  const rtl = dir === "rtl";
  const right = ctx.left + ctx.width;
  for (const [index, item] of block.items.entries()) {
    const markerX = ctx.left;
    if (item.checked !== null) {
      const checked = item.checked;
      w.marker = (page, baseline, lineSize) => {
        const box = lineSize * 0.72, y = baseline - lineSize * 0.05;
        const boxX = rtl ? right - 1 - box : markerX + 1;
        page.drawRectangle({ x: boxX, y, width: box, height: box, borderColor: color(MUTED), borderWidth: 0.8 });
        if (checked) {
          page.drawLine({ start: { x: boxX + box * 0.2, y: y + box * 0.5 }, end: { x: boxX + box * 0.42, y: y + box * 0.22 }, thickness: 1.2, color: color(INK) });
          page.drawLine({ start: { x: boxX + box * 0.42, y: y + box * 0.22 }, end: { x: boxX + box * 0.82, y: y + box * 0.85 }, thickness: 1.2, color: color(INK) });
        }
      };
    } else {
      // In a right-to-left list the full stop follows the number to its left: ".1" as drawn, "1." as read.
      const text = block.ordered ? (rtl ? `.${block.start + index}` : `${block.start + index}.`) : BULLETS[Math.min(ctx.depth, BULLETS.length - 1)]!;
      const painter = await w.painter(text, { family: "sans", bold: false, italic: false });
      w.marker = (page, baseline, lineSize) => {
        const x = rtl
          ? block.ordered ? right - indent + 6 : right - 4 - painter.width(lineSize)
          : block.ordered ? markerX + indent - 6 - painter.width(lineSize) : markerX + 4;
        painter.draw(page, { x, y: baseline, size: lineSize, color: ctx.color });
      };
    }
    const offset = item.checked !== null ? Math.max(indent, size * 1.3) : indent;
    const inner: Context = rtl
      ? { ...ctx, width: ctx.width - offset, depth: ctx.depth + 1, tight, dir }
      : { ...ctx, left: ctx.left + offset, width: ctx.width - indent, depth: ctx.depth + 1, tight, dir };
    if (!item.blocks.length) await paragraph(w, inner, [{ text: " " }], { bold: false, italic: false, size, color: ctx.color }, size * 1.45);
    else await render(w, inner, item.blocks);
    w.marker = null;
    if (index < block.items.length - 1) gap(w, ctx, tight ? size * 0.2 : size * 0.6);
  }
}

async function code(w: Writer, ctx: Context, text: string) {
  const size = w.base * 0.88, lineHeight = size * 1.45, pad = 8;
  const style = { family: "mono" as const, bold: false, italic: false };
  const maxWidth = ctx.width - pad * 2;
  const lines: TextPainter[] = [];
  for (const raw of w.clean(text).replace(/\n$/, "").split("\n")) {
    if (!raw) { lines.push((await w.painter(" ", style)).slice("")); continue; }
    const painter = await w.painter(raw, style);
    if (painter.width(size) <= maxWidth) { lines.push(painter); continue; }
    let chunk = "";
    for (const ch of raw) {
      if (chunk && painter.slice(chunk + ch).width(size) > maxWidth) { lines.push(painter.slice(chunk)); chunk = ""; }
      chunk += ch;
    }
    lines.push(painter.slice(chunk));
  }
  const band = (height: number) => {
    w.page.drawRectangle({ x: ctx.left, y: w.y - height, width: ctx.width, height, color: color(CODE_BG) });
    bars(w, ctx, w.y, height);
    w.y -= height;
  };
  w.ensure(pad + lineHeight * Math.min(2, lines.length));
  band(pad);
  for (const painter of lines) {
    if (w.y - lineHeight < w.bottom) { w.newPage(); band(pad / 2); }
    const baseline = w.y - (lineHeight - size) / 2 - size * 0.8;
    w.page.drawRectangle({ x: ctx.left, y: w.y - lineHeight, width: ctx.width, height: lineHeight, color: color(CODE_BG) });
    if (w.marker) { w.marker(w.page, baseline, w.base); w.marker = null; }
    painter.draw(w.page, { x: ctx.left + pad, y: baseline, size, color: INK });
    bars(w, ctx, w.y, lineHeight);
    w.y -= lineHeight;
  }
  if (w.y - pad >= w.bottom) band(pad);
}

async function table(w: Writer, ctx: Context, block: Extract<MdBlock, { kind: "table" }>) {
  const size = w.base * 0.92, lineHeight = size * 1.4, padX = 6, padY = 4;
  const hasHeader = block.hasHeader !== false && block.header.length > 0;
  const columns = hasHeader ? block.header.length : Math.max(0, ...block.rows.map((r) => r.length));
  if (!columns) return;
  const all = hasHeader ? [block.header, ...block.rows] : block.rows;
  // Natural width (everything on one line) and the narrowest a column may be (its longest word).
  const natural = new Array<number>(columns).fill(0), narrow = new Array<number>(columns).fill(0);
  for (const [r, row] of all.entries()) {
    for (let c = 0; c < columns; c++) {
      const lines = await w.layout(row[c] ?? [], { bold: hasHeader && r === 0, italic: false, size, color: INK }, Infinity);
      for (const line of lines) {
        natural[c] = Math.max(natural[c]!, line.width);
        for (const item of line.items) narrow[c] = Math.max(narrow[c]!, item.ink);
      }
    }
  }
  const pad = padX * 2;
  const want = natural.map((n) => n + pad), least = narrow.map((n) => Math.min(n + pad, ctx.width / columns));
  const total = want.reduce((a, b) => a + b, 0), minimum = least.reduce((a, b) => a + b, 0);
  let widths: number[];
  if (total <= ctx.width) widths = want;
  else if (minimum >= ctx.width) widths = least.map((n) => (n * ctx.width) / minimum);
  else {
    const spare = ctx.width - minimum, stretch = want.reduce((sum, n, i) => sum + (n - least[i]!), 0) || 1;
    widths = least.map((n, i) => n + (spare * (want[i]! - n)) / stretch);
  }
  // A right-to-left table runs its columns from the right edge leftwards. Cells align to the table's start side unless
  // the column says otherwise; each cell orders its own text by its own first strong letter.
  const dir = w.direction(allText([block]).join("\n"), ctx.dir);
  const rtl = dir === "rtl";
  const lefts: number[] = [];
  let edge = rtl ? ctx.left + ctx.width : ctx.left;
  for (const width of widths) {
    lefts.push(rtl ? edge - width : edge);
    edge += rtl ? -width : width;
  }
  const layoutRow = async (row: MdInline[][], header: boolean) => Promise.all(widths.map(async (width, c) => ({
    lines: await w.layout(row[c] ?? [], { bold: header, italic: false, size, color: INK }, Math.max(4, width - pad)),
    dir: w.direction(inlineText(row[c] ?? []), dir),
  })));
  type Cell = Awaited<ReturnType<typeof layoutRow>>[number];
  const header = hasHeader ? await layoutRow(block.header, true) : null;

  const drawRow = (cells: Cell[], isHeader: boolean, repeatHeader: boolean) => {
    const count = Math.max(1, ...cells.map((cell) => cell.lines.length));
    let start = 0;
    while (start < count) {
      const room = Math.floor((w.y - w.bottom - padY * 2) / lineHeight);
      const needed = count - start;
      if (room < 1 || (start === 0 && needed > room && !w.atTop && (count * lineHeight + padY * 2) <= w.top - w.bottom)) {
        w.newPage();
        if (repeatHeader && header) drawRow(header, true, false);
        continue;
      }
      const take = Math.min(needed, Math.max(1, room));
      const height = take * lineHeight + padY * 2;
      for (const [c, width] of widths.entries()) {
        const x = lefts[c]!;
        w.page.drawRectangle({ x, y: w.y - height, width, height, borderColor: color(RULE), borderWidth: 0.75, color: isHeader ? color(CODE_BG) : undefined });
        const saved = w.y;
        w.y -= padY;
        const cell = cells[c];
        for (const line of (cell?.lines ?? []).slice(start, start + take)) {
          w.drawLine(line, x + padX, lineHeight, block.align[c] ?? (rtl ? "right" : "left"), width - pad, cell?.dir);
          w.y -= lineHeight;
        }
        w.y = saved;
      }
      if (w.marker) { w.marker(w.page, w.y - padY - lineHeight * 0.75, w.base); w.marker = null; }
      bars(w, ctx, w.y, height);
      w.y -= height;
      start += take;
      if (start < count) { w.newPage(); if (repeatHeader && header) drawRow(header, true, false); }
    }
  };
  w.ensure(lineHeight * (hasHeader ? 2 : 1) + padY * (hasHeader ? 4 : 2));
  if (header) drawRow(header, true, false);
  for (const row of block.rows) drawRow(await layoutRow(row, false), false, hasHeader);
}

async function image(w: Writer, ctx: Context, block: Extract<MdBlock, { kind: "image" }>) {
  let embedded;
  try {
    embedded = block.mime === "image/jpeg" ? await w.doc.embedJpg(block.data) : await w.doc.embedPng(block.data);
  } catch {
    w.skippedImages++;
    return;
  }
  // Treat raster pixels at 96 DPI so small icons do not blow up across the page, while wide photos shrink to fit.
  const naturalWidth = Math.max(1, (embedded.width * 72) / 96);
  const naturalHeight = Math.max(1, (embedded.height * 72) / 96);
  const maxWidth = Math.max(1, ctx.width);
  const maxHeight = Math.max(1, w.top - w.bottom);
  const scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight);
  const drawWidth = Math.max(1, naturalWidth * scale);
  const drawHeight = Math.max(1, naturalHeight * scale);
  w.ensure(drawHeight);
  if (w.marker) { w.marker(w.page, w.y - w.base * 0.9, w.base); w.marker = null; }
  w.page.drawImage(embedded, { x: ctx.left, y: w.y - drawHeight, width: drawWidth, height: drawHeight });
  bars(w, ctx, w.y, drawHeight);
  w.y -= drawHeight;
}

interface Heading { level: number; title: string; page: PDFRef; top: number }

async function render(w: Writer, ctx: Context, blocks: MdBlock[], headings?: Heading[]) {
  const base = w.base;
  for (const [index, block] of blocks.entries()) {
    const space = ctx.tight ? base * 0.25 : base * 0.75;
    switch (block.kind) {
      case "heading": {
        const size = base * HEADING_SCALE[block.level - 1]!;
        if (index > 0 || ctx.depth === 0) gap(w, ctx, size * 0.7);
        w.ensure(size * 1.3 + base * 1.45 * 2);
        const top = w.y;
        const lines = await paragraph(w, ctx, block.inlines, { bold: true, italic: false, size, color: ctx.color }, size * 1.3);
        if (block.level <= 2 && lines.length) {
          w.y -= 3;
          w.page.drawLine({ start: { x: ctx.left, y: w.y }, end: { x: ctx.left + ctx.width, y: w.y }, thickness: 0.75, color: color(RULE) });
        }
        gap(w, ctx, size * 0.4);
        const title = block.inlines.map((run) => run.text).join("").replace(/\s+/g, " ").trim();
        if (headings && title && ctx.depth === 0) headings.push({ level: block.level, title, page: w.page.ref, top: Math.min(top + 4, w.size.height) });
        break;
      }
      case "paragraph":
        await paragraph(w, ctx, block.inlines, { bold: false, italic: false, size: base, color: ctx.color }, base * 1.45);
        gap(w, ctx, space);
        break;
      case "list":
        await list(w, ctx, block);
        gap(w, ctx, space);
        break;
      case "code":
        await code(w, ctx, block.text);
        gap(w, ctx, base * 0.75);
        break;
      case "quote": {
        const dir = w.direction(allText(block.blocks).join("\n"), ctx.dir);
        const quoted = dir === "rtl"
          ? { left: ctx.left, bars: [...ctx.bars, ctx.left + ctx.width - 1.5] }
          : { left: ctx.left + 14, bars: [...ctx.bars, ctx.left + 1.5] };
        await render(w, { ...ctx, ...quoted, width: ctx.width - 14, color: MUTED, tight: false, dir }, block.blocks);
        gap(w, ctx, base * 0.5);
        break;
      }
      case "table":
        await table(w, ctx, block);
        gap(w, ctx, base * 0.75);
        break;
      case "image":
        await image(w, ctx, block);
        gap(w, ctx, space);
        break;
      case "pageBreak":
        if (w.keepPageBreaks && !w.atTop) w.newPage();
        break;
      case "rule":
        w.ensure(base);
        gap(w, ctx, base * 0.4);
        w.page.drawLine({ start: { x: ctx.left, y: w.y }, end: { x: ctx.left + ctx.width, y: w.y }, thickness: 1, color: color(RULE) });
        gap(w, ctx, base * 0.8);
        break;
    }
  }
}

/** Nest headings by level for the bookmark panel. */
function outline(headings: Heading[]): NewOutlineItem[] {
  const root: NewOutlineItem[] = [];
  const stack: { level: number; item: NewOutlineItem }[] = [];
  for (const h of headings) {
    const item: NewOutlineItem = { title: h.title.slice(0, 200), pageRef: h.page, view: [PDFName.of("XYZ"), PDFNumber.of(0), PDFNumber.of(Math.round(h.top)), PDFNull], children: [] };
    while (stack.length && stack[stack.length - 1]!.level >= h.level) stack.pop();
    (stack.length ? stack[stack.length - 1]!.item.children : root).push(item);
    stack.push({ level: h.level, item });
  }
  return root;
}

/** Lay out structured document blocks as a PDF. Throws a PdfError with a message for the reader when it cannot. */
export async function documentToPdf(blocks: MdBlock[], options: MarkdownPdfOptions = {}): Promise<MarkdownPdfResult> {
  const sourceLabel = options.sourceLabel ?? "The Markdown";
  if (!blocks.length) {
    throw new PdfError(sourceLabel === "The Markdown" ? "Add some Markdown first." : "This document has no text or images to convert.");
  }
  const base = Math.min(16, Math.max(8, options.fontSize ?? 11));
  const margin = Math.min(108, Math.max(24, options.margin ?? MARGIN));
  const keepPageBreaks = options.keepPageBreaks ?? true;
  const doc = await PDFDocument.create();
  const rightToLeft = options.rightToLeft ?? false;

  // Find, once per distinct character, what cannot be printed. Letters of unsupported scripts refuse the document;
  // anything else (emoji, symbols) is left out and reported.
  const skip = new Set<string>();
  const unique = new Set<string>();
  for (const text of allText(blocks)) for (const ch of text) if (!/\s/.test(ch)) unique.add(ch);
  for (const ch of unique) {
    try {
      await createTextPainter(doc, ch, { loadFont: options.loadFont, label: sourceLabel, rightToLeft });
    } catch (err) {
      if (!(err instanceof PdfError)) throw err;
      if (/could not be loaded/.test(err.message)) throw err;
      skip.add(ch);
    }
  }
  const unsupported = [...skip].filter((ch) => UNSUPPORTED_SCRIPT.test(ch));
  if (unsupported.length) {
    const scripts = rightToLeft ? "Indic scripts, Thai, Chinese, Japanese and Korean" : "Arabic, Hebrew, Indic scripts, Thai, Chinese, Japanese and Korean";
    if (sourceLabel === "The Markdown") {
      throw new PdfError(`This Markdown has letters the PDF maker cannot print yet (${unsupported.slice(0, 5).join(" ")}). ${scripts} need Markdown to Word, which keeps them as editable text.`);
    }
    throw new PdfError(`${sourceLabel} has letters the PDF maker cannot print yet (${unsupported.slice(0, 5).join(" ")}). ${scripts} are not supported yet.`);
  }

  const size = PAGE_SIZES[options.pageSize ?? "a4"]!;
  const writer = new Writer(doc, size, base, margin, keepPageBreaks, sourceLabel, skip, options.loadFont, rightToLeft);
  const headings: Heading[] = [];
  // Blocks with no strong letter of their own (a list of numbers) follow the document's first strong letter.
  const dir = writer.direction(allText(blocks).join("\n"), "ltr");
  await render(writer, { left: margin, width: writer.width, color: INK, bars: [], tight: false, depth: 0, dir }, blocks, headings);

  const total = writer.pages.length;
  if (options.pageNumbers) {
    const numbers = await Promise.all(writer.pages.map((_, i) => writer.painter(`${i + 1} / ${total}`, { family: "sans", bold: false, italic: false })));
    writer.pages.forEach((page, i) => {
      const painter = numbers[i]!;
      painter.draw(page, { x: (size.width - painter.width(9)) / 2, y: margin / 2, size: 9, color: MUTED });
    });
  }
  if (headings.length) writeOutline(doc, outline(headings));
  const title = options.title?.trim() || documentTitle(blocks);
  if (title) doc.setTitle(title, { showInWindowTitleBar: true });
  doc.setCreator("Toolwright");
  doc.setProducer("Toolwright");
  return { data: await doc.save({ useObjectStreams: true }), pages: total, skipped: [...skip], skippedImages: writer.skippedImages };
}

/** Lay out Markdown as a PDF. Throws a PdfError with a message for the reader when it cannot. */
export async function markdownToPdf(markdown: string, options: MarkdownPdfOptions = {}): Promise<MarkdownPdfResult> {
  const blocks = parseMarkdownDocument(markdown);
  return documentToPdf(blocks, { rightToLeft: true, ...options, sourceLabel: options.sourceLabel ?? "The Markdown" });
}
