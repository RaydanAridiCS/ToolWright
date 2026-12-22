/**
 * The pattern search of zxcvbn-ts with the lists it looks in. Heavy: only `password-check.ts` may load this module, with
 * a dynamic import.
 *
 * The lists are imported one by one, because two that come with zxcvbn-ts have terms of their own: `commonWords` is under
 * ODC-BY and `wikipedia` is made from text under CC BY-SA. `diceware` states no licence. None of the three is used. The
 * English words come from SCOWL instead (see THIRD_PARTY_NOTICES.md).
 */
import { ZxcvbnFactory } from "@zxcvbn-ts/core";
// @ts-expect-error TS7016: the single lists ship no type declarations
import graphs from "@zxcvbn-ts/language-common/dist/adjacencyGraphs.json.mjs";
// @ts-expect-error TS7016
import passwords from "@zxcvbn-ts/language-common/dist/passwords.json.mjs";
// @ts-expect-error TS7016
import firstNames from "@zxcvbn-ts/language-en/dist/firstnames.json.mjs";
// @ts-expect-error TS7016
import lastNames from "@zxcvbn-ts/language-en/dist/lastnames.json.mjs";
// @ts-expect-error TS7016
import sequences from "@zxcvbn-ts/language-en/dist/wordSequences.json.mjs";
import { wordlist as passphraseWords } from "@scure/bip39/wordlists/english.js";
import american10 from "wordlist-english/american-words-10.json";
import american20 from "wordlist-english/american-words-20.json";
import american35 from "wordlist-english/american-words-35.json";
import american40 from "wordlist-english/american-words-40.json";
import american50 from "wordlist-english/american-words-50.json";
import british10 from "wordlist-english/british-words-10.json";
import british20 from "wordlist-english/british-words-20.json";
import british35 from "wordlist-english/british-words-35.json";
import british40 from "wordlist-english/british-words-40.json";
import british50 from "wordlist-english/british-words-50.json";
import english10 from "wordlist-english/english-words-10.json";
import english20 from "wordlist-english/english-words-20.json";
import english35 from "wordlist-english/english-words-35.json";
import english40 from "wordlist-english/english-words-40.json";
import english50 from "wordlist-english/english-words-50.json";

/** The small words that hold a sentence together. SCOWL sorts its groups by letter, so without this "the" would count as rare. */
export const SMALL_WORDS: readonly string[] =
  "the to of and a in is it you that he was for on are with as i his they be at one have this from or had by not but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them would like so these her him has look two more go see no could my than first been who its now find down did get come made may part over new take only little know me back give most very after just good our where much before right too mean old any same tell want does another here why ask went again off still should never yes please love am".split(" ");

/** Names of countries, as the browser writes them in English. "United States" is also looked for as one word. */
function countryNames(): string[] {
  const names = new Set<string>();
  const english = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
  const letters = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  for (const a of letters)
    for (const b of letters) {
      const name = english.of(a + b)?.toLowerCase();
      if (name) names.add(name).add(name.replace(/[^\p{L}]/gu, ""));
    }
  return [...names];
}

const words = () => {
  const levels = [
    [english10, american10, british10],
    [english20, american20, british20],
    [english35, american35, british35],
    [english40, american40, british40],
    [english50, american50, british50],
  ];
  // Words of two letters turn up in random characters all the time, so only the small words above have them.
  const found = levels.flatMap((level) => level.flat().map((word) => word.toLowerCase())).filter((word) => word.length > 2);
  return [...new Set([...SMALL_WORDS, ...passphraseWords, ...found])];
};

/** Most common first: the place in a list is the number of guesses that a word takes. */
export const createPatternSearch = () =>
  new ZxcvbnFactory({
    graphs: graphs as never,
    dictionary: {
      ...(sequences as Record<string, string[]>),
      passwords: passwords as string[],
      "firstnames-en": firstNames as string[],
      "lastnames-en": lastNames as string[],
      "countrynames-en": countryNames(),
      "words-en": words(),
    },
  });
