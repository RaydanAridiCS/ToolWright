/**
 * Markdown read into a small document model (headings, paragraphs, lists, code, quotes, tables and rules) that the
 * Markdown to PDF and Markdown to Word makers both lay out. Raw HTML is kept as plain text, never as markup, and only
 * web and mail links survive, so nothing in the Markdown can make the finished file run or fetch anything.
 */
import { marked, type Token, type Tokens } from "marked";

export interface MdInline {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  /** Only http, https and mailto links are kept. */
  href?: string;
  /** A forced line break after this run (two spaces or a backslash at the end of a line). */
  br?: boolean;
}

export type MdAlign = "left" | "center" | "right" | null;

export interface MdListItem {
  /** true or false for a task list item ("- [x]"), null for a plain item. */
  checked: boolean | null;
  blocks: MdBlock[];
}

export type MdImageMime = "image/png" | "image/jpeg";

export type MdBlock =
  | { kind: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; inlines: MdInline[] }
  | { kind: "paragraph"; inlines: MdInline[] }
  | { kind: "list"; ordered: boolean; start: number; loose: boolean; items: MdListItem[] }
  | { kind: "code"; text: string; lang: string }
  | { kind: "quote"; blocks: MdBlock[] }
  | { kind: "table"; align: MdAlign[]; header: MdInline[][]; rows: MdInline[][][]; hasHeader?: boolean }
  | { kind: "image"; data: Uint8Array; mime: MdImageMime; alt?: string }
  | { kind: "pageBreak" }
  | { kind: "rule" };

/** Longest Markdown the document makers accept, in characters (about 150 pages of text). */
export const MARKDOWN_DOCUMENT_MAX_CHARS = 400_000;

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00A0", copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", times: "×", divide: "÷", deg: "°", euro: "€", pound: "£", yen: "¥", cent: "¢", sect: "§", para: "¶" };

/** Decode the HTML character references Markdown allows in text (`&amp;`, `&#8212;`, `&#x2014;`). */
export function decodeEntities(text: string): string {
  return text.replace(/&(#\d{1,7}|#x[\da-f]{1,6}|[a-z]{2,8});/gi, (all, body: string) => {
    if (body[0] === "#") {
      const cp = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : all;
    }
    return NAMED[body.toLowerCase()] ?? all;
  });
}

const stripTags = (html: string) => decodeEntities(html.replace(/<!--[\s\S]*?-->/g, "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""));

export function safeHref(href: string): string | undefined {
  const trimmed = href.trim();
  return /^(https?:\/\/|mailto:)/i.test(trimmed) ? trimmed : undefined;
}

type Style = Omit<MdInline, "text" | "br">;

function inlines(tokens: Token[] | undefined, style: Style = {}, out: MdInline[] = []): MdInline[] {
  for (const token of tokens ?? []) {
    switch (token.type) {
      case "strong":
        inlines((token as Tokens.Strong).tokens, { ...style, bold: true }, out);
        break;
      case "em":
        inlines((token as Tokens.Em).tokens, { ...style, italic: true }, out);
        break;
      case "del":
        inlines((token as Tokens.Del).tokens, { ...style, strike: true }, out);
        break;
      case "codespan":
        out.push({ ...style, code: true, text: decodeEntities((token as Tokens.Codespan).text) });
        break;
      case "link": {
        const link = token as Tokens.Link;
        const href = safeHref(link.href);
        inlines(link.tokens, href ? { ...style, href } : style, out);
        break;
      }
      case "image": {
        const alt = (token as Tokens.Image).text.trim();
        out.push({ ...style, italic: true, text: alt ? `[Image: ${alt}]` : "[Image]" });
        break;
      }
      case "br": {
        const last = out[out.length - 1];
        if (last) last.br = true;
        else out.push({ ...style, text: "", br: true });
        break;
      }
      case "html":
        if (!/^<br\s*\/?>$/i.test((token as Tokens.HTML).text.trim())) {
          const text = stripTags((token as Tokens.HTML).text);
          if (text) out.push({ ...style, text });
        } else {
          const last = out[out.length - 1];
          if (last) last.br = true;
        }
        break;
      case "text":
      case "escape": {
        const text = token as Tokens.Text;
        // A list item's text token holds its own inline tokens; a plain text token holds only text.
        if (text.tokens?.length) inlines(text.tokens, style, out);
        else out.push({ ...style, text: decodeEntities(text.text.replace(/[ \t]*\n[ \t]*/g, " ")) });
        break;
      }
      default:
        if ("text" in token && typeof token.text === "string") out.push({ ...style, text: decodeEntities(token.text) });
    }
  }
  return mergeRuns(out);
}

/** Join neighbouring runs of the same style, so layout measures and draws fewer pieces. */
export function mergeRuns(runs: MdInline[]): MdInline[] {
  const out: MdInline[] = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (last && !last.br && last.bold === run.bold && last.italic === run.italic && last.code === run.code && last.strike === run.strike && last.href === run.href) {
      last.text += run.text;
      if (run.br) last.br = true;
    } else if (run.text || run.br) out.push({ ...run });
  }
  return out;
}

function blocks(tokens: Token[], keepTabs = false): MdBlock[] {
  const out: MdBlock[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case "heading": {
        const heading = token as Tokens.Heading;
        out.push({ kind: "heading", level: Math.min(6, Math.max(1, heading.depth)) as 1, inlines: inlines(heading.tokens) });
        break;
      }
      case "paragraph":
        out.push({ kind: "paragraph", inlines: inlines((token as Tokens.Paragraph).tokens) });
        break;
      case "text": {
        // Inside a tight list item, the item's text arrives as a bare text token.
        const text = token as Tokens.Text;
        out.push({ kind: "paragraph", inlines: inlines(text.tokens?.length ? text.tokens : [text]) });
        break;
      }
      case "list": {
        const list = token as Tokens.List;
        const start = typeof list.start === "number" && Number.isFinite(list.start) ? list.start : 1;
        out.push({ kind: "list", ordered: list.ordered, start, loose: list.loose, items: list.items.map((item) => ({ checked: item.task ? !!item.checked : null, blocks: blocks(item.tokens, keepTabs) })) });
        break;
      }
      case "code": {
        const code = token as Tokens.Code;
        out.push({ kind: "code", text: keepTabs ? code.text : code.text.replace(/\t/g, "    "), lang: (code.lang ?? "").trim().split(/\s+/)[0] ?? "" });
        break;
      }
      case "blockquote":
        out.push({ kind: "quote", blocks: blocks((token as Tokens.Blockquote).tokens, keepTabs) });
        break;
      case "table": {
        const table = token as Tokens.Table;
        out.push({
          kind: "table",
          align: table.align.map((a) => a ?? null),
          header: table.header.map((cell) => inlines(cell.tokens)),
          rows: table.rows.map((row) => table.header.map((_, i) => inlines(row[i]?.tokens))),
        });
        break;
      }
      case "hr":
        out.push({ kind: "rule" });
        break;
      case "html": {
        const text = stripTags((token as Tokens.HTML).text).trim();
        if (text) for (const part of text.split(/\n\s*\n/)) out.push({ kind: "paragraph", inlines: [{ text: part.replace(/\s*\n\s*/g, " ") }] });
        break;
      }
      default:
        break;
    }
  }
  return out.filter((block) => block.kind !== "paragraph" || block.inlines.some((run) => run.text.trim()));
}

/**
 * Read GitHub-flavored Markdown into blocks. Throws when the text is longer than the makers accept. Tabs in code become
 * four spaces for page layout, unless `keepTabs` asks for the code exactly as written.
 */
export function parseMarkdownDocument(markdown: string, options: { keepTabs?: boolean } = {}): MdBlock[] {
  if (markdown.length > MARKDOWN_DOCUMENT_MAX_CHARS) throw new Error(`This Markdown is too long for one document (over ${MARKDOWN_DOCUMENT_MAX_CHARS.toLocaleString("en-US")} characters). Split it into parts.`);
  return blocks(marked.lexer(markdown.replace(/\r\n?/g, "\n"), { gfm: true }), options.keepTabs);
}

/** The plain text of some runs. */
export const inlineText = (runs: MdInline[]) => runs.map((run) => run.text + (run.br ? "\n" : "")).join("");

/** The text of the first level-1 heading, or of the first heading of any level, for the document's title. */
export function documentTitle(doc: MdBlock[]): string | undefined {
  const headings = doc.filter((block): block is Extract<MdBlock, { kind: "heading" }> => block.kind === "heading");
  const first = headings.find((h) => h.level === 1) ?? headings[0];
  const text = first ? inlineText(first.inlines).replace(/\s+/g, " ").trim() : "";
  return text ? text.slice(0, 200) : undefined;
}

export interface MdDocumentStats { headings: number; paragraphs: number; lists: number; tables: number; codeBlocks: number; words: number }

/** Count what a document holds, for the summary shown after a conversion. */
export function documentStats(doc: MdBlock[]): MdDocumentStats {
  const stats: MdDocumentStats = { headings: 0, paragraphs: 0, lists: 0, tables: 0, codeBlocks: 0, words: 0 };
  const words = (text: string) => (stats.words += text.split(/\s+/u).filter(Boolean).length);
  const walk = (list: MdBlock[]) => {
    for (const block of list) {
      if (block.kind === "heading") {
        stats.headings++;
        words(inlineText(block.inlines));
      } else if (block.kind === "paragraph") {
        stats.paragraphs++;
        words(inlineText(block.inlines));
      } else if (block.kind === "list") {
        stats.lists++;
        block.items.forEach((item) => walk(item.blocks));
      } else if (block.kind === "code") {
        stats.codeBlocks++;
        words(block.text);
      } else if (block.kind === "quote") walk(block.blocks);
      else if (block.kind === "table") {
        stats.tables++;
        [block.header, ...block.rows].forEach((row) => row.forEach((cell) => words(inlineText(cell))));
      }
    }
  };
  walk(doc);
  return stats;
}
