import { cellText, layoutWordPage, paragraphSpans, type WordCell, type WordPage, type WordRow, type WordSpan } from "./word-layout";

/**
 * Turns the positioned text of PDF pages (from `readWordPages`, or OCR) into GitHub-flavored Markdown.
 * It reuses the PDF to Word layout: font size gives headings, bullets and numbers give lists, aligned cells give tables.
 * Pure: no DOM, no PDF.js.
 */

export interface PdfMarkdownOptions {
  /** Turn runs of aligned cells into Markdown tables. */
  detectTables: boolean;
  /** Drop lines that repeat at the top or bottom of most pages (running headers, footers, page numbers). */
  removeRepeated: boolean;
  /** Put an HTML comment such as `<!-- page 2 -->` before each page, so an AI can cite pages. */
  markPages: boolean;
}

export interface PdfMarkdownStats {
  pages: number;
  headings: number;
  paragraphs: number;
  listItems: number;
  tables: number;
  removedLines: number;
}

export const DEFAULT_PDF_MARKDOWN_OPTIONS: PdfMarkdownOptions = { detectTables: true, removeRepeated: true, markPages: false };

const NUMBERED = /^(\d{1,3})[.)]\s+/;
const PAGE_NUMBER = /^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i;

/** Escapes characters that would change the meaning of plain text in Markdown, without cluttering ordinary prose. */
export function escapeMarkdown(text: string): string {
  return text
    .replace(/([\\`*[\]])/g, "\\$1")
    .replace(/(^|[^\p{L}\p{N}])_|_(?=[^\p{L}\p{N}]|$)/gu, (match) => match.replace("_", "\\_"))
    .replace(/<(?=[A-Za-z/!?])/g, "\\<");
}

/** Escapes a line start that Markdown would read as a heading, quote, list item or rule. */
function escapeLineStart(text: string): string {
  if (/^\d{1,9}[.)]\s/.test(text)) return text.replace(/^(\d{1,9})([.)])/, "$1\\$2");
  return text.replace(/^(#{1,6}(?=\s|$)|>|[-+](?=\s)|={3,}|-{3,})/, "\\$1");
}

/** Removes the first `count` characters of the spans' joined text, after any leading whitespace. */
function dropLeading(spans: WordSpan[], count: number): WordSpan[] {
  const out = spans.map((span) => ({ ...span }));
  let left = count;
  for (const span of out) {
    if (left <= 0) break;
    const lead = left === count ? span.text.length - span.text.trimStart().length : 0;
    const take = Math.min(left, span.text.length - lead);
    span.text = span.text.slice(0, lead) + span.text.slice(lead + take);
    left -= take;
  }
  return out;
}

type Style = "plain" | "bold" | "italic" | "bolditalic" | "code";
const styleOf = (span: WordSpan): Style => (span.family === "mono" ? "code" : span.bold && span.italic ? "bolditalic" : span.bold ? "bold" : span.italic ? "italic" : "plain");

/** Inline Markdown for a run of spans: emphasis is merged across neighbouring spans and kept off surrounding spaces. */
export function spansToMarkdown(spans: readonly WordSpan[]): string {
  const runs: { style: Style; text: string }[] = [];
  for (const span of spans) {
    if (!span.text) continue;
    const style = span.text.trim() ? styleOf(span) : runs.at(-1)?.style ?? "plain";
    const last = runs.at(-1);
    if (last && last.style === style) last.text += span.text;
    else runs.push({ style, text: span.text });
  }
  return runs.map(({ style, text }) => {
    const lead = text.match(/^\s*/)![0], trail = text.slice(lead.length).match(/\s*$/)![0];
    const core = text.slice(lead.length, text.length - trail.length);
    if (!core) return text;
    if (style === "code") {
      const fence = core.includes("`") ? "``" : "`";
      return `${lead}${fence}${fence === "``" ? ` ${core} ` : core}${fence}${trail}`;
    }
    const marker = style === "bold" ? "**" : style === "italic" ? "*" : style === "bolditalic" ? "***" : "";
    return `${lead}${marker}${escapeMarkdown(core)}${marker}${trail}`;
  }).join("").replace(/\s+/g, " ").trim();
}

const plainText = (cells: WordCell[]) => paragraphSpans(cells).map((span) => span.text).join("").replace(/\s+/g, " ").trim();
const tableCell = (cell: WordCell) => spansToMarkdown(cell.spans).replace(/\|/g, "\\|");

function tableToMarkdown(rows: WordRow[]): string {
  const columns = Math.max(...rows.map((row) => row.cells.length));
  const lines = rows.map((row) => {
    const cells = [...row.cells].sort((a, b) => a.left - b.left).map(tableCell);
    while (cells.length < columns) cells.push("");
    return `| ${cells.join(" | ")} |`;
  });
  lines.splice(1, 0, `|${" --- |".repeat(columns)}`);
  return lines.join("\n");
}

/** Normalised text of a row, with digits folded, so "Page 3" and "Page 4" count as the same footer. */
const rowKey = (row: WordRow) => row.cells.map(cellText).join(" ").replace(/\s+/g, " ").trim().toLowerCase().replace(/\d+/g, "#");

/**
 * Removes running headers and footers: a line in the top or bottom margin whose text (digits aside) appears there on at
 * least 60% of pages, and lone page numbers in those margins. Needs 3+ pages.
 */
export function removeRepeatedRows(pages: readonly WordPage[]): { pages: WordPage[]; removed: number } {
  if (pages.length < 3) return { pages: [...pages], removed: 0 };
  // The first or last two lines, and only when they sit in the top or bottom 12% of the page.
  const edges = (page: WordPage) => [...new Set([0, 1, page.rows.length - 2, page.rows.length - 1])].filter((index) => {
    const row = page.rows[index];
    return row !== undefined && (row.baseline <= page.height * 0.12 || row.top >= page.height * 0.88);
  });
  const seen = new Map<string, number>();
  for (const page of pages) for (const key of new Set(edges(page).map((index) => rowKey(page.rows[index]!)))) seen.set(key, (seen.get(key) ?? 0) + 1);
  const pagesWithText = pages.filter((page) => page.rows.length).length;
  let removed = 0;
  const cleaned = pages.map((page) => {
    const drop = new Set(edges(page).filter((index) => {
      const row = page.rows[index]!, key = rowKey(row);
      const lone = (index === 0 || index === page.rows.length - 1) && PAGE_NUMBER.test(row.cells.map(cellText).join(" ").trim());
      return key && (lone || (seen.get(key) ?? 0) >= Math.max(3, Math.ceil(pagesWithText * 0.6)));
    }));
    removed += drop.size;
    return { ...page, rows: page.rows.filter((_, index) => !drop.has(index)) };
  });
  return { pages: cleaned, removed };
}

/** Markdown blocks for one page, in reading order. */
export function pageToMarkdown(page: WordPage, detectTables: boolean, stats: PdfMarkdownStats): string[] {
  const blocks: string[] = [];
  for (const block of layoutWordPage({ ...page, images: [] }, detectTables)) {
    if (block.kind === "table") { blocks.push(tableToMarkdown(block.rows)); stats.tables++; continue; }
    if (block.kind !== "paragraph") continue;
    const text = plainText(block.cells);
    if (!text) continue;
    const spans = block.cells.flatMap((cell) => cell.spans).filter((span) => span.text.trim());
    if (spans.length && spans.every((span) => span.family === "mono") && block.cells.length > 1) {
      blocks.push(["```", ...block.cells.map((cell) => cellText(cell).trimEnd()), "```"].join("\n")); stats.paragraphs++; continue;
    }
    const boldLine = !block.heading && !block.bullet && block.cells.length === 1 && text.length <= 80 && !/[.,;:]$/.test(text) && spans.every((span) => span.bold);
    if (block.heading || boldLine) {
      blocks.push(`${"#".repeat(block.heading ?? 3)} ${escapeMarkdown(text)}`); stats.headings++; continue;
    }
    const body = paragraphSpans(block.cells, block.bullet);
    const numbered = block.bullet ? null : body.map((span) => span.text).join("").trimStart().match(NUMBERED);
    if (block.bullet) { blocks.push(`- ${spansToMarkdown(body)}`); stats.listItems++; }
    else if (numbered) { blocks.push(`${numbered[1]}. ${spansToMarkdown(dropLeading(body, numbered[0].length))}`); stats.listItems++; }
    else { blocks.push(escapeLineStart(spansToMarkdown(body))); stats.paragraphs++; }
  }
  return blocks;
}

/** Joins blocks: list items stay together, everything else is separated by a blank line. */
function joinBlocks(blocks: readonly string[]): string {
  const isItem = (block: string) => /^(- |\d{1,3}\. )/.test(block);
  return blocks.reduce((out, block, index) => (index === 0 ? block : `${out}${isItem(block) && isItem(blocks[index - 1]!) ? "\n" : "\n\n"}${block}`), "");
}

export function pdfToMarkdown(pages: readonly WordPage[], options: Partial<PdfMarkdownOptions> = {}): { markdown: string; stats: PdfMarkdownStats } {
  const settings = { ...DEFAULT_PDF_MARKDOWN_OPTIONS, ...options };
  const stats: PdfMarkdownStats = { pages: pages.length, headings: 0, paragraphs: 0, listItems: 0, tables: 0, removedLines: 0 };
  const cleaned = settings.removeRepeated ? removeRepeatedRows(pages) : { pages: [...pages], removed: 0 };
  stats.removedLines = cleaned.removed;
  const parts: string[] = [];
  cleaned.pages.forEach((page, index) => {
    const blocks = pageToMarkdown(page, settings.detectTables, stats);
    if (settings.markPages) parts.push(`<!-- page ${index + 1} -->`);
    if (blocks.length) parts.push(joinBlocks(blocks));
  });
  return { markdown: parts.length ? `${parts.join("\n\n")}\n` : "", stats };
}
