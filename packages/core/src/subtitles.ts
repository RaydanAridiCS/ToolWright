/**
 * Reads, checks, moves and writes subtitles as SRT and WebVTT. Times are whole milliseconds and can be below zero after
 * a shift: that is reported and never cut off in silence.
 *
 * The text of a cue is kept the way SRT writes it: tags such as <i> are markup, and every other sign stands for itself.
 * WebVTT writes some signs as &amp; or &lt;, so its text is changed when it is read and changed back when it is written.
 */
import { FileLimitError } from "./file-limits";

export type SubtitleFormat = "srt" | "vtt";

export interface Cue {
  /** The place in the file as it was opened, from 0. It stays when cues are moved. A new cue needs a higher number. */
  id: number;
  start: number;
  end: number;
  text: string;
  /** A WebVTT name for the cue. The numbers of an SRT file are not kept, they are written anew. */
  name?: string;
  /** What stands behind the times. In WebVTT these are settings such as "line:0 align:start". */
  settings?: string;
  /** The text as it stands in a WebVTT file. It is written again as long as nobody changed the text. */
  raw?: { text: string; payload: string };
}

export interface VttBlock {
  kind: "note" | "style" | "region";
  text: string;
  /** The id of the cue below the block. 0 is the top of the file. */
  before: number;
}

export interface Subtitles {
  format: SubtitleFormat;
  cues: Cue[];
  /** Lines at the top of a WebVTT file: what stands behind WEBVTT, and lines such as "Language: ar". */
  head: string;
  blocks: VttBlock[];
  /** Cues in an SRT file without a number, or with one that does not follow the number before it. */
  wrongNumbers: number;
}

export const MAX_CUES = 20_000;

/* Times --------------------------------------------------------------------------------------------------------- */

const TIME = String.raw`(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3})\d*)?`;
const TIMING = new RegExp(String.raw`^\s*${TIME}\s*-{1,3}>\s*${TIME}(?:\s+(\S.*?))?\s*$`);
const ONE_TIME = new RegExp(String.raw`^\s*([-−+]?)\s*${TIME}\s*$`);

const toMs = (hours: string | undefined, minutes: string | undefined, seconds: string | undefined, part: string | undefined) =>
  (Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000 + Number((part ?? "").padEnd(3, "0") || 0);

/** Reads "01:10", "00:01:10,5", "1:02:03.250" or a number of seconds such as "70.5". Null when it is none of them. */
export function parseTime(text: string): number | null {
  const time = ONE_TIME.exec(text);
  if (time) return (time[1] === "-" || time[1] === "−" ? -1 : 1) * toMs(time[2], time[3], time[4], time[5]);
  const seconds = /^\s*([-−+]?)\s*(\d{1,7}(?:[.,]\d+)?|[.,]\d+)\s*$/.exec(text);
  if (!seconds) return null;
  return Math.round(Number((seconds[2] as string).replace(",", ".")) * 1000) * (seconds[1] === "-" || seconds[1] === "−" ? -1 : 1) || 0;
}

/** Hours, minutes, seconds and milliseconds, with a comma for SRT and a point for WebVTT. */
export function formatTime(ms: number, format: SubtitleFormat): string {
  const whole = Math.abs(Math.round(ms));
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${ms < 0 ? "-" : ""}${two(whole / 3_600_000)}:${two((whole / 60_000) % 60)}:${two((whole / 1000) % 60)}${format === "srt" ? "," : "."}${String(whole % 1000).padStart(3, "0")}`;
}

/* Markup -------------------------------------------------------------------------------------------------------- */

/** Tags that WebVTT knows, and the times inside a cue that make words appear one after another. */
const VTT_TAG = /<\/?(?:b|i|u|c|v|lang|ruby|rt)(?:[.\s][^<>]*)?>|<(?:\d{2,}:)?\d{2}:\d{2}\.\d{3}>/gi;
/** Tags that SRT players know. The curly ones come from another format and set the place on the screen. */
const SRT_TAG = /<\/?(?:b|i|u|s|font)(?:\s[^<>]*)?>|\{\\[^{}]*\}/gi;
const BOTH = new RegExp(`${VTT_TAG.source}|${SRT_TAG.source}`, "gi");

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", nbsp: "\u00a0", lrm: "\u200e", rlm: "\u200f" };
const fromVtt = (payload: string) => payload.replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name: string) => ENTITIES[name] as string);

/** Runs one function over the tags and another over the text between them. */
function mapMarkup(text: string, onTag: (tag: string) => string, onText: (text: string) => string): string {
  let out = "";
  let at = 0;
  for (const { 0: tag, index } of text.matchAll(BOTH)) {
    out += onText(text.slice(at, index)) + onTag(tag);
    at = index + tag.length;
  }
  return out + onText(text.slice(at));
}

const isPlainTag = (tag: string) => /^<\/?[biu]>$/i.test(tag);
const WHOLE_VTT_TAG = new RegExp(`^(?:${VTT_TAG.source})$`, "i");
const isVttTag = (tag: string) => WHOLE_VTT_TAG.test(tag);

const vttText = (text: string) =>
  mapMarkup(
    text,
    (tag) => (isVttTag(tag) ? tag.replace(/^<\/?[a-z]+/i, (name) => name.toLowerCase()) : ""),
    (part) => part.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/-->/g, "--&gt;"),
  );
const srtText = (text: string) => mapMarkup(text, (tag) => (isVttTag(tag) && !isPlainTag(tag) ? "" : tag), (part) => part);

/** The words alone, without tags. */
export const plainText = (text: string): string => mapMarkup(text, () => "", (part) => part);

const withoutBlankLines = (text: string) =>
  text
    .split("\n")
    .filter((line) => line.trim())
    .join("\n");

/* Reading ------------------------------------------------------------------------------------------------------- */

export function parseSubtitles(source: string): Subtitles {
  const lines = source.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const subtitles = /^WEBVTT(?:[ \t]|$)/.test(lines[0] ?? "") ? parseVtt(lines) : parseSrt(lines);
  if (subtitles.cues.length > MAX_CUES) throw new FileLimitError(`This file has ${subtitles.cues.length.toLocaleString("en-US")} subtitles. This page works with up to ${MAX_CUES.toLocaleString("en-US")}.`);
  return subtitles;
}

/** Goes by the lines with times, because files in the wild have missing numbers, missing gaps and extra gaps. */
function parseSrt(lines: readonly string[]): Subtitles {
  const cues: Cue[] = [];
  let wrongNumbers = 0;
  let last = 0;
  const timings = lines.flatMap((line, at) => {
    const match = TIMING.exec(line);
    if (!match) return [];
    const numbered = at > 0 && /^\s*\d+\s*$/.test(lines[at - 1] as string);
    return [{ at, match, numbered }];
  });
  timings.forEach(({ at, match, numbered }, i) => {
    const next = timings[i + 1];
    const text = lines.slice(at + 1, next ? next.at - (next.numbered && next.at - 1 > at ? 1 : 0) : lines.length);
    while (text.length && !(text[0] as string).trim()) text.shift();
    while (text.length && !(text.at(-1) as string).trim()) text.pop();
    const number = numbered ? Number(lines[at - 1]) : NaN;
    if (number !== last + 1) wrongNumbers++;
    last = numbered ? number : last + 1;
    const cue: Cue = { id: i, start: toMs(match[1], match[2], match[3], match[4]), end: toMs(match[5], match[6], match[7], match[8]), text: text.join("\n") };
    if (match[9]) cue.settings = match[9];
    cues.push(cue);
  });
  return { format: "srt", cues, head: "", blocks: [], wrongNumbers };
}

function parseVtt(lines: readonly string[]): Subtitles {
  const out: Subtitles = { format: "vtt", cues: [], head: "", blocks: [], wrongNumbers: 0 };
  let at = 0;
  const head: string[] = [(lines[at++] as string).slice(6).trim()];
  // Some programs leave out the empty line under the head.
  while (at < lines.length && lines[at] !== "" && !TIMING.test(lines[at] as string) && !TIMING.test(lines[at + 1] ?? "")) head.push(lines[at++] as string);
  out.head = head.join("\n").trimEnd();
  while (at < lines.length) {
    if (lines[at] === "") {
      at++;
      continue;
    }
    const block: string[] = [];
    while (at < lines.length && lines[at] !== "") {
      // Times without an empty line in front begin a new cue.
      if (block.length > 1 && block.some((line) => TIMING.test(line)) && TIMING.test(lines[at] as string)) break;
      block.push(lines[at++] as string);
    }
    const timing = TIMING.test(block[0] as string) ? 0 : TIMING.test(block[1] ?? "") ? 1 : -1;
    if (timing === -1) {
      const kind = /^(NOTE|STYLE|REGION)(?:[ \t]|$)/.exec(block[0] as string)?.[1]?.toLowerCase() as VttBlock["kind"] | undefined;
      // A block that is none of these is skipped by players. It is kept as a note, so that it is not lost.
      out.blocks.push({ kind: kind ?? "note", text: kind ? block.join("\n") : `NOTE\n${block.join("\n")}`, before: out.cues.length });
      continue;
    }
    const match = TIMING.exec(block[timing] as string) as RegExpExecArray;
    const payload = block.slice(timing + 1).join("\n");
    const text = fromVtt(payload);
    const cue: Cue = { id: out.cues.length, start: toMs(match[1], match[2], match[3], match[4]), end: toMs(match[5], match[6], match[7], match[8]), text, raw: { text, payload } };
    if (timing === 1) cue.name = block[0];
    if (match[9]) cue.settings = match[9];
    out.cues.push(cue);
  }
  return out;
}

/* Writing ------------------------------------------------------------------------------------------------------- */

/** Numbers the cues from 1. A time below zero cannot be written, so check for it first. */
export function writeSrt({ format, cues }: Pick<Subtitles, "format" | "cues">): string {
  return cues
    .map((cue, i) => {
      const text = withoutBlankLines(format === "srt" ? cue.text : srtText(cue.text));
      const behind = format === "srt" && cue.settings ? ` ${cue.settings}` : "";
      return `${i + 1}\r\n${formatTime(cue.start, "srt")} --> ${formatTime(cue.end, "srt")}${behind}\r\n${text ? `${text.replace(/\n/g, "\r\n")}\r\n` : ""}\r\n`;
    })
    .join("");
}

export function writeVtt({ format, cues, head, blocks }: Pick<Subtitles, "format" | "cues" | "head" | "blocks">): string {
  const [title, ...meta] = head.split("\n");
  const parts = [[title ? `WEBVTT ${title}` : "WEBVTT", ...meta].join("\n")];
  // Styles only count in front of the first cue, so what stood at the top stays there.
  parts.push(...blocks.filter((block) => block.before === 0).map((block) => block.text));
  // A note whose cue is gone goes to the next one that is left.
  const ids = cues.map((cue) => cue.id).sort((a, b) => a - b);
  const notes = new Map<number | undefined, string[]>();
  for (const { before, text } of blocks) {
    if (before === 0) continue;
    const id = ids.find((n) => n >= before);
    notes.set(id, [...(notes.get(id) ?? []), text]);
  }
  cues.forEach((cue) => {
    parts.push(...(notes.get(cue.id) ?? []));
    // What stands behind the times in an SRT file is no WebVTT setting.
    const settings = format === "vtt" && cue.settings ? ` ${cue.settings}` : "";
    const payload = cue.raw?.text === cue.text ? cue.raw.payload : withoutBlankLines(vttText(cue.text));
    parts.push(`${cue.name ? `${cue.name}\n` : ""}${formatTime(cue.start, "vtt")} --> ${formatTime(cue.end, "vtt")}${settings}${payload ? `\n${payload}` : ""}`);
  });
  parts.push(...(notes.get(undefined) ?? []));
  return `${parts.join("\n\n")}\n`;
}

/** The words without times: one line for each cue, and none for an empty one. */
export const writePlain = (cues: readonly Cue[]): string =>
  cues
    .map((cue) => plainText(cue.text).split("\n").map((line) => line.trim()).filter(Boolean).join(" "))
    .filter(Boolean)
    .map((line) => `${line}\n`)
    .join("");

/* What a format cannot hold -------------------------------------------------------------------------------------- */

export interface Loss {
  kind: "styles" | "regions" | "notes" | "head" | "names" | "positions" | "speakers" | "classes" | "languages" | "ruby" | "word-times" | "fonts" | "strike" | "codes";
  count: number;
  /** The first one, to recognise it. */
  example: string;
}

/** Lists what is dropped when the subtitles are written in this format. Empty when nothing is. */
export function findLosses({ format, cues, head, blocks }: Pick<Subtitles, "format" | "cues" | "head" | "blocks">, target: SubtitleFormat): Loss[] {
  if (format === target) return [];
  const losses = new Map<Loss["kind"], Loss>();
  const add = (kind: Loss["kind"], example: string) => {
    const known = losses.get(kind);
    if (known) known.count++;
    else losses.set(kind, { kind, count: 1, example: example.length > 60 ? `${example.slice(0, 60)}…` : example });
  };
  if (target === "srt") {
    for (const block of blocks) add(`${block.kind}s`, block.text.replace(/^(?:NOTE|STYLE|REGION)\s*/, "").split("\n")[0] ?? "");
    if (head) add("head", head.split("\n")[0] as string);
  }
  for (const cue of cues) {
    if (target === "srt" && cue.name && !/^\d+$/.test(cue.name)) add("names", cue.name);
    if (cue.settings) add("positions", cue.settings);
    for (const [tag] of cue.text.matchAll(BOTH)) {
      if (tag.startsWith("</")) continue;
      if (target === "srt") {
        if (!isVttTag(tag) || isPlainTag(tag)) continue;
        const name = /^<([a-z]+)/i.exec(tag)?.[1]?.toLowerCase();
        if (name === "v") add("speakers", tag.slice(1, -1).replace(/^v\S*\s*/i, ""));
        else if (name === "lang") add("languages", tag);
        else if (name === "ruby" || name === "rt") add("ruby", tag);
        else if (!name) add("word-times", tag);
        // A class on <i> or <b> is lost together with the tag's own look.
        else add("classes", tag);
      } else if (!isVttTag(tag)) add(tag.startsWith("{") ? "codes" : /^<s\b/i.test(tag) ? "strike" : "fonts", tag);
    }
  }
  return [...losses.values()];
}

/* Moving times -------------------------------------------------------------------------------------------------- */

const moved = (cue: Cue, start: number, end: number): Cue => ({ ...cue, start: Math.round(start), end: Math.round(end) });

export const shiftTimes = (cues: readonly Cue[], ms: number): Cue[] => cues.map((cue) => moved(cue, cue.start + ms, cue.end + ms));

export interface TimePoint {
  /** The time in the file, and the time that it should be. */
  from: number;
  to: number;
}

/** Moves the times so that both points fit, and everything between and around them in the same measure. */
export function stretchTimes(cues: readonly Cue[], a: TimePoint, b: TimePoint): Cue[] {
  if (a.from === b.from) throw new RangeError("The two points have the same time in the file.");
  if (b.to - a.to === 0 || b.to > a.to !== b.from > a.from) throw new RangeError("The two points would change their order.");
  const map = (ms: number) => a.to + ((ms - a.from) * (b.to - a.to)) / (b.from - a.from);
  return cues.map((cue) => moved(cue, map(cue.start), map(cue.end)));
}

/* Checks and repairs --------------------------------------------------------------------------------------------- */

export interface SubtitleLimits {
  /** In milliseconds. */
  shortest: number;
  longest: number;
  /** Characters for each second on screen. */
  speed: number;
  /** Characters in one line. */
  width: number;
}

export type CueProblem = "below-zero" | "backwards" | "order" | "overlap" | "empty" | "blank-line" | "short" | "long" | "fast" | "wide";

/** Letters, signs and spaces as people count them: an accent that sits on a letter is not one more. */
export const countCharacters = (line: string): number => [...line.replace(/[\p{M}\p{Cf}]/gu, "")].length;

/** For each cue with a problem, by index: what is wrong with it. */
export function checkCues(cues: readonly Cue[], limits: SubtitleLimits): Map<number, CueProblem[]> {
  const out = new Map<number, CueProblem[]>();
  cues.forEach((cue, i) => {
    const found: CueProblem[] = [];
    const before = cues[i - 1];
    const duration = cue.end - cue.start;
    const lines = plainText(cue.text).split("\n");
    if (cue.start < 0 || cue.end < 0) found.push("below-zero");
    if (duration <= 0) found.push("backwards");
    if (before && cue.start < before.start) found.push("order");
    else if (before && cue.start < before.end) found.push("overlap");
    if (!lines.some((line) => line.trim())) found.push("empty");
    else {
      if (lines.some((line) => !line.trim())) found.push("blank-line");
      if (duration > 0) {
        if (duration < limits.shortest) found.push("short");
        if (duration > limits.longest) found.push("long");
        if ((lines.reduce((sum, line) => sum + countCharacters(line.trim()), 0) * 1000) / duration > limits.speed) found.push("fast");
      }
      if (lines.some((line) => countCharacters(line.trim()) > limits.width)) found.push("wide");
    }
    if (found.length) out.set(i, found);
  });
  return out;
}

/** Repairs that take nothing away that a viewer would miss. */
export const REPAIRS = {
  /** Cues without words. */
  empty: (cues: readonly Cue[]): Cue[] => cues.filter((cue) => plainText(cue.text).trim()),
  /** Puts cues in the order of their start. Cues that start together keep their order. */
  order: (cues: readonly Cue[]): Cue[] => cues.map((cue, i) => ({ cue, i })).sort((a, b) => a.cue.start - b.cue.start || a.i - b.i).map(({ cue }) => cue),
  /** Ends a cue where the next one starts, unless both start together. */
  overlap: (cues: readonly Cue[]): Cue[] =>
    cues.map((cue, i) => {
      const next = cues[i + 1];
      return next && next.start > cue.start && next.start < cue.end ? { ...cue, end: next.start } : cue;
    }),
  /** An empty line ends a cue in both formats, so the words below it would be lost. */
  "blank-line": (cues: readonly Cue[]): Cue[] => cues.map((cue) => (plainText(cue.text).trim() && cue.text.split("\n").some((line) => !plainText(line).trim()) ? { ...cue, text: withoutBlankLines(cue.text) } : cue)),
  /** Moves a start below zero to zero, and takes out cues that end before it. */
  "below-zero": (cues: readonly Cue[]): Cue[] => cues.filter((cue) => cue.end > 0).map((cue) => (cue.start < 0 ? { ...cue, start: 0 } : cue)),
} satisfies Partial<Record<CueProblem, (cues: readonly Cue[]) => Cue[]>>;
