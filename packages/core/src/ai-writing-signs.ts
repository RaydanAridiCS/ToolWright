/**
 * Marks signs in an English text that are often linked to AI writing, with a reason and, for style, a suggestion. It
 * gives no score and no verdict: people write this way too, and a text without these signs says nothing either.
 *
 * Sources, read 2026-12-17: "Signs of AI writing", a guide by Wikipedia editors, for the leftovers of chat tools
 * (https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing). The limits for the style patterns are our own.
 */
import { STOCK_PHRASES } from "./ai-stock-phrases";
import { scanHiddenCharacters, type HiddenFinding } from "./hidden-character-finder";
import { splitSentences } from "./readability";

export type SignGroup = "leftover" | "hidden" | "style";
export type SignRule = "citation" | "link-tag" | "chat-sentence" | "placeholder" | "markdown" | "hidden" | "phrase" | "openings" | "even-lengths" | "dashes" | "threes";

export interface WritingSign {
  group: SignGroup;
  rule: SignRule;
  /** Start and length in the text, in UTF-16 units. Signs never overlap. */
  index: number;
  length: number;
  title: string;
  why: string;
  /** What the writer can do. */
  tip?: string;
  /** The character itself, for the hidden group. */
  hidden?: HiddenFinding;
}

export interface WritingSigns {
  signs: WritingSign[];
  counts: Record<SignGroup, number>;
  /** False when the text does not look English, so the phrases and patterns say little. */
  english: boolean;
}

type Spot = Omit<WritingSign, "group">;

// ---------------------------------------------------------------------------------------------------------------
// Leftovers

/** Codes that chat tools write for their own sources. The numbers and daggers keep ordinary 【brackets】 out. */
const CITATION =
  /【\d+[:†][^【】]{0,80}】|:?\bcontentReference\[oaicite:\d+\](?:\{index=\d+\})?|\[oaicite:\d+\]|\uE200[^\uE200\uE201]{0,200}\uE201|\b(?:file)?(?:cite)?(?:turn\d+(?:search|news|view|image|fetch|file|academia|reddit|product|finance|sports|maps)\d+)+\b|\[cite_(?:start|end)\]|\[cite:\s?\d[\d,\s]{0,60}\]/g;

const LINK_TAG = /[?&](?:utm_source=(?:chatgpt\.com|openai|copilot\.com)|referrer=grok\.com)(?![\w.-])/g;

const REWORK = "(?:expand|rewrite|rephrase|refine|tailor|shorten|adjust|polish|turn (?:this|it) into|make (?:this|it) (?:more|less|shorter|longer))";
const CHAT_SENTENCES = new RegExp(
  [
    "\\bas an? (?:ai|artificial intelligence)(?: language)? (?:model|assistant|chatbot)\\b",
    "\\bas a large language model\\b",
    "\\b(?:as of|up to|since) my (?:last|latest|most recent) (?:knowledge |training )(?:update|cut-?off)\\b",
    "\\bmy knowledge cut-?off\\b",
    "\\bi(?:['’]m| am) (?:sorry|unable),? (?:but )?(?:i )?(?:can(?:no|['’])t |to )?(?:assist|help|comply|fulfill?) (?:you )?with (?:that|this) request\\b",
    `\\b(?:would you like me to|let me know if you(?:['’]d| would) like me to|i can also) ${REWORK}\\b`,
  ].join("|"),
  "gi",
);
/** Only at the start of a line: in the middle of a sentence people say this too. */
const CHAT_OPENINGS = /^[ \t]*(?:(?:certainly|sure|of course|absolutely|great question)[!,.] (?:here(?:['’]s| is| are)|below (?:is|are))\b|here(?:['’]s| is) (?:a|the|your) (?:revised|polished|improved|rewritten|refined|more concise|shortened) version of (?:your|the) (?:text|email|e-mail|essay|paragraph|letter|message|draft)\b)/gim;

const FIELD = "(?:(?:full |first |last |company |job |street |recipient |client |project )?(?:name|title|date|company|position|address|recipient|city|department|topic)|(?:phone |contact )number|e-?mail address)";
/** Square brackets with something to fill in. A link, a footnote and a forum tag such as [url] are something else. */
const PLACEHOLDER = new RegExp(
  `\\[(?:(?:your(?! own)|insert|enter|specify|recipient['’]s|company['’]s|client['’]s|manager['’]s|hiring manager['’]s) [^\\]\\[\\n]{1,60}|(?:insert |add )?${FIELD}(?: here)?)\\](?![([:])`,
  "gi",
);
/** In capital letters only: insert_row is the name of a function. */
const PLACEHOLDER_CODE = /\b(?:INSERT|PASTE|YOUR)_[A-Z]+(?:_[A-Z0-9]+)*\b/g;

const MARKDOWN: [RegExp, string][] = [
  [/(?<![*\w])\*\*(?=\S)[^*\n]{1,200}(?<=\S)\*\*(?![*\w])/g, "Two asterisks on each side mean bold in Markdown."],
  [/^[ \t]{0,3}#{2,6}(?= \S)/gm, "Number signs at the start of a line mean a heading in Markdown."],
  [/\[[^\][\n]{1,200}\]\(https?:\/\/[^\s)]{1,1000}\)/g, "Square and round brackets like these make a link in Markdown."],
  [/^[ \t]*```[\w+-]{0,20}[ \t]*$/gm, "Three backticks start or end a block of code in Markdown."],
];

function leftovers(text: string): Spot[] {
  const out: Spot[] = [];
  const all = (pattern: RegExp, rule: SignRule, title: string, why: string, tip: string) => {
    for (const m of text.matchAll(pattern)) {
      const lead = /^[ \t]*/.exec(m[0])![0].length;
      out.push({ rule, index: m.index + lead, length: m[0].trimEnd().length - lead, title, why, tip });
    }
  };
  all(CITATION, "citation", "Citation code from a chat tool", "Chat tools write codes like this for their own sources. They mean nothing outside the chat.", "Replace it with the real source, or remove it.");
  all(LINK_TAG, "link-tag", "Link tag from a chat tool", "The address says that it was opened from a chat tool. People share such links too.", "Remove this part from the address. The link still works.");
  all(CHAT_SENTENCES, "chat-sentence", "Sentence from a chat", "Assistants say this about themselves or to the person they talk to.", "Remove it if it is not meant for your reader.");
  all(CHAT_OPENINGS, "chat-sentence", "Sentence from a chat", "Assistants often begin an answer this way.", "Remove it if it is not meant for your reader.");
  for (const pattern of [PLACEHOLDER, PLACEHOLDER_CODE]) {
    all(pattern, "placeholder", "Placeholder that was not filled in", "Templates have these, and so do texts from an assistant that did not know the detail.", "Fill it in or remove it.");
  }
  for (const [pattern, why] of MARKDOWN) all(pattern, "markdown", "Markdown mark", `${why} That is fine in a Markdown file, but in plain text the marks stay visible.`, "Use the formatting of your program instead.");
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Style

interface Sentence {
  index: number;
  length: number;
  words: string[];
  /** Number of the paragraph it is in. */
  paragraph: number;
  /** Ends like a sentence, so not a heading or a list entry. */
  whole: boolean;
}

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

/** A blank line, a list mark or a heading starts a new paragraph. A line break alone does not, because of wrapped text. */
const PARAGRAPH = /\n[ \t]*\n\s*|\n(?=[ \t]*(?:[-*•#>]|\d{1,3}[.)])[ \t])|(?<=[.!?:]["'”’)]?)[ \t]*\n/g;

function sentencesOf(text: string): Sentence[] {
  const out: Sentence[] = [];
  let at = 0;
  text.split(PARAGRAPH).forEach((part, paragraph) => {
    // The splitter joins white space, so the place in the text is found again by walking over the letters.
    for (const sentence of splitSentences(part)) {
      const letters = sentence.replace(/\s+/g, "");
      while (at < text.length && text[at] !== letters[0]) at++;
      const index = at;
      for (let i = 0; i < letters.length && at < text.length; at++) if (text[at] === letters[i]) i++;
      out.push({ index, length: at - index, words: sentence.match(WORD) ?? [], paragraph, whole: /[.!?]["'”’)\]]*$/.test(sentence) });
    }
  });
  return out;
}

/** These begin so many sentences that the word after them has to be the same too. */
const COMMON_OPENINGS = new Set("the a an i you he she it we they this that these those my your his her its our their there in on at if and but so when".split(" "));

const OPENING_RUN = 3;
const EVEN_RUN = 6;
const EVEN_SPREAD = 3;
const EVEN_WORDS = 8;
const DASHES = 3;
const THREES = 3;
/** Dashes and lists of three are ordinary. They are marked only when there is more than one per this many words. */
const PER_WORDS = 100;

function style(text: string): Spot[] {
  const out: Spot[] = [];
  for (const { phrase, match, tip } of STOCK_PHRASES) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${(match ?? phrase.toLowerCase()).replace(/ /g, "\\s+")})(?![\\p{L}\\p{N}])`, "giu");
    for (const m of text.matchAll(pattern)) out.push({ rule: "phrase", index: m.index, length: m[0].length, title: "Stock phrase", why: "Assistants use this often, and so do many people. It adds little.", tip });
  }

  const sentences = sentencesOf(text);
  const opening = (s: Sentence) => {
    const [first = "", second = ""] = s.words;
    const word = first.toLowerCase();
    return s.whole && word ? (COMMON_OPENINGS.has(word) ? `${word} ${second.toLowerCase()}` : word) : "";
  };
  for (let i = 0; i < sentences.length; ) {
    const key = opening(sentences[i]!);
    let end = i + 1;
    while (key && end < sentences.length && sentences[end]!.paragraph === sentences[i]!.paragraph && opening(sentences[end]!) === key) end++;
    if (end - i >= OPENING_RUN) {
      const s = sentences[i]!;
      const length = new RegExp(`^${key.split(" ").map(() => "[\\p{L}\\p{N}'’-]+").join("\\s+")}`, "u").exec(text.slice(s.index, s.index + 200))?.[0].length;
      out.push({ rule: "openings", index: s.index, length: length ?? 1, title: `${end - i} sentences in a row start the same way`, why: `They all begin with "${key}". Writers do this on purpose too.`, tip: "Start one of them another way, or join two." });
    }
    i = end;
  }

  for (let i = 0; i < sentences.length; ) {
    let low = Infinity;
    let high = 0;
    let end = i;
    for (; end < sentences.length && sentences[end]!.whole; end++) {
      const n = sentences[end]!.words.length;
      if (n < EVEN_WORDS || Math.max(high, n) - Math.min(low, n) > EVEN_SPREAD) break;
      low = Math.min(low, n);
      high = Math.max(high, n);
    }
    if (end - i >= EVEN_RUN) {
      const last = sentences[end - 1]!;
      const tail = /\S+$/.exec(text.slice(last.index, last.index + last.length))![0].length;
      out.push({
        rule: "even-lengths", index: last.index + last.length - tail, length: tail, title: `${end - i} sentences of almost the same length`,
        why: `The ${end - i} sentences up to here have ${low === high ? low : `${low} to ${high}`} words each.`, tip: "Cut one short, or let one run longer.",
      });
      i = end;
    } else i++;
  }

  const words = text.match(WORD)?.length ?? 0;
  const often = (spots: Spot[], least: number) => {
    if (spots.length >= least && spots.length > words / PER_WORDS) for (const spot of spots) out.push(spot);
  };
  // A dash at the start of a line is a speaker or a list.
  const dashes = [...text.matchAll(/(?<=\S[ \t]?)—/g)];
  often(dashes.map((m) => ({ rule: "dashes", index: m.index, length: 1, title: "Long dash", why: `The text has ${dashes.length} of them in ${words} words. Many writers like them too.`, tip: "Try a comma, a full stop or brackets." })), DASHES);

  const item = "(?:[\\p{L}\\p{N}'’-]+ ){0,2}[\\p{L}\\p{N}'’-]+";
  const list = new RegExp(`(?<![\\p{L}\\p{N}'’-])${item}, ${item}, (?:and|or) [\\p{L}\\p{N}'’-]+`, "gu");
  // Run by run of what a list can hold. In a whole long text the pattern ran out of memory in Firefox.
  const threes: { index: number; length: number }[] = [];
  for (const run of text.matchAll(/[\p{L}\p{N}'’, -]+/gu)) {
    if (!/, (?:and|or) /.test(run[0])) continue;
    for (const m of run[0].matchAll(list)) {
      const index = run.index + m.index;
      if (!/,\s$/.test(text.slice(Math.max(0, index - 2), index))) threes.push({ index, length: m[0].length });
    }
  }
  often(threes.map((m) => ({ rule: "threes", ...m, title: "List of three", why: `The text has ${threes.length} lists of three things. One is fine, many in a row sound like a formula.`, tip: "Keep the two that matter, or say more about one." })), THREES);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------

const ENGLISH = new Set("the and of to a in is it that for on with as are be you i this was not have from or by at we your".split(" "));

/** A rough check: enough of the little words that every English text has. A short text gets the benefit of the doubt. */
export function looksEnglish(text: string): boolean {
  const letters = text.slice(0, 20_000).match(/\p{L}/gu) ?? [];
  if (letters.length < 60) return true;
  if (letters.filter((c) => /[a-z]/i.test(c)).length < letters.length * 0.8) return false;
  const words = text.slice(0, 20_000).toLowerCase().match(WORD) ?? [];
  return words.length < 20 || words.filter((w) => ENGLISH.has(w)).length >= words.length * 0.12;
}

export function findWritingSigns(text: string): WritingSigns {
  const groups: [SignGroup, Spot[]][] = [
    ["leftover", leftovers(text)],
    ["hidden", scanHiddenCharacters(text).findings.map((f) => ({ rule: "hidden", index: f.index, length: f.length, title: `Hidden character: ${f.name}`, why: `${f.effect} Websites, PDF files and keyboards leave them too.`, tip: "Clean it in the Hidden Character Finder.", hidden: f }))],
    ["style", style(text)],
  ];
  // Where two overlap, the stronger group keeps the place, and inside a group the one that starts first.
  const taken: WritingSign[] = [];
  const counts = { leftover: 0, hidden: 0, style: 0 };
  for (const [group, spots] of groups) {
    const merged: WritingSign[] = [];
    let k = 0;
    let end = 0;
    for (const spot of spots.filter((s) => s.length > 0).sort((a, b) => a.index - b.index || b.length - a.length)) {
      if (spot.index < end) continue;
      while (k < taken.length && taken[k]!.index + taken[k]!.length <= spot.index) k++;
      if (k < taken.length && taken[k]!.index < spot.index + spot.length) continue;
      merged.push({ group, ...spot });
      end = spot.index + spot.length;
    }
    counts[group] = merged.length;
    for (const m of merged) taken.push(m);
    taken.sort((a, b) => a.index - b.index);
  }
  return { signs: taken, counts, english: looksEnglish(text) };
}
