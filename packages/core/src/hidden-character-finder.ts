/**
 * Finds characters in a text that nobody sees, or that are not what they look like, and says what each one does.
 * Character names come from the Unicode Character Database. Characters that belong where they are (a joiner inside an
 * emoji, a half-space in Persian) are reported apart with the reason, and cleaning leaves them alone unless asked.
 */
import { findLookAlikes, letterName } from "./look-alikes";

export type HiddenGroup = "zero-width" | "space" | "direction" | "tag" | "variation" | "control" | "look-alike";

export const HIDDEN_GROUPS: { id: HiddenGroup; name: string; about: string }[] = [
  { id: "zero-width", name: "Zero-width characters", about: "Take up no room, so nobody sees them. They split words for a search, break code and can carry hidden data." },
  { id: "space", name: "Unusual spaces", about: "Look like a normal space, but a search, a form or a program does not treat them as one." },
  { id: "direction", name: "Direction controls", about: "Change the order in which text is shown, so it can read differently from what it contains." },
  { id: "tag", name: "Tag characters", about: "An invisible copy of the keyboard letters. A whole message can be written in them for a program to read." },
  { id: "variation", name: "Variation selectors", about: "Pick a style for the character before them. Loose ones and long rows of them do nothing visible and can carry data." },
  { id: "control", name: "Other control characters", about: "Leftover instructions for old devices, unusual line breaks and characters without an agreed meaning." },
  { id: "look-alike", name: "Look-alike letters", about: "Letters from another alphabet inside a word. They look the same to a person and different to a computer." },
];

export interface HiddenFinding {
  /** Start in the text, in UTF-16 units, and the length of the whole run. */
  index: number;
  length: number;
  /** How many characters the run has. */
  count: number;
  codePoint: number;
  /** Unicode name, for example "ZERO WIDTH SPACE". */
  name: string;
  group: HiddenGroup;
  /** Short visible stand-in, for example "ZWSP". */
  label: string;
  effect: string;
  /** What cleaning puts in its place. Empty when it is simply removed. */
  replacement: string;
  /** The text hidden in a run of tag characters. */
  message?: string;
  /** Why this one belongs where it is. Set only for characters that cleaning leaves alone. */
  belongs?: string;
}

export interface HiddenScan {
  /** Characters worth a look, in the order of the text. */
  findings: HiddenFinding[];
  /** Characters that belong where they are, with the reason. */
  leftAlone: HiddenFinding[];
  /** Number of characters per group, findings only. */
  counts: Record<HiddenGroup, number>;
  total: number;
}

export const codePointLabel = (codePoint: number) => `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;

type Entry = [label: string, name: string, effect: string];

const ZERO_WIDTH: Record<number, Entry> = {
  0x00ad: ["SHY", "SOFT HYPHEN", "Marks where a word may be hyphenated. It shows only at the end of a line and hides the word from a search."],
  0x034f: ["CGJ", "COMBINING GRAPHEME JOINER", "Has no visible form. It can make two equal-looking words compare as different."],
  0x115f: ["HCF", "HANGUL CHOSEONG FILLER", "An empty Korean letter part. It counts as a letter but shows nothing."],
  0x1160: ["HJF", "HANGUL JUNGSEONG FILLER", "An empty Korean letter part. It counts as a letter but shows nothing."],
  0x180e: ["MVS", "MONGOLIAN VOWEL SEPARATOR", "Used in Mongolian. Elsewhere it is an invisible break inside a word."],
  0x200b: ["ZWSP", "ZERO WIDTH SPACE", "Allows a line break without showing a space. It splits a word for a search or a program."],
  0x200c: ["ZWNJ", "ZERO WIDTH NON-JOINER", "Keeps two letters from joining. Between Latin letters it does nothing visible."],
  0x200d: ["ZWJ", "ZERO WIDTH JOINER", "Joins two characters. Between Latin letters it does nothing visible."],
  0x2060: ["WJ", "WORD JOINER", "Forbids a line break at this point and shows nothing."],
  0x2061: ["FA", "FUNCTION APPLICATION", "An invisible sign from mathematics."],
  0x2062: ["IT", "INVISIBLE TIMES", "An invisible sign from mathematics."],
  0x2063: ["IS", "INVISIBLE SEPARATOR", "An invisible sign from mathematics."],
  0x2064: ["IP", "INVISIBLE PLUS", "An invisible sign from mathematics."],
  0x3164: ["HF", "HANGUL FILLER", "An empty Korean letter. It counts as a letter but shows nothing, so a name can look blank."],
  0xfeff: ["BOM", "ZERO WIDTH NO-BREAK SPACE", "Also called a byte order mark. It belongs at the start of some files and is a stray character anywhere else."],
  0xffa0: ["HHF", "HALFWIDTH HANGUL FILLER", "An empty Korean letter. It counts as a letter but shows nothing."],
};

const SPACES: Record<number, Entry> = Object.fromEntries(
  (
    [
      [0x00a0, "NBSP", "NO-BREAK SPACE"],
      [0x1680, "OGSP", "OGHAM SPACE MARK"],
      [0x2000, "NQSP", "EN QUAD"],
      [0x2001, "MQSP", "EM QUAD"],
      [0x2002, "ENSP", "EN SPACE"],
      [0x2003, "EMSP", "EM SPACE"],
      [0x2004, "3MSP", "THREE-PER-EM SPACE"],
      [0x2005, "4MSP", "FOUR-PER-EM SPACE"],
      [0x2006, "6MSP", "SIX-PER-EM SPACE"],
      [0x2007, "FSP", "FIGURE SPACE"],
      [0x2008, "PSP", "PUNCTUATION SPACE"],
      [0x2009, "THSP", "THIN SPACE"],
      [0x200a, "HSP", "HAIR SPACE"],
      [0x202f, "NNBSP", "NARROW NO-BREAK SPACE"],
      [0x205f, "MMSP", "MEDIUM MATHEMATICAL SPACE"],
      [0x2800, "BRSP", "BRAILLE PATTERN BLANK"],
      [0x3000, "IDSP", "IDEOGRAPHIC SPACE"],
    ] as const
  ).map(([cp, label, name]) => [cp, [label, name, name.includes("NO-BREAK") ? "Looks like a space but keeps the words on one line. A search for a normal space does not find it." : "Looks like a space of a special width. A search for a normal space does not find it."]]),
);

const DIRECTION: Record<number, Entry> = {
  0x061c: ["ALM", "ARABIC LETTER MARK", "An invisible mark that affects the order of the characters next to it."],
  0x200e: ["LRM", "LEFT-TO-RIGHT MARK", "An invisible mark that affects the order of the characters next to it."],
  0x200f: ["RLM", "RIGHT-TO-LEFT MARK", "An invisible mark that affects the order of the characters next to it."],
  0x202a: ["LRE", "LEFT-TO-RIGHT EMBEDDING", "Starts a stretch that is laid out left to right."],
  0x202b: ["RLE", "RIGHT-TO-LEFT EMBEDDING", "Starts a stretch that is laid out right to left."],
  0x202c: ["PDF", "POP DIRECTIONAL FORMATTING", "Ends a stretch with its own direction."],
  0x202d: ["LRO", "LEFT-TO-RIGHT OVERRIDE", "Forces every character after it to run left to right, whatever it is."],
  0x202e: ["RLO", "RIGHT-TO-LEFT OVERRIDE", "Shows the characters after it in reverse order. It is used to disguise file names and code."],
  0x2066: ["LRI", "LEFT-TO-RIGHT ISOLATE", "Starts a separate stretch that is laid out left to right."],
  0x2067: ["RLI", "RIGHT-TO-LEFT ISOLATE", "Starts a separate stretch that is laid out right to left."],
  0x2068: ["FSI", "FIRST STRONG ISOLATE", "Starts a separate stretch whose direction depends on its first letter."],
  0x2069: ["PDI", "POP DIRECTIONAL ISOLATE", "Ends a separate stretch with its own direction."],
};

const OVERRIDE = /[\u202D\u202E]/;

const CONTROL_NAMES =
  "NULL|START OF HEADING|START OF TEXT|END OF TEXT|END OF TRANSMISSION|ENQUIRY|ACKNOWLEDGE|ALERT|BACKSPACE|CHARACTER TABULATION|LINE FEED|LINE TABULATION|FORM FEED|CARRIAGE RETURN|SHIFT OUT|SHIFT IN|DATA LINK ESCAPE|DEVICE CONTROL ONE|DEVICE CONTROL TWO|DEVICE CONTROL THREE|DEVICE CONTROL FOUR|NEGATIVE ACKNOWLEDGE|SYNCHRONOUS IDLE|END OF TRANSMISSION BLOCK|CANCEL|END OF MEDIUM|SUBSTITUTE|ESCAPE|INFORMATION SEPARATOR FOUR|INFORMATION SEPARATOR THREE|INFORMATION SEPARATOR TWO|INFORMATION SEPARATOR ONE".split(
    "|",
  );
const CONTROL_LABELS = "NUL SOH STX ETX EOT ENQ ACK BEL BS TAB LF VT FF CR SO SI DLE DC1 DC2 DC3 DC4 NAK SYN ETB CAN EM SUB ESC FS GS RS US".split(" ");

const OTHER_CONTROL: Record<number, Entry> = {
  0x007f: ["DEL", "DELETE", "A leftover instruction for old devices. It shows nothing or an empty box."],
  0x0085: ["NEL", "NEXT LINE", "An unusual line break that many programs do not recognise."],
  0x2028: ["LS", "LINE SEPARATOR", "An unusual line break that many programs do not recognise."],
  0x2029: ["PS", "PARAGRAPH SEPARATOR", "An unusual paragraph break that many programs do not recognise."],
  0x206a: ["ISS", "INHIBIT SYMMETRIC SWAPPING", "An outdated formatting instruction. It shows nothing."],
  0x206b: ["ASS", "ACTIVATE SYMMETRIC SWAPPING", "An outdated formatting instruction. It shows nothing."],
  0x206c: ["IAFS", "INHIBIT ARABIC FORM SHAPING", "An outdated formatting instruction. It shows nothing."],
  0x206d: ["AAFS", "ACTIVATE ARABIC FORM SHAPING", "An outdated formatting instruction. It shows nothing."],
  0x206e: ["NADS", "NATIONAL DIGIT SHAPES", "An outdated formatting instruction. It shows nothing."],
  0x206f: ["NODS", "NOMINAL DIGIT SHAPES", "An outdated formatting instruction. It shows nothing."],
  0xfff9: ["IAA", "INTERLINEAR ANNOTATION ANCHOR", "Marks a note between the lines. It shows nothing in most programs."],
  0xfffa: ["IAS", "INTERLINEAR ANNOTATION SEPARATOR", "Marks a note between the lines. It shows nothing in most programs."],
  0xfffb: ["IAT", "INTERLINEAR ANNOTATION TERMINATOR", "Marks a note between the lines. It shows nothing in most programs."],
  0xfffc: ["OBJ", "OBJECT REPLACEMENT CHARACTER", "Stands where a picture or another object was when the text was copied."],
};
const LINE_BREAKS = new Set([0x0085, 0x2028, 0x2029]);

/** The three flags Unicode recommends that are spelled with tag characters: England, Scotland and Wales. */
const TAG_FLAGS = new Set(["gbeng", "gbsct", "gbwls"]);

const isTag = (cp: number) => cp >= 0xe0000 && cp <= 0xe007f;
const isVariation = (cp: number) => (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef) || (cp >= 0x180b && cp <= 0x180d) || cp === 0x180f;
const isPrivate = (cp: number) => (cp >= 0xe000 && cp <= 0xf8ff) || cp >= 0xf0000;

const PICTOGRAPH = /\p{Extended_Pictographic}/u;
/** Scripts in which the joiner and the non-joiner are part of normal spelling. */
const JOINING_SCRIPT =
  /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const RTL_LETTER = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3001-\u303F\uFF00-\uFF60]/u;
const WORD = /[\p{L}\p{M}\p{N}]+/gu;
/** Anything a quick look can rule out: most texts have none of these, and then there is nothing to walk through. */
const ANY_HIDDEN =
  // Every character here is meant on its own, so the rule about combined ones does not apply.
  // eslint-disable-next-line no-control-regex, no-misleading-character-class
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uD800-\uDFFF\uE000-\uF8FF\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFC]/;

const before = (text: string, index: number): string => {
  if (index <= 0) return "";
  const low = text.charCodeAt(index - 1);
  const pair = low >= 0xdc00 && low <= 0xdfff && index >= 2;
  return pair ? text.slice(index - 2, index) : text[index - 1]!;
};
const after = (text: string, index: number): string => (index < text.length ? String.fromCodePoint(text.codePointAt(index)!) : "");

/** The plain text of tag characters: each one stands for an ASCII character. */
export function decodeTagCharacters(run: string): string {
  let out = "";
  for (const c of run) {
    const cp = c.codePointAt(0)!;
    if (cp >= 0xe0020 && cp <= 0xe007e) out += String.fromCharCode(cp - 0xe0000);
  }
  return out;
}

/** True when the line around a position has letters that run right to left. */
function lineIsRightToLeft(text: string, index: number, cache: { start: number; end: number; rtl: boolean; override: boolean }): boolean {
  if (index < cache.start || index >= cache.end) {
    const start = text.lastIndexOf("\n", index - 1) + 1;
    const next = text.indexOf("\n", index);
    const line = text.slice(start, next < 0 ? text.length : next);
    Object.assign(cache, { start, end: start + line.length + 1, rtl: RTL_LETTER.test(line), override: OVERRIDE.test(line) });
  }
  return cache.rtl;
}

export function scanHiddenCharacters(text: string): HiddenScan {
  const all: HiddenFinding[] = [];
  if (ANY_HIDDEN.test(text)) walk(text, all);
  for (const match of text.matchAll(WORD)) {
    const word = match[0];
    // Only a word with a letter outside ASCII can mix alphabets.
    // eslint-disable-next-line no-control-regex
    if (!/[^\u0000-\u024F]/.test(word)) continue;
    for (const l of findLookAlikes(word)) {
      all.push({
        index: match.index + l.index,
        length: l.letter.length,
        count: 1,
        codePoint: l.letter.codePointAt(0)!,
        name: letterName(l.letter),
        group: "look-alike",
        label: l.letter,
        effect: `A letter from the ${l.alphabet} alphabet that looks like "${l.looksLike}", in the word "${word.slice(0, 40)}".`,
        replacement: l.looksLike,
      });
    }
  }
  all.sort((a, b) => a.index - b.index);

  const findings = all.filter((f) => !f.belongs);
  const counts = Object.fromEntries(HIDDEN_GROUPS.map((g) => [g.id, 0])) as Record<HiddenGroup, number>;
  for (const f of findings) counts[f.group] += f.count;
  return { findings, leftAlone: all.filter((f) => f.belongs), counts, total: findings.reduce((n, f) => n + f.count, 0) };
}

function walk(text: string, out: HiddenFinding[]): void {
  const line = { start: 0, end: -1, rtl: false, override: false };
  let i = 0;
  while (i < text.length) {
    const cp = text.codePointAt(i)!;
    const size = cp > 0xffff ? 2 : 1;

    if (isTag(cp)) {
      let end = i;
      let count = 0;
      while (end < text.length && isTag(text.codePointAt(end)!)) {
        end += 2;
        count++;
      }
      const run = text.slice(i, end);
      const message = decodeTagCharacters(run);
      const flag = before(text, i) === "\u{1F3F4}" && run.endsWith("\u{E007F}") && count === message.length + 1 && TAG_FLAGS.has(message);
      out.push({
        index: i, length: end - i, count, codePoint: cp, name: count > 1 ? "TAG CHARACTERS" : "TAG CHARACTER", group: "tag", label: "TAG", replacement: "",
        effect: message ? "Invisible letters that spell out a hidden message." : "Invisible characters without a message.",
        ...(message ? { message } : {}),
        ...(flag ? { belongs: "These spell the region of a flag emoji (England, Scotland or Wales)." } : {}),
      });
      i = end;
      continue;
    }

    if (isVariation(cp)) {
      let end = i;
      let count = 0;
      while (end < text.length && isVariation(text.codePointAt(end)!)) {
        end += text.codePointAt(end)! > 0xffff ? 2 : 1;
        count++;
      }
      const belongs = count === 1 ? variationBelongs(cp, before(text, i), after(text, end)) : undefined;
      const number = cp >= 0xe0100 ? cp - 0xe0100 + 17 : cp - 0xfe00 + 1;
      out.push({
        index: i, length: end - i, count, codePoint: cp, group: "variation", label: count > 1 ? `VS ×${count}` : "VS", replacement: "",
        name: cp >= 0x180b && cp <= 0x180f ? "MONGOLIAN FREE VARIATION SELECTOR" : `VARIATION SELECTOR-${number}`,
        effect: count > 1 ? "A row of them has no use in normal text and can carry hidden data." : "Asks for a special form of the character before it, which has none here.",
        ...(belongs ? { belongs } : {}),
      });
      i = end;
      continue;
    }

    const single = describe(text, i, cp, line);
    if (single) {
      // The same character several times in a row is one finding.
      let count = 1;
      if (!single.belongs) while (text.codePointAt(i + count * size) === cp) count++;
      out.push({ index: i, length: count * size, count, codePoint: cp, ...single });
      i += count * size;
    } else i += size;
  }
}

type Described = Pick<HiddenFinding, "name" | "group" | "label" | "effect" | "replacement" | "belongs">;

const make = (group: HiddenGroup, [label, name, effect]: Entry, replacement: string, belongs?: string): Described => ({ group, label, name, effect, replacement, ...(belongs ? { belongs } : {}) });

function describe(text: string, i: number, cp: number, line: { start: number; end: number; rtl: boolean; override: boolean }): Described | null {
  // Ordinary text: printable ASCII, tab and line breaks, and the bulk of the letters.
  if (cp >= 0x20 && cp < 0x7f) return null;
  if (cp === 9 || cp === 10 || cp === 13) return null;

  const zero = ZERO_WIDTH[cp];
  if (zero) {
    const prev = before(text, i);
    const next = after(text, i + 1);
    let belongs: string | undefined;
    if (cp === 0x200d && (PICTOGRAPH.test(prev) || prev === "\uFE0F" || /\p{Emoji_Modifier}/u.test(prev)) && PICTOGRAPH.test(next)) belongs = "It joins two pictures into one emoji.";
    else if ((cp === 0x200c || cp === 0x200d) && JOINING_SCRIPT.test(prev) && ZERO_WIDTH[next.codePointAt(0) ?? 0] === undefined) belongs = "It is part of the spelling in Arabic, Persian and Indic scripts.";
    else if (cp === 0x180e && /\p{Script=Mongolian}/u.test(prev)) belongs = "It is part of the spelling in Mongolian.";
    return make("zero-width", zero, "", belongs);
  }

  const space = SPACES[cp];
  if (space) {
    const prev = before(text, i);
    const next = after(text, i + 1);
    let belongs: string | undefined;
    if ((cp === 0x202f || cp === 0x00a0 || cp === 0x2009) && ((/[;:!?»›%€]/.test(next) && /[\p{L}\p{N}\p{Pe}\p{Pf}.…]/u.test(prev)) || /[«‹]/.test(prev))) belongs = "French puts a small space that does not break before ; : ! ? and inside « ».";
    else if (cp === 0x3000 && (EAST_ASIAN.test(prev) || EAST_ASIAN.test(next))) belongs = "It is the normal space in Chinese and Japanese text.";
    else if (cp === 0x2800 && (/\p{Script=Braille}/u.test(prev.replace("\u2800", "")) || /\p{Script=Braille}/u.test(next.replace("\u2800", "")))) belongs = "It is the space of Braille text.";
    return make("space", space, " ", belongs);
  }

  const direction = DIRECTION[cp];
  if (direction) {
    const rtl = lineIsRightToLeft(text, i, line);
    const belongs = rtl && !line.override ? "It keeps the order right in a line with Arabic, Hebrew or another right-to-left script." : undefined;
    return make("direction", direction, "", belongs);
  }

  const other = OTHER_CONTROL[cp];
  if (other) return make("control", other, LINE_BREAKS.has(cp) ? "\n" : "");
  if (cp < 0x20) return make("control", [CONTROL_LABELS[cp]!, CONTROL_NAMES[cp]!, "A leftover instruction for old devices. It shows nothing or an empty box."], "");
  if (cp < 0xa0) return make("control", ["CTRL", "CONTROL CHARACTER", "Usually a sign that the text was read with the wrong encoding."], "");
  if (isPrivate(cp)) return make("control", ["PUA", "PRIVATE-USE CHARACTER", "Has no agreed meaning. It shows as an empty box, as nothing, or as a symbol of one font or one website."], "");
  if (cp >= 0xd800 && cp <= 0xdfff) return make("control", ["HALF", "LONE SURROGATE", "Half of a character. The other half was lost when the text was cut."], "");
  return null;
}

function variationBelongs(cp: number, prev: string, next: string): string | undefined {
  if (cp === 0xfe0e || cp === 0xfe0f) {
    if (/[0-9#*]/.test(prev)) return next === "\u20E3" ? "It is part of a keycap emoji." : undefined;
    return /\p{Emoji}/u.test(prev) ? "It chooses between the colour and the plain form of an emoji." : undefined;
  }
  if (cp >= 0x180b && cp <= 0x180f) return /\p{Script=Mongolian}/u.test(prev) ? "It picks a letter form in Mongolian." : undefined;
  return /[\p{Script=Han}\p{Sm}\p{Script=Myanmar}\p{Script=Phags_Pa}]/u.test(prev) ? "It picks a form of the character before it." : undefined;
}

export interface CleanHiddenOptions {
  /** Groups to clean. Every group when left out. */
  groups?: Iterable<HiddenGroup>;
  /** Also change the characters that belong where they are. Default false. */
  alsoLeftAlone?: boolean;
}

/**
 * Removes the chosen groups. Unusual spaces become a normal space and unusual line breaks a normal one, because taking
 * them out would join two words; a look-alike letter becomes the letter it looks like.
 */
export function cleanHiddenCharacters(text: string, options: CleanHiddenOptions = {}): { text: string; changed: number } {
  const groups = new Set(options.groups ?? HIDDEN_GROUPS.map((g) => g.id));
  const scan = scanHiddenCharacters(text);
  const targets = (options.alsoLeftAlone ? [...scan.findings, ...scan.leftAlone].sort((a, b) => a.index - b.index) : scan.findings).filter((f) => groups.has(f.group));
  const parts: string[] = [];
  let at = 0;
  let changed = 0;
  for (const f of targets) {
    parts.push(text.slice(at, f.index), f.replacement.repeat(f.group === "look-alike" ? 1 : f.count));
    at = f.index + f.length;
    changed += f.count;
  }
  parts.push(text.slice(at));
  return { text: parts.join(""), changed };
}
