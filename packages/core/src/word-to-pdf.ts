/**
 * Pure TypeScript helpers for Word (.docx) to PDF conversion: parses the clean HTML that Mammoth produces
 * (with embedded PNG/JPEG images and page-break markers) into structured document blocks for `documentToPdf`.
 * Runs without the DOM or network, so it works inside Web Workers and Node unit tests.
 */
import { decodeEntities, safeHref, type MdAlign, type MdBlock, type MdImageMime, type MdInline, type MdListItem } from "./markdown-document";

export type WordPdfMarginPreset = "narrow" | "normal" | "wide";

/** Margin presets in PDF points (1 inch = 72 pt). */
export const WORD_PDF_MARGINS: Record<WordPdfMarginPreset, number> = {
  narrow: 36,
  normal: 56,
  wide: 72,
};

export const WORD_PDF_MAX_FILES = 25;
export const WORD_PDF_MAX_IMAGES = 100;
export const WORD_PDF_MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const WORD_PDF_MAX_HTML_CHARS = 5_000_000;
export const WORD_PDF_MAX_DEPTH = 64;
export const WORD_PDF_PAGE_BREAK_CLASS = "tw-page-break";

/** Mammoth style map shared between the Word reader and this parser. */
export const WORD_PDF_STYLE_MAP: readonly string[] = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  `br[type='page'] => hr.${WORD_PDF_PAGE_BREAK_CLASS}:fresh`,
];

export interface WordImageData {
  data: Uint8Array;
  mime: MdImageMime;
  alt?: string;
}

export interface ParsedWordHtml {
  blocks: MdBlock[];
  imageCount: number;
  skippedImages: number;
  pageBreaks: number;
}

/** Turn `Report.docx` into `Report.pdf`, preserving a readable fallback when the name is empty. */
export function wordPdfFilename(inputName: string): string {
  const cleaned = inputName.trim().replace(/^.*[/\\]/, "");
  const stem = cleaned.replace(/\.(docx|doc)$/i, "").trim();
  return `${stem || "document"}.pdf`;
}

export function isWordPdfMarginPreset(value: string): value is WordPdfMarginPreset {
  return value === "narrow" || value === "normal" || value === "wide";
}

/* ----------------------------------------------------------------------------------------------- */
/* Lightweight pure-TS HTML parser for Mammoth output (iterative, depth-capped, DOM-free)          */
/* ----------------------------------------------------------------------------------------------- */

interface HtmlElement {
  type: "element";
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}
interface HtmlText {
  type: "text";
  text: string;
}
type HtmlNode = HtmlElement | HtmlText;

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const SKIP_TAGS = new Set(["script", "style", "noscript", "template", "iframe", "object", "embed", "svg", "math", "head", "title"]);
const BLOCK_TAGS = new Set([
  "address", "article", "aside", "blockquote", "dd", "div", "dl", "dt", "figcaption", "figure", "footer",
  "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "p", "pre", "section", "table", "ul",
]);

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = Object.create(null);
  const re = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw)) !== null) {
    const key = match[1]!.toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = decodeEntities(val);
  }
  return attrs;
}

function parseHtmlTree(html: string): HtmlElement {
  const root: HtmlElement = { type: "element", tag: "root", attrs: Object.create(null), children: [] };
  const stack: HtmlElement[] = [root];
  const len = html.length;
  let pos = 0;

  while (pos < len) {
    const lt = html.indexOf("<", pos);
    if (lt === -1) {
      const text = html.slice(pos);
      if (text) stack[stack.length - 1]!.children.push({ type: "text", text: decodeEntities(text) });
      break;
    }
    if (lt > pos) {
      stack[stack.length - 1]!.children.push({ type: "text", text: decodeEntities(html.slice(pos, lt)) });
    }

    // HTML comment
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      pos = end === -1 ? len : end + 3;
      continue;
    }
    // DOCTYPE or processing instruction
    if (html[lt + 1] === "!" || html[lt + 1] === "?") {
      const end = html.indexOf(">", lt + 2);
      pos = end === -1 ? len : end + 1;
      continue;
    }

    // Find tag end outside quoted attribute values
    let gt = lt + 1;
    let quote: string | null = null;
    while (gt < len) {
      const ch = html[gt]!;
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        break;
      }
      gt++;
    }
    if (gt >= len) {
      // Unclosed `<`, treat as literal text
      stack[stack.length - 1]!.children.push({ type: "text", text: decodeEntities(html.slice(lt)) });
      break;
    }

    const inside = html.slice(lt + 1, gt).trim();
    pos = gt + 1;
    if (!inside) continue;

    // Closing tag
    if (inside[0] === "/") {
      const closeTag = inside.slice(1).trim().split(/\s+/)[0]?.toLowerCase() ?? "";
      if (!closeTag) continue;
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i]!.tag === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const selfClosing = inside.endsWith("/");
    const cleanInside = selfClosing ? inside.slice(0, -1).trim() : inside;
    const spaceIdx = cleanInside.search(/\s/);
    const tagName = (spaceIdx === -1 ? cleanInside : cleanInside.slice(0, spaceIdx)).toLowerCase();
    if (!/^[a-z][a-z0-9:-]*$/.test(tagName)) continue;

    const attrStr = spaceIdx === -1 ? "" : cleanInside.slice(spaceIdx + 1);
    const el: HtmlElement = { type: "element", tag: tagName, attrs: attrStr ? parseAttrs(attrStr) : Object.create(null), children: [] };

    // Auto-close matching list items or table cells if an unclosed one is open at top of stack
    if (tagName === "li" && stack[stack.length - 1]!.tag === "li") stack.pop();
    if ((tagName === "td" || tagName === "th") && (stack[stack.length - 1]!.tag === "td" || stack[stack.length - 1]!.tag === "th")) stack.pop();
    if (tagName === "tr" && stack[stack.length - 1]!.tag === "tr") stack.pop();

    stack[stack.length - 1]!.children.push(el);

    if (SKIP_TAGS.has(tagName) && !selfClosing) {
      // Fast-forward to matching closing tag without indexing raw script/style contents
      const closeRe = new RegExp(`</${tagName}\\s*>`, "ig");
      closeRe.lastIndex = pos;
      const closeMatch = closeRe.exec(html);
      pos = closeMatch ? closeMatch.index + closeMatch[0].length : len;
      continue;
    }

    if (!selfClosing && !VOID_TAGS.has(tagName)) {
      if (stack.length >= WORD_PDF_MAX_DEPTH) {
        throw new Error(`This document is nested too deeply (over ${WORD_PDF_MAX_DEPTH} levels) to convert.`);
      }
      stack.push(el);
    }
  }

  return root;
}

/* ----------------------------------------------------------------------------------------------- */
/* Tree -> MdBlock[] conversion                                                                    */
/* ----------------------------------------------------------------------------------------------- */

type InlineStyle = Omit<MdInline, "text" | "br">;

interface ParseState {
  images: ReadonlyMap<string, WordImageData>;
  imageCount: number;
  skippedImages: number;
  pageBreaks: number;
}

function isPageBreakElement(el: HtmlElement): boolean {
  const cls = el.attrs.class ?? "";
  return cls.split(/\s+/).includes(WORD_PDF_PAGE_BREAK_CLASS);
}

function mergeInlines(runs: MdInline[]): MdInline[] {
  const out: MdInline[] = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (
      last &&
      !last.br &&
      last.bold === run.bold &&
      last.italic === run.italic &&
      last.code === run.code &&
      last.strike === run.strike &&
      last.href === run.href
    ) {
      last.text += run.text;
      if (run.br) last.br = true;
    } else if (run.text || run.br) {
      out.push({ ...run });
    }
  }
  return out;
}

function trimInlines(runs: MdInline[]): MdInline[] {
  const merged = mergeInlines(runs);
  while (merged.length > 0 && !merged[0]!.br && !merged[0]!.text.trim()) merged.shift();
  while (merged.length > 0 && !merged[merged.length - 1]!.br && !merged[merged.length - 1]!.text.trim()) merged.pop();
  if (merged.length > 0) merged[0] = { ...merged[0]!, text: merged[0]!.text.replace(/^[ \t\n]+/, "") };
  if (merged.length > 0) {
    const last = merged[merged.length - 1]!;
    merged[merged.length - 1] = { ...last, text: last.text.replace(/[ \t\n]+$/, "") };
  }
  return merged.filter((r) => r.text.length > 0 || r.br);
}

function textContent(node: HtmlNode): string {
  if (node.type === "text") return node.text;
  if (SKIP_TAGS.has(node.tag)) return "";
  if (node.tag === "br") return "\n";
  return node.children.map(textContent).join("");
}

/**
 * Collect inline runs from `nodes`, splitting out any embedded `<img>` or page-break `<hr>` into
 * standalone blocks so surrounding paragraph text stays in reading order.
 */
function collectInlineSegments(
  nodes: HtmlNode[],
  style: InlineStyle,
  state: ParseState,
  onFlushText: (runs: MdInline[]) => void,
  onBlock: (block: MdBlock) => void,
): void {
  let runs: MdInline[] = [];

  const flush = () => {
    const trimmed = trimInlines(runs);
    if (trimmed.length > 0) onFlushText(trimmed);
    runs = [];
  };

  const walk = (list: HtmlNode[], currentStyle: InlineStyle) => {
    for (const node of list) {
      if (node.type === "text") {
        const normalized = currentStyle.code ? node.text : node.text.replace(/[ \t\r\n]+/g, " ");
        if (normalized) runs.push({ ...currentStyle, text: normalized });
        continue;
      }
      const tag = node.tag;
      if (SKIP_TAGS.has(tag)) continue;

      if (tag === "br") {
        const last = runs[runs.length - 1];
        if (last) last.br = true;
        else runs.push({ ...currentStyle, text: "", br: true });
        continue;
      }
      if (tag === "hr" && isPageBreakElement(node)) {
        flush();
        state.pageBreaks++;
        onBlock({ kind: "pageBreak" });
        continue;
      }
      if (tag === "hr") {
        flush();
        onBlock({ kind: "rule" });
        continue;
      }
      if (tag === "img") {
        flush();
        const src = node.attrs.src ?? "";
        const img = src ? state.images.get(src) : undefined;
        if (img && img.data.byteLength > 0) {
          state.imageCount++;
          onBlock({ kind: "image", data: img.data, mime: img.mime, alt: img.alt || node.attrs.alt || undefined });
        } else {
          state.skippedImages++;
        }
        continue;
      }
      if (tag === "strong" || tag === "b") {
        walk(node.children, { ...currentStyle, bold: true });
      } else if (tag === "em" || tag === "i") {
        walk(node.children, { ...currentStyle, italic: true });
      } else if (tag === "s" || tag === "del" || tag === "strike") {
        walk(node.children, { ...currentStyle, strike: true });
      } else if (tag === "code" || tag === "kbd" || tag === "samp") {
        walk(node.children, { ...currentStyle, code: true });
      } else if (tag === "a") {
        const href = node.attrs.href ? safeHref(node.attrs.href) : undefined;
        walk(node.children, href ? { ...currentStyle, href } : currentStyle);
      } else if (BLOCK_TAGS.has(tag)) {
        flush();
        for (const block of convertElement(node, state)) onBlock(block);
      } else {
        walk(node.children, currentStyle);
      }
    }
  };

  walk(nodes, style);
  flush();
}

function collectCellInlines(nodes: HtmlNode[], style: InlineStyle, state: ParseState): MdInline[] {
  const runs: MdInline[] = [];
  const walk = (list: HtmlNode[], currentStyle: InlineStyle, firstBlock: { value: boolean }) => {
    for (const node of list) {
      if (node.type === "text") {
        const normalized = currentStyle.code ? node.text : node.text.replace(/[ \t\r\n]+/g, " ");
        if (normalized) runs.push({ ...currentStyle, text: normalized });
        continue;
      }
      const tag = node.tag;
      if (SKIP_TAGS.has(tag)) continue;
      if (tag === "br") {
        const last = runs[runs.length - 1];
        if (last) last.br = true;
        else runs.push({ ...currentStyle, text: "", br: true });
        continue;
      }
      if (tag === "img") {
        const alt = node.attrs.alt?.trim();
        state.skippedImages++;
        if (alt) runs.push({ ...currentStyle, italic: true, text: `[Image: ${alt}]` });
        continue;
      }
      if (tag === "p" || tag === "div" || tag === "li") {
        if (!firstBlock.value && runs.length > 0) {
          const last = runs[runs.length - 1];
          if (last) last.br = true;
        }
        firstBlock.value = false;
        walk(node.children, currentStyle, { value: true });
        continue;
      }
      if (tag === "strong" || tag === "b") walk(node.children, { ...currentStyle, bold: true }, firstBlock);
      else if (tag === "em" || tag === "i") walk(node.children, { ...currentStyle, italic: true }, firstBlock);
      else if (tag === "s" || tag === "del" || tag === "strike") walk(node.children, { ...currentStyle, strike: true }, firstBlock);
      else if (tag === "code" || tag === "kbd" || tag === "samp") walk(node.children, { ...currentStyle, code: true }, firstBlock);
      else if (tag === "a") {
        const href = node.attrs.href ? safeHref(node.attrs.href) : undefined;
        walk(node.children, href ? { ...currentStyle, href } : currentStyle, firstBlock);
      } else {
        walk(node.children, currentStyle, firstBlock);
      }
    }
  };
  walk(nodes, style, { value: true });
  return trimInlines(runs);
}

function convertTable(tableEl: HtmlElement, state: ParseState): MdBlock | null {
  interface ParsedRow {
    cells: MdInline[][];
    inThead: boolean;
    allTh: boolean;
    allBold: boolean;
  }

  const parsedRows: ParsedRow[] = [];

  const collectRows = (el: HtmlElement, inThead: boolean) => {
    for (const child of el.children) {
      if (child.type !== "element") continue;
      if (child.tag === "thead") collectRows(child, true);
      else if (child.tag === "tbody" || child.tag === "tfoot") collectRows(child, false);
      else if (child.tag === "tr") {
        const cells: MdInline[][] = [];
        let allTh = true;
        let allBold = true;
        let anyText = false;
        for (const cellNode of child.children) {
          if (cellNode.type !== "element" || (cellNode.tag !== "td" && cellNode.tag !== "th")) continue;
          if (cellNode.tag !== "th") allTh = false;
          const inlines = collectCellInlines(cellNode.children, {}, state);
          if (inlines.length > 0) {
            anyText = true;
            if (!inlines.every((run) => run.bold || !run.text.trim())) allBold = false;
          }
          const span = Math.min(20, Math.max(1, Number.parseInt(cellNode.attrs.colspan ?? "1", 10) || 1));
          cells.push(inlines);
          for (let s = 1; s < span; s++) cells.push([]);
        }
        if (cells.length > 0) parsedRows.push({ cells, inThead, allTh: allTh && cells.length > 0, allBold: allBold && anyText });
      }
    }
  };

  collectRows(tableEl, false);
  if (!parsedRows.length) return null;

  const colCount = Math.max(...parsedRows.map((r) => r.cells.length));
  if (colCount === 0) return null;

  const normalizeRow = (cells: MdInline[][]): MdInline[][] => {
    const out = cells.slice(0, colCount);
    while (out.length < colCount) out.push([]);
    return out;
  };

  const first = parsedRows[0]!;
  const hasHeader = first.inThead || first.allTh || (parsedRows.length >= 2 && first.allBold);
  const align: MdAlign[] = new Array<MdAlign>(colCount).fill(null);

  if (hasHeader) {
    return {
      kind: "table",
      align,
      header: normalizeRow(first.cells),
      rows: parsedRows.slice(1).map((r) => normalizeRow(r.cells)),
      hasHeader: true,
    };
  }
  return {
    kind: "table",
    align,
    header: [],
    rows: parsedRows.map((r) => normalizeRow(r.cells)),
    hasHeader: false,
  };
}

function convertList(listEl: HtmlElement, state: ParseState): MdBlock | null {
  const ordered = listEl.tag === "ol";
  const parsedStart = Number.parseInt(listEl.attrs.start ?? "1", 10);
  const start = Number.isFinite(parsedStart) && parsedStart >= 0 ? parsedStart : 1;
  const items: MdListItem[] = [];

  for (const child of listEl.children) {
    if (child.type !== "element") continue;
    if (child.tag === "li") {
      const blocks = convertChildren(child.children, state);
      items.push({ checked: null, blocks });
    } else if (child.tag === "ul" || child.tag === "ol") {
      const nested = convertList(child, state);
      if (nested && items.length > 0) items[items.length - 1]!.blocks.push(nested);
    }
  }

  if (!items.length) return null;
  return { kind: "list", ordered, start, loose: false, items };
}

function convertElement(el: HtmlElement, state: ParseState): MdBlock[] {
  const tag = el.tag;
  if (SKIP_TAGS.has(tag)) return [];

  if (tag === "hr") {
    if (isPageBreakElement(el)) {
      state.pageBreaks++;
      return [{ kind: "pageBreak" }];
    }
    return [{ kind: "rule" }];
  }

  if (tag === "img") {
    const src = el.attrs.src ?? "";
    const img = src ? state.images.get(src) : undefined;
    if (img && img.data.byteLength > 0) {
      state.imageCount++;
      return [{ kind: "image", data: img.data, mime: img.mime, alt: img.alt || el.attrs.alt || undefined }];
    }
    state.skippedImages++;
    return [];
  }

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1]) as 1 | 2 | 3 | 4 | 5 | 6;
    const out: MdBlock[] = [];
    collectInlineSegments(
      el.children,
      {},
      state,
      (inlines) => out.push({ kind: "heading", level, inlines }),
      (block) => out.push(block),
    );
    return out;
  }

  if (tag === "p") {
    const out: MdBlock[] = [];
    collectInlineSegments(
      el.children,
      {},
      state,
      (inlines) => out.push({ kind: "paragraph", inlines }),
      (block) => out.push(block),
    );
    return out;
  }

  if (tag === "ul" || tag === "ol") {
    const block = convertList(el, state);
    return block ? [block] : [];
  }

  if (tag === "table") {
    const block = convertTable(el, state);
    return block ? [block] : [];
  }

  if (tag === "blockquote") {
    const inner = convertChildren(el.children, state);
    return inner.length ? [{ kind: "quote", blocks: inner }] : [];
  }

  if (tag === "pre") {
    const codeText = textContent(el).replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
    if (!codeText.trim()) return [];
    return [{ kind: "code", text: codeText, lang: "" }];
  }

  if (tag === "div" && isPageBreakElement(el)) {
    state.pageBreaks++;
    return [{ kind: "pageBreak" }];
  }

  return convertChildren(el.children, state);
}

function convertChildren(nodes: HtmlNode[], state: ParseState): MdBlock[] {
  const out: MdBlock[] = [];
  let pendingInline: HtmlNode[] = [];

  const flushInline = () => {
    if (!pendingInline.length) return;
    collectInlineSegments(
      pendingInline,
      {},
      state,
      (inlines) => out.push({ kind: "paragraph", inlines }),
      (block) => out.push(block),
    );
    pendingInline = [];
  };

  for (const node of nodes) {
    if (node.type === "element" && (BLOCK_TAGS.has(node.tag) || node.tag === "img")) {
      flushInline();
      out.push(...convertElement(node, state));
    } else {
      pendingInline.push(node);
    }
  }
  flushInline();
  return out;
}

/**
 * Parse Mammoth HTML (and its extracted embedded images) into structured blocks ready for `documentToPdf`.
 */
export function parseWordHtmlToBlocks(
  html: string,
  images: ReadonlyMap<string, WordImageData> = new Map(),
): ParsedWordHtml {
  if (html.length > WORD_PDF_MAX_HTML_CHARS) {
    throw new Error(`This Word document is too large to lay out in one PDF (over ${WORD_PDF_MAX_HTML_CHARS.toLocaleString("en-US")} characters of content). Split it into smaller documents.`);
  }
  if (!html.trim()) {
    return { blocks: [], imageCount: 0, skippedImages: 0, pageBreaks: 0 };
  }
  const tree = parseHtmlTree(html);
  const state: ParseState = { images, imageCount: 0, skippedImages: 0, pageBreaks: 0 };
  const blocks = convertChildren(tree.children, state);
  return {
    blocks,
    imageCount: state.imageCount,
    skippedImages: state.skippedImages,
    pageBreaks: state.pageBreaks,
  };
}
