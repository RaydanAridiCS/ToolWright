/**
 * Explains how easy a password is to guess. zxcvbn-ts looks for patterns; it and the word lists are loaded the first time
 * a checker is made. The estimate is a range on purpose: nobody knows how a password was chosen.
 */

export type PasswordPartKind = "common" | "name" | "word" | "keyboard" | "repeat" | "sequence" | "date" | "separator" | "unknown";

export interface PasswordPart {
  kind: PasswordPartKind;
  /** The part itself. Show it only while the password is visible. */
  text: string;
  /** Places in the password, counted from 1. */
  from: number;
  to: number;
  /** Why guessing programs find it, without any of its letters. */
  why: string;
  /** The word that is hidden in it, such as "password" in "P@ssw0rd". Show it only while the password is visible. */
  hides?: string;
}

/** 0 very weak, 1 weak, 2 fair, 3 strong, 4 very strong. */
export type PasswordBand = 0 | 1 | 2 | 3 | 4;
export const PASSWORD_BANDS = ["Very weak", "Weak", "Fair", "Strong", "Very strong"] as const;
/** The bands start at these numbers of guesses, as powers of ten. */
export const BAND_STARTS = [0, 6, 10, 16, 19] as const;

export interface GuessingScenario {
  id: "website" | "slow-hash" | "fast-hash";
  perSecond: number;
  /** From the shortest to the longest time that fits, in words: "hours to days". */
  time: string;
}

export interface PasswordReport {
  length: number;
  band: PasswordBand;
  /** Guesses, as a power of ten, for a program that tries words, names and patterns first. */
  guesses: number;
  /** The same if every character without a pattern was picked at random. */
  guessesIfRandom: number;
  parts: PasswordPart[];
  scenarios: GuessingScenario[];
  advice: string[];
}

interface Match {
  pattern: string;
  i: number;
  j: number;
  token: string;
  guessesLog10?: number;
  dictionaryName?: string;
  matchedWord?: string;
  rank?: number;
  l33t?: boolean;
  reversed?: boolean;
  baseToken?: string | string[];
}

export interface PatternResult {
  guessesLog10: number;
  sequence: readonly Match[];
}

export interface PatternSearch {
  /** Finds the patterns in a text. `check` of zxcvbn-ts does this. */
  find: (text: string) => PatternResult;
  /** Words such as "the" and "you", which hold a sentence together. Lower case. */
  isSmallWord: (word: string) => boolean;
}

/** Longer passwords are cut here before the patterns are looked for, so that a pasted text cannot stop the page. */
export const MAX_CHECKED = 256;

const RATES: { id: GuessingScenario["id"]; perSecond: number }[] = [
  { id: "website", perSecond: 100 / 3600 },
  { id: "slow-hash", perSecond: 1e4 },
  { id: "fast-hash", perSecond: 1e10 },
];

/** Three random characters often read as a word with letters swapped or written backwards. That is chance, not a pattern. */
const isChance = (m: Match) => m.pattern === "dictionary" && m.token.length < 4 && Boolean(m.l33t || m.reversed);

function describe(m: Match): Pick<PasswordPart, "kind" | "why" | "hides"> {
  switch (isChance(m) ? "bruteforce" : m.pattern) {
    case "dictionary": {
      const list = m.dictionaryName ?? "";
      const rank = m.rank ?? Infinity;
      const name = /names/.test(list);
      const famous = list === "userInputs";
      const kind = famous || list.startsWith("passwords") ? "common" : name ? "name" : "word";
      const what = famous
        ? "A well-known example of a password"
        : kind === "common"
          ? rank <= 100
            ? "One of the 100 most used passwords"
            : rank <= 1000
              ? "One of the 1,000 most used passwords"
              : "On the list of common passwords"
          : kind === "name"
            ? "A name"
            : "A common word";
      const swaps = m.l33t ? ", with letters swapped for numbers or signs" : "";
      const back = m.reversed ? ", written backwards" : "";
      const tried = swaps || back ? ". Guessing programs try that too." : ".";
      return { kind, why: `${what}${swaps}${back}${tried}`, ...(swaps || back ? { hides: m.matchedWord } : {}) };
    }
    case "wordSequence":
      return { kind: "sequence", why: "Words that follow each other, such as numbers, days or months." };
    case "spatial":
      return { kind: "keyboard", why: "Keys that are next to each other on the keyboard." };
    case "repeat":
      return { kind: "repeat", why: "The same part again and again. Repeating it adds almost nothing." };
    case "sequence":
      return { kind: "sequence", why: "Letters or numbers in their normal order." };
    case "date":
      return { kind: "date", why: "A date. There are few of them, and birthdays are tried first." };
    case "regex":
      return { kind: "date", why: "A year. There are few of them, and recent ones are tried first." };
    case "separator":
      return { kind: "separator", why: "A sign between words." };
    default:
      return { kind: "unknown", why: "No pattern was found here." };
  }
}

/** How many different characters somebody picked from, judged by the kinds that are there. */
function poolOf(text: string): number {
  let pool = 0;
  if (/[a-z]/.test(text)) pool += 26;
  if (/[A-Z]/.test(text)) pool += 26;
  if (/\d/.test(text)) pool += 10;
  if (/[^A-Za-z0-9]/.test(text)) pool += 33;
  return pool;
}

/**
 * What a word in a passphrase costs, as a power of ten. A program that tries passphrases goes through a list of words:
 * the one in Password Generator has 2,048, and the one for five dice has 7,776. So a common word is not worth less than
 * the first, and a rare word is not worth more than half of the second.
 */
const WORD_AT_LEAST = Math.log10(2048);
const WORD_AT_MOST = Math.log10(7776 / 2);

const PIECES = /\p{L}+\d*|\d+/gu;
const HUMPS = /\p{Lu}?\p{Ll}+\d*|\p{Lu}+(?!\p{Ll})\d*|\d+/gu;

/**
 * Guesses for a program that puts words together: the words of a passphrase one by one, and a little for the signs
 * between them. A pattern search over the whole text can miss that "-fig-" is a short word between two signs.
 */
function guessesByWord(text: string, { find, isSmallWord }: PatternSearch): number {
  const plain = text.match(PIECES) ?? [];
  const signs = text.match(/[^\p{L}\d]+/gu) ?? [];
  const humps = text.match(HUMPS) ?? [];
  const long = humps.filter((p) => /\p{L}{3}/u.test(p)).join("").length;
  const pieces = signs.length > 0 ? plain : long >= text.length * 0.6 ? humps : [];
  if (pieces.length < 2) return Infinity;
  // Many small words make a sentence, and people pick those: "to be or not to be".
  const isSentence = pieces.filter((piece) => isSmallWord(piece.toLowerCase())).length >= pieces.length / 2;
  const seen = new Set<string>();
  let known = 0;
  const words = pieces.reduce((sum, piece) => {
    const word = piece.toLowerCase();
    // The same word again is a choice between the words that were there already.
    if (seen.has(word)) {
      if (word.length > 2) known++;
      return sum + Math.log10(seen.size);
    }
    seen.add(word);
    const { guessesLog10, sequence } = find(piece);
    const whole = sequence.length === 1 && sequence[0]?.pattern === "dictionary";
    if (isSmallWord(word) || (whole && word.length > 2)) known++;
    if (isSentence && isSmallWord(word)) return sum + Math.max(0.3, guessesLog10);
    if (whole) return sum + Math.min(Math.max(guessesLog10, WORD_AT_LEAST), WORD_AT_MOST);
    return sum + Math.max(1, guessesLog10);
  }, 0);
  // Random characters fall apart into pieces too. Those are not words.
  if (known < pieces.length / 2) return Infinity;
  // The first sign is a choice. The same one again is not.
  return words + [...new Set(signs)].reduce((sum, sign) => sum + Math.min(sign.length, 3), 0);
}

/**
 * Guesses for a program that joins what it knows, likely things first: a common password, a name and a year. zxcvbn adds
 * a large number for every further part, which rates "P@ssw0rd-michael1987" too well. Here p is the product of what the
 * n parts take, and there are about p * ln(p)^(n - 1) / (n - 1)! ways to join n parts with a product of up to p.
 */
function guessesByPart(sequence: readonly Match[]): number {
  const product = sequence.reduce((sum, m) => sum + (m.guessesLog10 ?? 0), 0);
  const ln = Math.max(1, product * Math.LN10);
  return sequence.reduce((sum, _, i) => (i === 0 ? sum : sum + Math.max(0, Math.log10(ln / i))), product);
}

const UNITS: [string, number][] = [
  ["less than a second", 1],
  ["seconds", 60],
  ["minutes", 3600],
  ["hours", 86_400],
  ["days", 2_629_800],
  ["months", 31_557_600],
  ["years", 3_155_760_000],
];

const LONGEST = "centuries or longer";

/** A time in words, without a number: the estimate is not good enough for one. */
function unitOf(logSeconds: number): string {
  for (const [name, below] of UNITS) if (logSeconds < Math.log10(below)) return name;
  return LONGEST;
}

/** The estimate can be off by a factor of ten to both sides. */
function timeRange(guesses: number, perSecond: number): string {
  const seconds = guesses - Math.log10(perSecond);
  const from = unitOf(seconds - 1);
  const to = unitOf(seconds + 1);
  if (from === to) return from;
  return to === LONGEST ? `${from} or longer` : `${from} to ${to}`;
}

function adviceFor(password: string, band: PasswordBand, parts: readonly PasswordPart[]): string[] {
  const has = (...kinds: PasswordPartKind[]) => parts.some((p) => kinds.includes(p.kind));
  const sentence = has("word", "name", "common") && (password.match(/\p{L}{2,}/gu) ?? []).length >= 4;
  const advice: string[] = [];
  if (band < 3) advice.push("Make it longer. 16 or more random characters, or six or more words picked at random, are hard to guess.");
  if (has("common") && band < 3) advice.push("Do not build on a common password. A number or a sign at the end is the first thing that guessing programs add.");
  if (parts.some((p) => p.hides)) advice.push("Swapping letters for numbers or signs helps little. Everybody uses the same swaps.");
  if (has("name", "date")) advice.push("Leave out names, dates and years, above all your own. People who know you try those first.");
  if (sentence) advice.push("Words only help when they were picked at random. A line from a song, a book or a saying is easy to guess, and this check does not know those.");
  if (/[^\p{ASCII}]/u.test(password)) advice.push("The word lists are English. A word or name in another language can be easier to guess than it says here.");
  advice.push("Use it for one account only.");
  return advice;
}

/** Reads a password with the patterns that `search` finds. Null for an empty one. */
export function explainPassword(password: string, search: PatternSearch): PasswordReport | null {
  if (!password) return null;
  const checked = password.slice(0, MAX_CHECKED);
  const { guessesLog10, sequence } = search.find(checked);
  const guesses = Math.max(0, Math.min(guessesLog10, guessesByPart(sequence), guessesByWord(checked, search)));
  const random = sequence.reduce((sum, m) => sum + (m.pattern === "bruteforce" ? m.token.length * Math.log10(poolOf(m.token)) : (m.guessesLog10 ?? 0)), 0);
  const band = BAND_STARTS.reduce<number>((best, start, i) => (guesses >= start ? i : best), 0) as PasswordBand;
  const parts: PasswordPart[] = [];
  for (const m of sequence) {
    const part: PasswordPart = { text: m.token, from: m.i + 1, to: m.j + 1, ...describe(m) };
    const last = parts.at(-1);
    if (last?.kind === "unknown" && part.kind === "unknown") {
      last.text += part.text;
      last.to = part.to;
    } else parts.push(part);
  }
  return {
    length: Array.from(password).length,
    band,
    guesses,
    guessesIfRandom: Math.max(guesses, random),
    parts,
    scenarios: RATES.map(({ id, perSecond }) => ({ id, perSecond, time: timeRange(guesses, perSecond) })),
    advice: adviceFor(password, band, parts),
  };
}

const NAMES = ["", "", "million", "billion", "trillion", "quadrillion", "quintillion"];

/** A number of guesses in words: "about 40 million", or "more than a quintillion" where nobody can picture it. */
export function guessesInWords(power: number): string {
  if (power >= 21) return "more than a sextillion";
  if (power < 1) return "fewer than 10";
  const group = Math.floor(power / 3);
  const lead = 10 ** Math.floor(power - group * 3 + 1e-9);
  return group < 2 ? `about ${(lead * 1000 ** group).toLocaleString("en-US")}` : `about ${lead} ${NAMES[group]}`;
}

/** Example passwords from cartoons and advice pages. They are long, but every guessing program knows them. */
const FAMOUS = ["correcthorsebatterystaple", "correct horse battery staple", "correct-horse-battery-staple", "tr0ub4dor&3", "troubador", "troubadour"];

let checker: Promise<(password: string) => PasswordReport | null> | null = null;

/** Loads the pattern search and its word lists once. They come from this site, and the password goes nowhere. */
export function loadPasswordChecker(): Promise<(password: string) => PasswordReport | null> {
  checker ??= import("./password-lists").then(
    ({ createPatternSearch, SMALL_WORDS }) => {
      const patterns = createPatternSearch();
      const small = new Set(SMALL_WORDS);
      const search: PatternSearch = { find: (text) => patterns.check(text, FAMOUS), isSmallWord: (word) => small.has(word) };
      return (password) => explainPassword(password, search);
    },
    (err: unknown) => {
      checker = null; // the next try loads again
      throw err;
    },
  );
  return checker;
}
