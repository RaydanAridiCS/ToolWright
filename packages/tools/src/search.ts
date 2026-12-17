/**
 * Search over the catalogue, the guides and the other pages. Written for how people really type: filler words, one
 * wrong letter and "X to Y" queries. It is plain code with no library, and the index is built once, on first use.
 *
 * How a tool is ranked:
 *  1. Every word that is not filler must match the tool somewhere, or the tool is left out.
 *  2. A tool that needed a typo corrected always comes after every tool that did not.
 *  3. Then by score: the whole query as a name or keyword first, then "X to Y" in the right order, then single words,
 *     where the name counts more than the keywords and the keywords more than the description.
 */
import { CATEGORY_BY_ID } from "./categories";
import type { ToolMeta } from "./define";
import { tools } from "./registry.generated";

export interface SearchHit {
  tool: ToolMeta;
  score: number;
}

const normalize = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const wordsOf = (s: string) => normalize(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Words that say nothing about which tool is meant. They are ignored as long as another word is left. */
const FILLER = new Set(
  "a an the my this your for from to into in of on with and or is it how do i can free online tool tools app website site web best simple easy quick please no without upload uploading signup".split(" "),
);
/** Filler that also never changes what a phrase means, so "merge pdf online free" is compared as "merge pdf". */
const EMPTY_WORDS = new Set("a an the my this your free online tool tools app website site web best simple easy quick please".split(" "));
const TO = new Set(["to", "into"]);

/** Shortest real word that a typo is forgiven in, and shortest query word that may match in the middle of a word. */
const MIN_TYPO_WORD = 4;
const MIN_INSIDE = 6;

/** True when one wrong, missing, extra or swapped letter turns `a` into `b`. */
export function isOneTypoAway(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let tail = 0;
  while (tail < a.length - i && tail < b.length - i && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const restA = a.slice(i, a.length - tail);
  const restB = b.slice(i, b.length - tail);
  if (restA.length <= 1 && restB.length <= 1) return true;
  return restA.length === 2 && restB.length === 2 && restA[0] === restB[1] && restA[1] === restB[0];
}

type Match = "exact" | "prefix" | "inside" | "typo";

/** How a typed word matches a word of the catalogue, best first, or null. */
export function matchWord(typed: string, word: string): Match | null {
  if (typed === word) return "exact";
  if (word.startsWith(typed)) return "prefix";
  if (typed.length >= MIN_INSIDE && word.includes(typed)) return "inside";
  if (word.length >= MIN_TYPO_WORD && typed.length >= MIN_TYPO_WORD - 1) {
    if (isOneTypoAway(typed, word)) return "typo";
    // Someone still typing a long word may have the mistake already: "comprs" on the way to "compress".
    if (typed.length >= MIN_TYPO_WORD + 1 && word.length > typed.length) {
      for (const length of [typed.length, typed.length + 1]) if (isOneTypoAway(typed, word.slice(0, length))) return "typo";
    }
  }
  return null;
}

/** "png to jpg" as ["png", "jpg"], from a query, a name or a keyword. */
function direction(words: readonly string[]): [string, string] | null {
  const at = words.findIndex((w, i) => TO.has(w) && i > 0 && i < words.length - 1);
  if (at < 0) return null;
  const from = words.slice(0, at).reverse().find((w) => !FILLER.has(w));
  const to = words.slice(at + 1).find((w) => !FILLER.has(w));
  return from && to ? [from, to] : null;
}

const phraseOf = (words: readonly string[]) => words.filter((w) => !EMPTY_WORDS.has(w)).join(" ");

/** Other names for the same format. */
const ALIASES: Readonly<Record<string, string>> = { jpeg: "jpg", docx: "word", doc: "word", xlsx: "excel", xls: "excel", md: "markdown", images: "image", photo: "image", photos: "image", picture: "image", pictures: "image" };
const alias = (w: string) => ALIASES[w] ?? w;
const sameDirection = (a: readonly [string, string], b: readonly [string, string]) => alias(a[0]) === alias(b[0]) && alias(a[1]) === alias(b[1]);

interface Field {
  words: readonly string[];
  /** Points for an exact word, the start of a word, and the middle of one. */
  points: readonly [number, number, number];
  typos: boolean;
}

interface Entry {
  fields: Field[];
  name: string;
  nameDirection: [string, string] | null;
  phrases: ReadonlySet<string>;
  directions: readonly [string, string][];
}

function entry(name: string, keywords: readonly string[], texts: readonly string[], category: string, slug = ""): Entry {
  const nameWords = wordsOf(name);
  const keywordWords = keywords.map(wordsOf);
  // "e-sign" is also typed as "esign".
  const joined = keywords.flatMap((k) => normalize(k).split(/\s+/)).filter((w) => /[a-z0-9]-[a-z0-9]/.test(w)).map((w) => w.replace(/-/g, ""));
  // A forgotten space: "qrcode", "mergepdf".
  const pairs = nameWords.slice(1).map((w, i) => `${nameWords[i]}${w}`);
  const [tagline = "", description = ""] = texts;
  return {
    fields: [
      { words: nameWords, points: [100, 85, 45], typos: true },
      { words: slug.split("-").filter(Boolean), points: [55, 50, 30], typos: true },
      { words: [...new Set([...keywordWords.flat(), ...joined, ...pairs])], points: [50, 40, 25], typos: true },
      { words: wordsOf(tagline), points: [15, 12, 8], typos: false },
      { words: wordsOf(category), points: [10, 8, 5], typos: false },
      { words: wordsOf(description), points: [5, 4, 3], typos: false },
    ],
    name: phraseOf(nameWords),
    nameDirection: direction(nameWords),
    phrases: new Set(keywordWords.map(phraseOf)),
    directions: keywordWords.map(direction).filter((d): d is [string, string] => d !== null),
  };
}

const TYPO_SHARE = 0.5;
const OTHER_FORM_SHARE = 0.9;

/** Points for one typed word, its other name ("jpeg", "jpg") or its singular, or null when it is nowhere in the entry. */
function scoreWord(typed: string, fields: readonly Field[]): { points: number; typo: boolean } | null {
  const asTyped = scoreForm(typed, fields);
  const singular = typed.length > 3 && typed.endsWith("s") ? typed.slice(0, -1) : typed;
  const other = [alias(typed), singular].find((form) => form !== typed);
  const otherForm = other ? scoreForm(other, fields) : null;
  if (!otherForm || otherForm.typo) return asTyped ?? otherForm;
  const points = otherForm.points * OTHER_FORM_SHARE;
  return asTyped && !asTyped.typo && asTyped.points >= points ? asTyped : { points, typo: false };
}

function scoreForm(typed: string, fields: readonly Field[]): { points: number; typo: boolean } | null {
  let best = 0;
  let typo = 0;
  for (const field of fields) {
    for (const word of field.words) {
      const match = matchWord(typed, word);
      if (match === "exact") best = Math.max(best, field.points[0]);
      else if (match === "prefix") best = Math.max(best, field.points[1]);
      else if (match === "inside") best = Math.max(best, field.points[2]);
      else if (match === "typo" && field.typos) typo = Math.max(typo, field.points[0] * TYPO_SHARE);
    }
  }
  if (best > 0) return { points: best, typo: false };
  return typo > 0 ? { points: typo, typo: true } : null;
}

interface Query {
  words: string[];
  phrase: string;
  direction: [string, string] | null;
}

function parseQuery(query: string): Query | null {
  const all = wordsOf(query);
  if (all.length === 0) return null;
  const meaning = all.filter((w) => !FILLER.has(w));
  return { words: meaning.length > 0 ? meaning : all, phrase: phraseOf(all) || all.join(" "), direction: direction(all) };
}

function scoreEntry(query: Query, item: Entry): { score: number; typos: number } | null {
  let score = 0;
  let typos = 0;
  for (const word of query.words) {
    const found = scoreWord(word, item.fields);
    if (!found) return null;
    score += found.points;
    if (found.typo) typos++;
  }
  // Compare whole phrases on the average word, so a long query does not drown them.
  score = (score / query.words.length) * 2;
  if (item.name === query.phrase) score += 400;
  else if (item.phrases.has(query.phrase)) score += 200;
  else if (item.name.startsWith(query.phrase)) score += 80;
  if (query.direction) {
    if (item.nameDirection && sameDirection(item.nameDirection, query.direction)) score += 300;
    else if (item.directions.some((d) => sameDirection(d, query.direction!))) score += 150;
  }
  return { score, typos };
}

let toolIndex: { tool: ToolMeta; item: Entry }[] | null = null;

function indexTools() {
  toolIndex ??= tools.map((tool) => ({ tool, item: entry(tool.name, tool.keywords, [tool.tagline, tool.description], CATEGORY_BY_ID[tool.category].name, tool.slug) }));
  return toolIndex;
}

/** Ranked tools for what someone typed. See the top of this file for the rules. */
export function searchTools(query: string, limit = 20): SearchHit[] {
  const parsed = parseQuery(query);
  if (!parsed) return [];
  const hits: (SearchHit & { typos: number })[] = [];
  for (const { tool, item } of indexTools()) {
    const found = scoreEntry(parsed, item);
    if (found) hits.push({ tool, score: found.score + (tool.popular ? 5 : 0), typos: found.typos });
  }
  return hits
    .sort((a, b) => a.typos - b.typos || b.score - a.score || a.tool.name.localeCompare(b.tool.name))
    .slice(0, limit)
    .map(({ tool, score }) => ({ tool, score }));
}

/** A page that is not a tool: a guide or a conversion page. */
export interface SearchPage {
  href: string;
  title: string;
  keywords?: readonly string[];
}

/** Ranked pages for what someone typed, with the same rules as `searchTools`. */
export function searchPages<T extends SearchPage>(query: string, pages: readonly T[], limit = 6): T[] {
  const parsed = parseQuery(query);
  if (!parsed) return [];
  return pages
    .map((page) => ({ page, found: scoreEntry(parsed, entry(page.title, page.keywords ?? [], [], "")) }))
    .filter((hit) => hit.found !== null)
    .sort((a, b) => a.found!.typos - b.found!.typos || b.found!.score - a.found!.score || a.page.title.localeCompare(b.page.title))
    .slice(0, limit)
    .map((hit) => hit.page);
}
