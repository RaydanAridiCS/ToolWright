/**
 * Marks the signs of a scam in a message and explains each one. It gives no score and never calls a message harmless.
 * Links are checked by link-signs.ts and nothing is opened.
 */
import { looksEnglish } from "./ai-writing-signs";
import { scanHiddenCharacters, type HiddenFinding } from "./hidden-character-finder";
import { checkLinks, type CheckedLink } from "./link-signs";
import { toLatinLookAlikes } from "./look-alikes";
import { DISGUISED_WORDS, SCAM_RULES, type ScamRuleId } from "./scam-rules-en";
import { KNOWN_DOMAINS } from "./well-known-domains";

export type MessageSignId = ScamRuleId | "link" | "disguised" | "hidden" | "spaced-name";

export interface MessageSign {
  id: MessageSignId;
  /** Start and length in the text, in UTF-16 units. Signs never overlap. */
  index: number;
  length: number;
  title: string;
  why: string;
  tone: "strong" | "weak";
  hidden?: HiddenFinding;
}

/** Far more than any message has. */
export const MAX_MESSAGE = 200_000;

export interface MessageReport {
  signs: MessageSign[];
  links: CheckedLink[];
  /** Links that are not listed because there were too many. */
  moreLinks: number;
  english: boolean;
  /** The text was longer than MAX_MESSAGE and only its beginning was checked. */
  cut: boolean;
}

const compile = (pattern: string) => new RegExp(pattern.replace(/\{gap\}/g, "(?:[^.!?\\n]|\\.\\d){0,60}?").replace(/ \?/g, "\\s*").replace(/ /g, "\\s+"), "giu");
const RULES = SCAM_RULES.map((rule) => ({ ...rule, patterns: rule.patterns.map(compile), unless: rule.unless ? new RegExp(`\\b${rule.unless}\\b[^.!?,;\\n]{0,40}$`, "iu") : null }));

// ---------------------------------------------------------------------------------------------------------------
// Tricks in the writing

/** Pictures of letters. Unicode's own folding turns the circled, squared, bold and wide letters into plain ones. */
const PICTURES: Record<string, string> = { "⭕": "o", "🔴": "o", "❌": "x", "✖": "x", "💲": "s", "🅰": "a", "🅱": "b", "🆎": "ab", "🅾": "o", "🅿": "p", "ℹ": "i", "Ⓜ": "m" };
const plainLetter = (c: string): string => {
  if (PICTURES[c]) return PICTURES[c];
  const cp = c.codePointAt(0)!;
  if (cp >= 0x1f150 && cp <= 0x1f169) return String.fromCharCode(97 + cp - 0x1f150);
  if (cp >= 0x1f170 && cp <= 0x1f189) return String.fromCharCode(97 + cp - 0x1f170);
  if (cp >= 0x1f1e6 && cp <= 0x1f1ff) return String.fromCharCode(97 + cp - 0x1f1e6);
  const folded = c.normalize("NFKC");
  return folded !== c && /^[\da-z]$/i.test(folded) ? folded.toLowerCase() : c;
};

const DIGITS: Record<string, string> = { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "@": "a", $: "s", "!": "i" };
const WORDS = new Set([...DISGUISED_WORDS, ...KNOWN_DOMAINS.filter((k) => k.name.length > 3 && /^[a-z]+$/.test(k.name)).map((k) => k.name)]);
const readDigits = (word: string) => [word.replace(/[01345@$!]/g, (c) => DIGITS[c]!), word.replace(/1/g, "i").replace(/[0345@$!]/g, (c) => DIGITS[c]!)].find((w) => WORDS.has(w));

function disguised(text: string): Omit<MessageSign, "tone">[] {
  const out: Omit<MessageSign, "tone">[] = [];
  for (const m of text.matchAll(/[^\s.,;:?()"“”<>/\\]{4,60}/gu)) {
    const word = m[0].replace(/!+$/, "");
    const keycaps = word.replace(/(\d)\uFE0F?\u20E3/gu, "$1");
    const plain = Array.from(keycaps.replace(/\uFE0F/gu, ""), plainLetter).join("").toLowerCase();
    const swapped = plain !== keycaps.replace(/\uFE0F/gu, "").toLowerCase() || keycaps !== word;
    // Letters on both sides, or only such letters: an emoji after a word is how people write.
    if (swapped && /^[\da-z@$!'’-]{4,}$/.test(plain) && (/\p{L}/u.test(word.normalize("NFKC")) || /^[a-z]{4,}$/.test(plain)) && /[a-z]{2}/.test(plain)) {
      out.push({ id: "disguised", index: m.index, length: word.length, title: "Symbols in place of letters", why: `It reads "${readDigits(plain) ?? plain}". Senders write this way so that a filter does not recognise the word.` });
      continue;
    }
    if (/\d|[@$!]/.test(word) && /^[a-z\d@$!]+$/i.test(word)) {
      const read = readDigits(word.toLowerCase());
      if (read) out.push({ id: "disguised", index: m.index, length: word.length, title: "Digits in place of letters", why: `It reads "${read}". Senders write this way so that a filter does not recognise the word.` });
    }
  }
  return out;
}

/** The text with disguised words written out, as long as it was, so "acc0unt is locked" is still read as a threat. */
const undisguise = (text: string) => toLatinLookAlikes(text).replace(/[a-z\d@$!]{4,}/gi, (word) => (/[\d@$!]/.test(word) ? (readDigits(word.toLowerCase()) ?? word) : word));

const SPACED = KNOWN_DOMAINS.filter((k) => /^[a-z]{4,}$/.test(k.name)).map((k) => ({ name: k.name, pattern: new RegExp(`(?<![\\p{L}\\p{N}])${[...k.name].join("[ .·*_-]{1,2}")}(?![\\p{L}\\p{N}])`, "giu") }));
/** A name in two pieces, only where the pieces say nothing by themselves. */
const SPLIT = /(?<![\p{L}\p{N}])(?:Pay[ .*_-]Pal|Net[ .*_-]flix|Ama[ .*_-]zon|Micro[ .*_-]soft|Insta[ .*_-]gram|Whats[ .*_-]App|Face[ .*_-]book|Sant[ .*_-]ander|Bar[ .*_-]clays|Goo[ .*_-]gle)(?![\p{L}\p{N}])/gu;

function spacedNames(text: string): Omit<MessageSign, "tone">[] {
  const out: Omit<MessageSign, "tone">[] = [];
  const add = (m: RegExpMatchArray, name: string) => out.push({ id: "spaced-name", index: m.index!, length: m[0].length, title: "A name with gaps in it", why: `It reads "${name}". A company writes its own name the same way every time.` });
  for (const { name, pattern } of SPACED) for (const m of text.matchAll(pattern)) add(m, name);
  for (const m of text.matchAll(SPLIT)) add(m, m[0].replace(/[^A-Za-z]/g, ""));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------

export function checkMessage(message: string): MessageReport {
  const text = message.slice(0, MAX_MESSAGE);
  const { links, more } = checkLinks(text);
  const strong: MessageSign[] = [];
  for (const link of links) {
    if (!link.signs.length || link.index === undefined) continue;
    const count = link.signs.length;
    strong.push({ id: "link", index: link.index, length: link.length!, title: `The link goes to ${link.parts.domain.slice(0, 120)}`, why: `${link.signs[0]!.title}${count > 1 ? `, and ${count - 1} more ${count === 2 ? "sign" : "signs"}` : ""}. See the link below.`, tone: link.signs[0]!.tone });
  }
  strong.push(...scanHiddenCharacters(text).findings.map((f): MessageSign => ({
    id: f.group === "look-alike" ? "disguised" : "hidden", index: f.index, length: f.length, hidden: f,
    title: f.group === "look-alike" ? "A letter from another alphabet" : "A hidden character",
    why: f.group === "look-alike" ? "It looks like the normal letter, but a filter reads another word." : "Nobody can see it. It can split a word so that a filter does not recognise it, and it also comes from copying out of a web page.",
    tone: f.group === "look-alike" || f.group === "zero-width" || f.group === "tag" ? "strong" : "weak",
  })));
  strong.push(...disguised(text).map((s): MessageSign => ({ ...s, tone: "strong" })), ...spacedNames(text).map((s): MessageSign => ({ ...s, tone: "weak" })));

  const phrases: MessageSign[] = [];
  const readable = undisguise(text);
  for (const { id, title, why, tone, patterns, unless } of RULES) {
    for (const pattern of patterns) {
      for (const m of readable.matchAll(pattern)) {
        if (unless?.test(readable.slice(Math.max(0, m.index - 80), m.index)) || unless?.test(m[0].replace(/\S+$/, ""))) continue;
        phrases.push({ id, title, why, tone, index: m.index, length: m[0].trimEnd().length });
      }
    }
  }

  // Where two overlap, a trick in the writing or a link keeps the place, then a strong phrase, then a weak one. What is
  // left of the other one is still marked, unless it is too short to say anything.
  const signs: MessageSign[] = [];
  const place = (spots: MessageSign[]) => {
    for (const spot of spots.sort((a, b) => a.index - b.index || b.length - a.length)) {
      let { index, length } = spot;
      for (const s of signs) {
        if (s.index >= index + length || s.index + s.length <= index) continue;
        const before = s.index - index;
        const after = index + length - (s.index + s.length);
        if (Math.max(before, after) < 4) length = 0;
        else if (before >= after) length = before;
        else [index, length] = [s.index + s.length, after];
      }
      const free = text.slice(index, index + length);
      const trimmed = free.trim();
      if (trimmed.length > 1 || (length > 0 && spot.hidden)) signs.push({ ...spot, index: spot.hidden ? index : index + free.indexOf(trimmed), length: spot.hidden ? length : trimmed.length });
    }
  };
  place(strong);
  place(phrases.filter((s) => s.tone === "strong"));
  place(phrases.filter((s) => s.tone === "weak"));
  return { signs: signs.sort((a, b) => a.index - b.index), links, moreLinks: more, english: looksEnglish(text), cut: message.length > MAX_MESSAGE };
}
