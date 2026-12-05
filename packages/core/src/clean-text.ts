/**
 * Clean Text for AI: repairs text copied out of PDFs, web pages and emails before it goes into an AI chat. Rejoins
 * lines a PDF broke at its page width and words it hyphenated, drops running headers, footers and page numbers that
 * repeat through the text, removes invisible characters and collapses spacing. Every removal is counted and the
 * repeated lines are listed, so nothing disappears unseen.
 */

export interface CleanTextOptions {
  /** Join lines that were broken only because they reached the page width. */
  joinLines?: boolean;
  /** "infor-\nmation" becomes "information". */
  joinHyphenated?: boolean;
  /** Lines (headers, footers) that repeat 3 or more times. Numbers inside them may differ ("Page 2", "Page 3"). */
  removeRepeated?: boolean;
  /** Lines that are only a page number: "7", "- 7 -", "Page 7", "7 of 20". */
  removePageNumbers?: boolean;
  /** Zero-width characters, soft hyphens and byte-order marks; unusual spaces become plain spaces. */
  removeInvisible?: boolean;
  /** Runs of spaces become one, lines are trimmed and blank lines are kept to one. */
  collapseSpace?: boolean;
  /** Curly quotes, long dashes and the ellipsis character become plain ASCII. */
  plainPunctuation?: boolean;
}

export interface CleanTextResult {
  text: string;
  stats: { invisible: number; pageNumbers: number; repeated: number; hyphenated: number; joined: number };
  /** The distinct repeated lines that were removed, as they first appeared. */
  repeatedLines: string[];
}

export const CLEAN_TEXT_DEFAULTS: Required<CleanTextOptions> = {
  joinLines: true, joinHyphenated: true, removeRepeated: true, removePageNumbers: true, removeInvisible: true, collapseSpace: true, plainPunctuation: false,
};

const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const ODD_SPACE = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;
const PAGE_NUMBER = /^\s*(?:page\s+|p\.\s*)?[-–—]?\s*\d{1,4}\s*[-–—]?\s*(?:(?:of|\/)\s*\d{1,4})?\s*$/i;
const SENTENCE_END = /[.!?:]["')\]”’]?$/;
const SENTENCE_START = /^\s*[\p{Lu}\p{N}]/u;
const LIST_START =/^\s*(?:[-*+•▪◦·‣]\s|\d{1,3}[.)]\s|[a-z][.)]\s|#{1,6}\s|>)/i;

/** What a line is counted as when looking for repeats: case, spacing and the numbers in it do not matter. */
const repeatKey = (line: string) => line.trim().toLowerCase().replace(/\s+/g, " ").replace(/\d+/g, "#");

export function cleanTextForAi(input: string, options: CleanTextOptions = {}): CleanTextResult {
  const o = { ...CLEAN_TEXT_DEFAULTS, ...options };
  const stats = { invisible: 0, pageNumbers: 0, repeated: 0, hyphenated: 0, joined: 0 };
  const repeatedLines: string[] = [];
  let text = input.replace(/\r\n?/g, "\n");

  if (o.removeInvisible) {
    text = text.replace(INVISIBLE, () => (stats.invisible++, "")).replace(ODD_SPACE, () => (stats.invisible++, " "));
  }
  if (o.plainPunctuation) {
    text = text.replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"').replace(/[–—−]/g, "-").replace(/…/g, "...");
  }

  let lines = text.split("\n").map((line) => line.replace(/[ \t]+$/, ""));

  if (o.removePageNumbers) {
    lines = lines.filter((line) => {
      if (line.trim() && PAGE_NUMBER.test(line)) return (stats.pageNumbers++, false);
      return true;
    });
  }

  if (o.removeRepeated) {
    const counts = new Map<string, number>();
    for (const line of lines) {
      const key = repeatKey(line);
      // Only lines with some words count; a repeated "-" or "1" is not a header.
      if (key.length >= 4 && key.length <= 120 && /\p{L}{2}/u.test(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const seen = new Set<string>();
    lines = lines.filter((line) => {
      const key = repeatKey(line);
      if ((counts.get(key) ?? 0) < 3) return true;
      stats.repeated++;
      if (!seen.has(key)) {
        seen.add(key);
        repeatedLines.push(line.trim());
      }
      return false;
    });
  }

  // A line counts as broken at the page width when it is nearly as long as the longer lines around it. A line that ends
  // a sentence before one that starts with a capital is kept apart: it may end a paragraph, and a kept break loses nothing.
  const lengths = lines.map((line) => line.trim().length).filter((n) => n > 0).sort((a, b) => a - b);
  const typical = lengths.length >= 2 ? lengths[Math.floor(lengths.length * 0.8)]! : Infinity;
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!;
    let last = line.trim().length;
    while (i + 1 < lines.length) {
      const next = lines[i + 1]!;
      if (!line.trim() || !next.trim()) break;
      if (o.joinHyphenated && /\p{L}-$/u.test(line) && /^\s*\p{Ll}/u.test(next)) {
        line = line.slice(0, -1) + next.trimStart();
        last = next.trim().length;
        stats.hyphenated++;
        i++;
        continue;
      }
      if (o.joinLines && last >= typical * 0.6 && !LIST_START.test(next) && !(SENTENCE_END.test(line) && SENTENCE_START.test(next)) && !/^\s*```/.test(line) && !/^\s*```/.test(next)) {
        line = `${line} ${next.trimStart()}`;
        last = next.trim().length;
        stats.joined++;
        i++;
        continue;
      }
      break;
    }
    out.push(line);
  }
  text = out.join("\n");

  if (o.collapseSpace) {
    text = text.split("\n").map((line) => line.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n");
  }
  return { text: text.trim(), stats, repeatedLines };
}
