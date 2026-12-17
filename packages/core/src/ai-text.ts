/**
 * An AI answer made ready for a document or an email: Markdown is read into blocks, the marks nobody wants in a letter
 * (citation numbers, emoji, tracking tags) are taken out and counted, and the result is written as HTML for a rich-text
 * paste or as plain text without any marks. Code is never changed.
 */
import { cleanHiddenCharacters } from "./hidden-character-finder";
import { inlineText, mergeRuns, parseMarkdownDocument, type MdBlock, type MdInline } from "./markdown-document";
import { rtlScriptOf } from "./rtl-script";
import { stripTracking } from "./url";

export interface AiTextOptions {
  /** Take out citation marks such as 【4†source】 and [1]. */
  citations: boolean;
  emoji: boolean;
  /** Headings become a bold line. */
  boldHeadings: boolean;
  /** Curly quotation marks become straight ones. */
  straightQuotes: boolean;
  /** Unusual spaces become normal ones and invisible characters go. */
  normalSpaces: boolean;
  /** Take utm_source and similar tags out of link addresses. */
  cleanLinks: boolean;
}

export const AI_TEXT_DEFAULTS: AiTextOptions = { citations: true, emoji: false, boldHeadings: false, straightQuotes: false, normalSpaces: true, cleanLinks: true };

export type AiTextChange = keyof AiTextOptions;

export interface AiTextRemoved {
  kind: AiTextChange;
  count: number;
  /** Up to six different ones, as they stood in the text. */
  examples: string[];
}

export interface AiText {
  blocks: MdBlock[];
  removed: AiTextRemoved[];
}

/** Marks that can only be a citation, wherever they stand. */
const CITATION_CODES =
  /【[^【】]{0,80}】|:contentReference\[oaicite:\d+\](?:\{index=\d+\})?|\uE200[^\uE200\uE201]{0,200}\uE201|\b(?:file)?cite(?:turn\d+[a-z]+\d+)+|\[cite_(?:start|end)\]|\[cite:\s?[\d,\s]{1,60}\]/g;
/** Numbers in square brackets: [1], [2, 3], [4-6], [^1]. */
const CITATION_NUMBERS = /\[\^?\d{1,3}(?:\s?[,–-]\s?\d{1,3}){0,9}\]/g;
/** A link whose whole text is a citation number. */
const NUMBER_LINK = /^\s*\[?\^?\d{1,3}\]?\s*$/;

/**
 * Emoji, with their joiners, skin tones and flags. A sign that is normally text ("©", "↔") counts only when it is asked
 * for in colour, apart from the picture-like blocks of signs (2600 to 27BF).
 */
const EMOJI =
  /(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|(?![\u2600-\u27BF]\uFE0E)(?=[\u2600-\u27BF])\p{Extended_Pictographic})(?:\uFE0F|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}])*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*)/gu;

/** Stands where something was taken out, until the spaces around it are put right. */
const GAP = "\uFFFF";

export function cleanAiText(markdown: string, options: Partial<AiTextOptions> = {}): AiText {
  const o = { ...AI_TEXT_DEFAULTS, ...options };
  const found = new Map<AiTextChange, AiTextRemoved>();
  const note = (kind: AiTextChange, example = "") => {
    const entry = found.get(kind) ?? { kind, count: 0, examples: [] };
    entry.count++;
    if (example && entry.examples.length < 6 && !entry.examples.includes(example)) entry.examples.push(example);
    found.set(kind, entry);
  };

  const runs = (input: MdInline[], place: "text" | "cell" | "item" = "text"): MdInline[] => {
    const whole = inlineText(input);
    // "[1] Smith, 2020" is an entry in a list of sources: there the number is the content.
    const isSource = /^\s*\[\^?\d{1,3}\]:?\s+\S/.test(whole);
    // A cell that holds nothing but ✅ or ❌ would lose its answer.
    const keepEmoji = place === "cell" && whole.replace(EMOJI, "").trim() === "";
    const out = input.map((run): MdInline => {
      const next = { ...run };
      if (next.href) {
        if (o.citations && !isSource && NUMBER_LINK.test(next.text)) {
          note("citations", next.text.trim());
          return { text: GAP, ...(next.br ? { br: true } : {}) };
        }
        if (o.cleanLinks) {
          const clean = withoutTracking(next.href);
          if (clean !== next.href) {
            note("cleanLinks", new URL(clean).hostname);
            if (next.text === next.href) next.text = clean;
            next.href = clean;
          }
        }
      }
      if (next.code) return next;
      if (o.citations) {
        const take = (mark: string) => {
          note("citations", mark.replace(/[\uE000-\uF8FF]/g, "").slice(0, 40));
          return GAP;
        };
        next.text = next.text.replace(CITATION_CODES, take);
        if (!isSource) next.text = next.text.replace(CITATION_NUMBERS, take);
      }
      if (o.emoji && !keepEmoji) {
        next.text = next.text.replace(EMOJI, (mark) => {
          note("emoji", mark);
          return mark.endsWith("\u20E3") ? mark[0]! : GAP;
        });
      }
      if (o.straightQuotes) next.text = next.text.replace(/[‘’‚‛“”„‟]/g, (q) => (note("straightQuotes", q), "‘’‚‛".includes(q) ? "'" : '"'));
      if (o.normalSpaces) {
        const clean = cleanHiddenCharacters(next.text, { groups: ["zero-width", "space", "tag"] });
        for (let i = 0; i < clean.changed; i++) note("normalSpaces");
        next.text = clean.text;
      }
      return next;
    });
    return closeGaps(mergeRuns(out));
  };

  const walk = (list: MdBlock[], place: "text" | "item" = "text"): MdBlock[] =>
    list.flatMap((block): MdBlock[] => {
      switch (block.kind) {
        case "heading": {
          const inlines = runs(block.inlines);
          if (!inlineText(inlines).trim()) return [];
          if (!o.boldHeadings) return [{ ...block, inlines }];
          note("boldHeadings");
          return [{ kind: "paragraph", inlines: mergeRuns(inlines.map((run) => ({ ...run, bold: true }))) }];
        }
        case "paragraph": {
          const inlines = runs(block.inlines, place);
          return inlineText(inlines).trim() ? [{ ...block, inlines }] : [];
        }
        case "list": {
          const items = block.items.map((item) => ({ ...item, blocks: walk(item.blocks, "item") })).filter((item) => item.blocks.length > 0);
          return items.length ? [{ ...block, items }] : [];
        }
        case "quote": {
          const inner = walk(block.blocks);
          return inner.length ? [{ ...block, blocks: inner }] : [];
        }
        case "table":
          return [{ ...block, header: block.header.map((cell) => runs(cell, "cell")), rows: block.rows.map((row) => row.map((cell) => runs(cell, "cell"))) }];
        default:
          return [block];
      }
    });

  const order = Object.keys(AI_TEXT_DEFAULTS) as AiTextChange[];
  const blocks = walk(parseMarkdownDocument(markdown, { keepTabs: true }));
  return { blocks, removed: order.flatMap((kind) => found.get(kind) ?? []) };
}

function withoutTracking(href: string): string {
  if (!/^https?:/i.test(href) || !href.includes("?")) return href;
  try {
    const before = new URL(href).toString();
    const after = stripTracking(href);
    // Only a link that had tags is rewritten, so every other address stays letter for letter.
    return after === before ? href : after;
  } catch {
    return href;
  }
}

/** Puts the spaces right where something was taken out: "word ▯." becomes "word.", "a ▯ b" becomes "a b". */
function closeGaps(runs: MdInline[]): MdInline[] {
  if (!runs.some((run) => run.text.includes(GAP))) return runs;
  const out = runs.map((run) => ({ ...run }));
  out.forEach((run, i) => {
    if (run.code || !run.text.includes(GAP)) return;
    const prevChar = i > 0 && !out[i - 1]!.br ? out[i - 1]!.text.slice(-1) : "";
    const nextChar = run.br ? "" : (out[i + 1]?.text.replaceAll(GAP, "")[0] ?? "");
    // Brackets that held nothing but citations go with them.
    let text = run.text.replace(/\([\s,;\uFFFF]*\uFFFF[\s,;\uFFFF]*\)/g, GAP);
    text = text.replace(/([ \t]*)\uFFFF(?:[ \t]*\uFFFF)*([ \t]*)/g, (all: string, left: string, right: string, at: number) => {
      const l = at > 0 ? text[at - 1]! : prevChar;
      const r = text[at + all.length] ?? nextChar;
      if (!l || !r || /\s/.test(l) || /[\s.,;:!?)\]]/.test(r)) return "";
      return left || right ? " " : "";
    });
    run.text = text;
  });
  const merged = mergeRuns(out);
  const last = merged[merged.length - 1];
  if (last && !last.code) last.text = last.text.replace(/[ \t]+$/, "");
  return merged;
}

// ---------------------------------------------------------------------------------------------------------------
// HTML for a rich-text paste. Word, Outlook and Gmail read the old table attributes, so a table keeps its lines there.

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "rtl" when the first letter of the text runs right to left. */
function direction(text: string): string {
  for (const c of text) {
    if (rtlScriptOf(c)) return ' dir="rtl"';
    if (/\p{L}/u.test(c)) return "";
  }
  return "";
}

function inlineHtml(runs: MdInline[]): string {
  return runs
    .map((run) => {
      let html = escapeHtml(run.text).replace(/\n/g, "<br>");
      if (run.code) html = `<code>${html}</code>`;
      if (run.strike) html = `<s>${html}</s>`;
      if (run.italic) html = `<em>${html}</em>`;
      if (run.bold) html = `<strong>${html}</strong>`;
      if (run.href) html = `<a href="${escapeHtml(run.href)}">${html}</a>`;
      return html + (run.br ? "<br>" : "");
    })
    .join("");
}

const checkbox = (checked: boolean | null) => (checked === null ? "" : checked ? "☑ " : "☐ ");

export function aiTextToHtml(blocks: MdBlock[]): string {
  return blocks
    .map((block): string => {
      switch (block.kind) {
        case "heading":
          return `<h${block.level}${direction(inlineText(block.inlines))}>${inlineHtml(block.inlines)}</h${block.level}>`;
        case "paragraph":
          return `<p${direction(inlineText(block.inlines))}>${inlineHtml(block.inlines)}</p>`;
        case "list": {
          const tag = block.ordered ? "ol" : "ul";
          const start = block.ordered && block.start !== 1 ? ` start="${block.start}"` : "";
          const items = block.items.map((item) => {
            const [first, ...rest] = item.blocks;
            const simple = first?.kind === "paragraph" && !block.loose;
            return `<li>${checkbox(item.checked)}${simple ? inlineHtml(first.inlines) + aiTextToHtml(rest) : aiTextToHtml(item.blocks)}</li>`;
          });
          return `<${tag}${start}${direction(aiTextToPlain([block]))}>${items.join("")}</${tag}>`;
        }
        case "code":
          return `<pre><code>${escapeHtml(block.text)}</code></pre>`;
        case "quote":
          return `<blockquote>${aiTextToHtml(block.blocks)}</blockquote>`;
        case "table": {
          const row = (cells: MdInline[][], tag: "th" | "td") =>
            `<tr>${cells.map((cell, i) => `<${tag}${block.align[i] ? ` align="${block.align[i]}"` : ""}>${inlineHtml(cell)}</${tag}>`).join("")}</tr>`;
          return `<table border="1" cellpadding="6" cellspacing="0"${direction(block.header.map(inlineText).join(" "))}><thead>${row(block.header, "th")}</thead><tbody>${block.rows.map((r) => row(r, "td")).join("")}</tbody></table>`;
        }
        case "rule":
          return "<hr>";
        default:
          return "";
      }
    })
    .join("\n");
}

// ---------------------------------------------------------------------------------------------------------------
// Plain text without marks.

export interface PlainTextOptions {
  /** Put the address after the text of a link: "our site (https://example.com)". Default true. */
  links?: boolean;
  /** Tables as columns lined up with spaces, or with a tab between the cells. Default "aligned". */
  tables?: "aligned" | "tabs";
}

/** Chinese, Japanese and Korean characters and most emoji take two places in a fixed-width font. */
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\uFF01-\uFF60\u3000-\u303F]|\p{Emoji_Presentation}/u;
const NO_WIDTH = /\p{Mn}|\u200D/u;
const placesOf = (text: string) => Array.from(text).reduce((n, c) => n + (NO_WIDTH.test(c) ? 0 : WIDE.test(c) ? 2 : 1), 0);

export function aiTextToPlain(blocks: MdBlock[], options: PlainTextOptions = {}): string {
  const links = options.links ?? true;
  const tables = options.tables ?? "aligned";

  const line = (runs: MdInline[], breakAs = "\n"): string => {
    let out = "";
    runs.forEach((run, i) => {
      out += run.text;
      const href = run.href;
      // A link can be cut into several runs by bold text; its address comes once, after the last of them.
      if (href && links && runs[i + 1]?.href !== href) {
        let label = run.text;
        for (let j = i - 1; j >= 0 && runs[j]!.href === href; j--) label = runs[j]!.text + label;
        const address = href.replace(/^mailto:/i, "");
        if (!sameAddress(label, address)) out += ` (${address})`;
      }
      if (run.br) out = out.replace(/[ \t]+$/, "") + breakAs;
    });
    return breakAs === "\n" ? out.replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "") : out.trim();
  };

  /** Lines of the result. A raw line is code: it is never moved in, so it keeps its own spacing. */
  type Line = { text: string; raw?: boolean };
  const lines = (text: string): Line[] => text.split("\n").map((t) => ({ text: t }));
  const join = (parts: Line[][], gap: boolean): Line[] => parts.flatMap((part, i) => (i > 0 && gap ? [{ text: "" }, ...part] : part));

  const render = (block: MdBlock): Line[] | null => {
    switch (block.kind) {
      case "heading":
      case "paragraph":
        return lines(line(block.inlines));
      case "code":
        return block.text.split("\n").map((text) => ({ text, raw: true }));
      case "quote":
        return renderAll(block.blocks, true);
      case "list":
        return join(
          block.items.map((item, i) => {
            const marker = block.ordered ? `${block.start + i}. ` : "- ";
            const inner = renderAll(item.blocks, block.loose);
            const lead = marker + checkbox(item.checked);
            const [first, ...rest] = inner[0]?.raw ? [{ text: "" }, ...inner] : inner;
            const pad = " ".repeat(marker.length);
            return [{ text: (lead + (first?.text ?? "")).trimEnd() }, ...rest.map((l) => (l.raw || !l.text ? l : { text: pad + l.text }))];
          }),
          block.loose,
        );
      case "table": {
        const rows = [block.header, ...block.rows].map((row) => row.map((cell) => line(cell, " ").replace(/\s+/g, " ")));
        if (tables === "tabs") return rows.map((row) => ({ text: row.join("\t") }));
        const widths = block.header.map((_, i) => Math.max(...rows.map((row) => placesOf(row[i] ?? ""))));
        return rows.map((row) => ({
          text: row
            .map((cell, i) => {
              const space = " ".repeat(Math.max(0, widths[i]! - placesOf(cell)));
              return block.align[i] === "right" ? space + cell : cell + space;
            })
            .join("  ")
            .trimEnd(),
        }));
      }
      default:
        return null;
    }
  };
  const renderAll = (list: MdBlock[], gap: boolean): Line[] => join(list.map(render).filter((part): part is Line[] => part !== null), gap);

  return renderAll(blocks, true).map((l) => l.text).join("\n");
}

/** True when the text of a link already is its address, give or take "https://", "www." and a slash at the end. */
function sameAddress(label: string, address: string): boolean {
  const bare = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
  return bare(label) === bare(address);
}

/** Google Docs puts a whole copy inside one bold tag that is set to normal weight. Without this everything would be bold. */
export const withoutFalseBold = (html: string): string => html.replace(/<b\s[^>]*font-weight:\s*normal[^>]*>/gi, "<span>");

/**
 * Which of the two forms on a clipboard to use. An answer copied with the copy button of an AI chat is Markdown in its
 * plain form; text selected on a page has its formatting only in the HTML.
 */
export function prefersHtml(html: string, plain: string): boolean {
  const looksLikeMarkdown = /^#{1,6} \S|\*\*\S|^```|^\|.*\|\s*$|^\s*[-*] \S|\]\(https?:/m.test(plain);
  return !looksLikeMarkdown && /<(h[1-6]|strong|b|em|i|ul|ol|table|a|pre|code|blockquote)[\s>]/i.test(html);
}
