/**
 * Compare .env Files: reads .env files, compares their names, and writes a copy without values. No message and no name
 * that this file gives out ever holds a value; the values stand only in `EnvEntry.value` and in the two conversions.
 *
 * There is no one standard for these files. Values are read by the rules of the dotenv package for Node.js (its README
 * and lib/main.js, https://github.com/motdotla/dotenv, read 2026-12-22): a "#" starts a comment anywhere in a value
 * without quotes, quotes can be ', " or ` and can span lines, \n and \r are line breaks between double quotes only, and
 * of two lines with the same name the last one counts. Docker Compose differs, for example a "#" needs a space before it
 * there: https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/ (read 2026-12-22).
 *
 * One difference on purpose: the lines of a private key that stands there without quotes are not read as names, because
 * the list of names would then show a part of the key.
 */
import { findPrivateData } from "./hide-private-data";

export const ENV_LIMITS = { files: 6, fileBytes: 1024 * 1024, names: 5000 } as const;

export interface EnvEntry {
  name: string;
  value: string;
  /** From 1. */
  line: number;
  lastLine: number;
  quote: "'" | '"' | "`" | null;
  exported: boolean;
  /** What follows a "#" on the same line, with the "#", when a space stands before it. */
  comment: string | null;
}

export type EnvProblemKind = "repeated" | "spaces" | "quotes" | "cut" | "open" | "placeholder" | "unread";
export interface EnvProblem {
  kind: EnvProblemKind;
  line: number;
  lastLine: number;
  /** Null for a line that has no name. */
  name: string | null;
}

export interface EnvFile {
  /** In the order of the file. A name that is there twice is here twice. */
  entries: EnvEntry[];
  /** Comments and empty lines, which a copy without values keeps. */
  notes: { line: number; text: string }[];
  problems: EnvProblem[];
}

const START = /[ \t]*(?:export[ \t]+)?([\w.-]+)([ \t]*)(?:=|:(?=\s|$))/y;
/** A line of Base64 can look like a name with "=" behind it. Names are not that long. */
const LONGEST_NAME = 60;
const PLACEHOLDER = /^(?:(?:please[-_ ])?(?:change|replace|insert|enter|fill|set|add)[-_ ]?(?:me|this|it|in|here|your\b.*|the\b.*)|.*[-_ ](?:goes[-_ ])?here|(?:my|your)[-_ ].*|placeholder|to[-_ ]?do|tbd|fix[-_ ]?me|x{3,}|\*{3,}|\.{3,}|…|<[^<>]*>|\[[^[\]]*\]|\{\{[^{}]*\}\})$/i;

export const isPlaceholder = (value: string): boolean => value.length <= 200 && PLACEHOLDER.test(value.trim());

/** Files such as .env.example are made of placeholders, so these are no problem there. */
export const isExampleName = (name: string): boolean => /(?:^|[._-])(?:example|sample|template|dist|defaults?)(?:$|[._-])/i.test(name);

/** Where the text between quotes ends, or -1. A backslash keeps a quote inside, unless no other quote follows. */
function endOfQuotes(text: string, from: number, quote: string): number {
  let last = -1;
  for (let at = text.indexOf(quote, from); at >= 0; at = text.indexOf(quote, at + 1)) {
    if (text[at - 1] !== "\\" || at === from) return at;
    last = at;
  }
  return last;
}

export function parseEnv(source: string, { example = false } = {}): EnvFile {
  const text = source.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  const entries: EnvEntry[] = [];
  const notes: EnvFile["notes"] = [];
  const problems: EnvProblem[] = [];
  const known = new Set<string>();
  let line = 1;
  let at = 0;
  const lineEnd = (from: number) => {
    const end = text.indexOf("\n", from);
    return end < 0 ? text.length : end;
  };
  const breaks = (from: number, to: number) => {
    let count = 0;
    for (let i = text.indexOf("\n", from); i >= 0 && i < to; i = text.indexOf("\n", i + 1)) count++;
    return count;
  };

  while (at < text.length) {
    let end = lineEnd(at);
    const first = text.slice(at, end).trim();
    if (!first || first[0] === "#") {
      notes.push({ line, text: first });
      at = end + 1;
      line++;
      continue;
    }
    START.lastIndex = at;
    const start = START.exec(text);
    const name = start?.[1];
    if (!start || !name || name.length > LONGEST_NAME) {
      const before = problems[problems.length - 1];
      if (before?.kind === "unread" && before.name === null && before.lastLine === line - 1) before.lastLine = line;
      else problems.push({ kind: "unread", line, lastLine: line, name: null });
      at = end + 1;
      line++;
      continue;
    }

    const afterSign = START.lastIndex;
    let from = afterSign;
    while (text[from] === " " || text[from] === "\t") from++;
    const spaced = start[2] !== "" || (from > afterSign && from < end && text[from] !== "#" && text[afterSign - 1] === "=");
    let quote: EnvEntry["quote"] = null;
    let value = "";
    let comment: string | null = null;
    let problem: EnvProblemKind | null = null;
    let lastLine = line;

    const mark = text[from];
    if (mark === "'" || mark === '"' || mark === "`") {
      const close = endOfQuotes(text, from + 1, mark);
      const rest = close < 0 ? "" : text.slice(close + 1, lineEnd(close + 1)).trim();
      if (close >= 0 && (!rest || rest[0] === "#")) {
        quote = mark;
        value = text.slice(from + 1, close);
        comment = rest || null;
        lastLine = line + breaks(from, close);
        end = lineEnd(close + 1);
      } else if (close < 0) problem = "open";
    }
    if (!quote) {
      const whole = text.slice(from, end);
      const hash = whole.indexOf("#");
      value = (hash < 0 ? whole : whole.slice(0, hash)).trim();
      if (hash > 0 && /\s/.test(whole[hash - 1] as string)) comment = whole.slice(hash).trim();
      else if (hash === 0) comment = whole.trim();
      else if (hash > 0) problem ??= "cut";
      if (value.length > 1 && /^(['"`])[\s\S]*\1$/.test(value)) {
        quote = value[0] as EnvEntry["quote"];
        value = value.slice(1, -1);
      } else if (/\s/.test(value)) problem ??= "quotes";
      // A private key without quotes: its other lines belong to it and are no names.
      if (/^-----BEGIN /.test(value) && !/-----END /.test(value)) {
        problem = "quotes";
        const close = text.indexOf("-----END ", end);
        if (close >= 0) {
          lastLine = line + breaks(end, close);
          end = lineEnd(close);
        }
      }
    }
    if (mark === '"') value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r");

    if (known.has(name)) problems.push({ kind: "repeated", line, lastLine, name });
    known.add(name);
    if (spaced) problems.push({ kind: "spaces", line, lastLine, name });
    const placeholder = isPlaceholder(value);
    if (problem && !(placeholder && problem === "quotes")) problems.push({ kind: problem, line, lastLine, name });
    if (placeholder && !example) problems.push({ kind: "placeholder", line, lastLine, name });
    entries.push({ name, value, line, lastLine, quote, exported: /^[ \t]*export[ \t]/.test(start[0]) && name !== "export", comment });
    if (known.size > ENV_LIMITS.names) throw new Error(`This file has more than ${ENV_LIMITS.names.toLocaleString("en-US")} names.`);
    at = end + 1;
    line = lastLine + 1;
  }
  return { entries, notes, problems };
}

/** The values that count: of two lines with the same name, the last one. */
export const envValues = (file: EnvFile): Map<string, string> => new Map(file.entries.map(({ name, value }) => [name, value]));

export interface EnvCell {
  state: "missing" | "empty" | "set";
  /** Which of the different values it is, from 0. Null when there is no value. */
  group: number | null;
}
export interface EnvRow {
  name: string;
  cells: EnvCell[];
  /** The worst that is true of the row: missing in a file, empty in a file, different values, or the same everywhere. */
  status: "missing" | "empty" | "different" | "same";
}

/** One row for each name, in the order in which the names appear in the files. */
export function compareEnv(files: readonly EnvFile[]): EnvRow[] {
  const values = files.map(envValues);
  const names = new Set(values.flatMap((file) => [...file.keys()]));
  return Array.from(names, (name) => {
    const groups = new Map<string, number>();
    const cells = values.map((file): EnvCell => {
      const value = file.get(name);
      if (value === undefined) return { state: "missing", group: null };
      if (value === "") return { state: "empty", group: null };
      if (!groups.has(value)) groups.set(value, groups.size);
      return { state: "set", group: groups.get(value) as number };
    });
    const some = (state: EnvCell["state"]) => cells.some((cell) => cell.state === state);
    return { name, cells, status: some("missing") ? "missing" : some("empty") && some("set") ? "empty" : groups.size > 1 ? "different" : "same" };
  });
}

/** The values of a file and the parts of them that a comment must not repeat, such as the password in an address. */
function tellingParts(file: EnvFile): string[] {
  const parts = file.entries.flatMap(({ value }) => [...value.split("\n").map((line) => line.trim()), ...value.split(/[^\p{L}\p{N}]+/u).filter((part) => part.length >= 8 && /\d/.test(part) && /\p{L}/u.test(part))]);
  return [...new Set(parts)].filter((part) => part.length >= 6);
}

/** True when a comment holds a value of the file, or something that looks like a key, a password or a link with one. */
function commentHoldsValue(comment: string, values: readonly string[]): boolean {
  if (values.some((value) => comment.includes(value))) return true;
  return findPrivateData(comment).some(({ kind }) => kind === "key" || kind === "password" || kind === "link");
}

export interface EnvExample {
  text: string;
  names: number;
  /** Lines of comments that were left out because they seem to hold a value. */
  leftOut: number[];
}

/**
 * The same file without values: names, comments and empty lines in their order. A line that was switched off with "#"
 * loses its value too. `more` are names that only other files have; they come at the end.
 */
export function envExample(file: EnvFile, more: readonly string[] = []): EnvExample {
  const values = tellingParts(file);
  const leftOut: number[] = [];
  const seen = new Set<string>();
  const lines: { line: number; text: string }[] = [];
  for (const { line, text } of file.notes) {
    const off = /^#[#\s]*(?:export\s+)?[\w.-]+\s*=/.exec(text)?.[0];
    if (!off && commentHoldsValue(text, values)) leftOut.push(line);
    else lines.push({ line, text: off ?? text });
  }
  for (const { name, line, exported, comment } of file.entries) {
    if (seen.has(name)) continue;
    seen.add(name);
    const keep = comment !== null && !commentHoldsValue(comment, values);
    if (comment !== null && !keep) leftOut.push(line);
    lines.push({ line, text: `${exported ? "export " : ""}${name}=${keep ? ` ${comment}` : ""}` });
  }
  lines.sort((a, b) => a.line - b.line);
  const added = more.filter((name) => !seen.has(name));
  const text = lines.map((entry) => entry.text).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text: `${[text, added.map((name) => `${name}=`).join("\n")].filter(Boolean).join("\n\n")}\n`, names: seen.size + added.length, leftOut: leftOut.sort((a, b) => a - b) };
}

export const envToJson = (file: EnvFile): string => `${JSON.stringify(Object.fromEntries(envValues(file)), null, 2)}\n`;

/** Words that YAML takes for true, false or nothing. */
const YAML_WORD = /^(?:y|n|yes|no|on|off|true|false|null)$/i;

/** The part of a Compose file. "$$" stands for one "$" there: https://docs.docker.com/reference/compose-file/interpolation/ */
export function envToCompose(file: EnvFile): string {
  const lines = Array.from(envValues(file), ([name, value]) => `  ${/^[A-Za-z_]\w*$/.test(name) && !YAML_WORD.test(name) ? name : JSON.stringify(name)}: ${JSON.stringify(value).replace(/\$/g, "$$$$")}`);
  return lines.length ? `environment:\n${lines.join("\n")}\n` : "environment: {}\n";
}
