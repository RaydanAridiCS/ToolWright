/**
 * Letters of other alphabets that look like Latin ones. The pairs were checked against Unicode's list of confusable
 * characters (https://www.unicode.org/Public/security/latest/confusables.txt, version 18.0.0, read 2026-12-17) and are
 * limited to the ones that pass for the Latin letter in an ordinary font.
 */

export type Alphabet = "Latin" | "Greek" | "Cyrillic" | "Armenian";

/** Pairs written as "other letter, Latin letter", per alphabet. */
const PAIRS: Record<Exclude<Alphabet, "Latin">, string> = {
  Greek: "ΑAΒBΕEΖZΗHΙIΚKΜMΝNΟOΡPΤTΥYΧXαaγyιiνvοoρpυuϲcϳj",
  Cyrillic: "АAВBЕEКKМMНHОOРPСCТTУYХXЅSІIЈJѴVҮYԌGԚQԜWаaеeоoрpсcуyхxѕsіiјjѵvүyһhԁdԛqԝwӏlӀI",
  Armenian: "ՍUՏSՕOհhոnսuցgօo",
};

/** Unicode names in the order of PAIRS, without the alphabet. "C" stands for CAPITAL LETTER and "s" for SMALL LETTER. */
const NAMES: Record<Exclude<Alphabet, "Latin">, string> = {
  Greek: "C ALPHA|C BETA|C EPSILON|C ZETA|C ETA|C IOTA|C KAPPA|C MU|C NU|C OMICRON|C RHO|C TAU|C UPSILON|C CHI|s ALPHA|s GAMMA|s IOTA|s NU|s OMICRON|s RHO|s UPSILON|LUNATE SIGMA SYMBOL|LETTER YOT",
  Cyrillic: "C A|C VE|C IE|C KA|C EM|C EN|C O|C ER|C ES|C TE|C U|C HA|C DZE|C BYELORUSSIAN-UKRAINIAN I|C JE|C IZHITSA|C STRAIGHT U|C KOMI SJE|C QA|C WE|s A|s IE|s O|s ER|s ES|s U|s HA|s DZE|s BYELORUSSIAN-UKRAINIAN I|s JE|s IZHITSA|s STRAIGHT U|s SHHA|s KOMI DE|s QA|s WE|s PALOCHKA|LETTER PALOCHKA",
  Armenian: "C SEH|C TIWN|C OH|s HO|s VO|s SEH|s CO|s OH",
};

const TO_LATIN = new Map<string, { latin: string; name: string }>();
const FROM_LATIN: Record<string, Map<string, string>> = {};
for (const [alphabet, pairs] of Object.entries(PAIRS) as [Exclude<Alphabet, "Latin">, string][]) {
  const back = new Map<string, string>();
  const letters = Array.from(pairs);
  const names = NAMES[alphabet].split("|").map((n) => `${alphabet.toUpperCase()} ${n.replace(/^C /, "CAPITAL LETTER ").replace(/^s /, "SMALL LETTER ")}`);
  for (let i = 0; i + 1 < letters.length; i += 2) {
    const [other, latin] = [letters[i]!, letters[i + 1]!];
    TO_LATIN.set(other, { latin, name: names[i / 2]! });
    if (!back.has(latin)) back.set(latin, other);
  }
  FROM_LATIN[alphabet] = back;
}

/** The Latin letter this one looks like ("а" from the Cyrillic alphabet looks like "a"), or undefined. */
export const latinLookAlike = (letter: string): string | undefined => TO_LATIN.get(letter)?.latin;

/** The Unicode name of a letter in the table, or of a plain Latin letter. */
export const letterName = (letter: string): string => TO_LATIN.get(letter)?.name ?? `LATIN ${letter === letter.toUpperCase() ? "CAPITAL" : "SMALL"} LETTER ${letter.toUpperCase()}`;

export function alphabetOf(letter: string): Alphabet | null {
  if (/\p{Script=Latin}/u.test(letter)) return "Latin";
  if (/\p{Script=Cyrillic}/u.test(letter)) return "Cyrillic";
  if (/\p{Script=Greek}/u.test(letter)) return "Greek";
  if (/\p{Script=Armenian}/u.test(letter)) return "Armenian";
  return null;
}

/** Replaces every look-alike letter by the Latin one. For comparing names, not for showing text. */
export const toLatinLookAlikes = (text: string): string => Array.from(text, (c) => latinLookAlike(c) ?? c).join("");

export interface LookAlike {
  /** Position in the word, in UTF-16 units. */
  index: number;
  letter: string;
  /** The alphabet the letter belongs to. */
  alphabet: Alphabet;
  /** The letter of the word's main alphabet it looks like. */
  looksLike: string;
}

/**
 * Finds the odd letters out in one word that mixes alphabets: "раypal" with a Cyrillic р and а. Returns nothing for a
 * word in a single alphabet, and nothing when the mix is an ordinary one, such as "SMSка" or "kΩ", because then not every
 * letter of the smaller group has a look-alike.
 */
export function findLookAlikes(word: string): LookAlike[] {
  const letters: { index: number; letter: string; alphabet: Alphabet }[] = [];
  const counts = new Map<Alphabet, number>();
  let index = 0;
  for (const letter of word) {
    const alphabet = alphabetOf(letter);
    if (alphabet) {
      letters.push({ index, letter, alphabet });
      counts.set(alphabet, (counts.get(alphabet) ?? 0) + 1);
    }
    index += letter.length;
  }
  if (counts.size < 2) return [];
  // An acronym in Latin capitals with an ending in another alphabet ("SMSка", "PDFа") is how people write.
  if (/^[A-Z0-9]{2,}[^\p{Script=Latin}]{1,4}$/u.test(word)) return [];

  const found: LookAlike[] = [];
  for (const other of ["Cyrillic", "Greek", "Armenian"] as const) {
    const n = counts.get(other) ?? 0;
    const latin = counts.get("Latin") ?? 0;
    if (!n || !latin) continue;
    // Short Greek and Latin mixes are usually formulas ("ρV", "νt").
    if (other === "Greek" && n + latin < 4) continue;
    const small = latin >= n ? other : "Latin";
    const odd = letters.filter((l) => l.alphabet === small);
    const matches = odd.map((l) => (small === "Latin" ? FROM_LATIN[other]!.get(l.letter) : latinLookAlike(l.letter)));
    if (matches.every((m): m is string => m !== undefined)) odd.forEach((l, i) => found.push({ ...l, looksLike: matches[i] as string }));
  }
  return found.sort((a, b) => a.index - b.index);
}
