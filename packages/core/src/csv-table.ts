/**
 * Reads a CSV file as a table of text. No value is turned into a number or a date, so "007" and "1-2" stay what they
 * are. Every row knows its line in the file, and lines may end in different ways within one file.
 */
import { FileLimitError } from "./file-limits";

export type Separator = "," | ";" | "\t" | "|";
export const SEPARATORS: readonly { value: Separator; name: string }[] = [
  { value: ",", name: "Comma" },
  { value: ";", name: "Semicolon" },
  { value: "\t", name: "Tab" },
  { value: "|", name: "Pipe" },
];

/** More rows than this take too long to read and too much memory in a browser tab. */
export const MAX_ROWS = 500_000;
export const MAX_COLUMNS = 2000;

export type CsvProblemKind = "short" | "long" | "other-separator" | "open-quote" | "stray-quote" | "broken-letters";

export interface CsvProblem {
  kind: CsvProblemKind;
  /** The line in the file, counted from 1. */
  line: number;
  /** Fields in the row, for a row with too few or too many. */
  fields?: number;
}

export interface CsvTable {
  separator: Separator;
  hasHeader: boolean;
  /** The first row as it stands in the file, when it holds the names. */
  header: string[] | null;
  /** One name for each column. A column without one is called "Column 3", and a name that comes twice gets a number. */
  columns: string[];
  /** The rows under the header, each with as many fields as in the file. Empty lines are left out and counted. */
  rows: string[][];
  /** The line in the file on which each row starts, counted from 1. */
  lines: number[];
  emptyLines: number;
  problems: CsvProblem[];
}

export interface ReadCsvOptions {
  separator?: Separator | "auto";
  header?: boolean | "auto";
}

/* Bytes to text ------------------------------------------------------------------------------------------------- */

/** Older encodings that every browser reads. A file does not say which of them it uses. */
export const LEGACY_ENCODINGS = [
  { value: "Windows-1252", name: "Western European" },
  { value: "Windows-1256", name: "Arabic" },
  { value: "Windows-1257", name: "Baltic" },
  { value: "Windows-1250", name: "Central European" },
  { value: "GB18030", name: "Chinese, simplified" },
  { value: "Big5", name: "Chinese, traditional" },
  { value: "Windows-1251", name: "Cyrillic" },
  { value: "Windows-1253", name: "Greek" },
  { value: "Windows-1255", name: "Hebrew" },
  { value: "Shift_JIS", name: "Japanese" },
  { value: "EUC-KR", name: "Korean" },
  { value: "Windows-1254", name: "Turkish" },
  { value: "Windows-1258", name: "Vietnamese" },
] as const;
export type LegacyEncoding = (typeof LEGACY_ENCODINGS)[number]["value"];
export type CsvEncoding = "UTF-8" | "UTF-16" | LegacyEncoding;

/**
 * Turns the bytes of a file into text. Without a mark at the start, bytes that are not valid UTF-8 are read in an older
 * encoding: Windows-1252, which Excel writes in western countries, unless another one is given. That is a guess, and a
 * file from elsewhere then shows wrong letters.
 */
export function decodeCsv(bytes: Uint8Array, legacy: LegacyEncoding = "Windows-1252"): { text: string; encoding: CsvEncoding } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes), encoding: "UTF-16" };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(bytes), encoding: "UTF-16" };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "UTF-8" };
  } catch {
    return { text: new TextDecoder(legacy).decode(bytes), encoding: legacy };
  }
}

/* Text to rows -------------------------------------------------------------------------------------------------- */

const QUOTE = 34;
const LF = 10;
const CR = 13;

interface RawRows {
  rows: string[][];
  lines: number[];
  quotes: { kind: "open-quote" | "stray-quote"; line: number }[];
}

/** RFC 4180, and lenient where files are not: any kind of line break, and text after a closing quote is kept. */
function parseRows(text: string, separator: Separator, firstLine = 1, most = Infinity): RawRows {
  const sep = separator.charCodeAt(0);
  const end = text.length;
  const out: RawRows = { rows: [], lines: [], quotes: [] };
  let at = 0;
  let line = firstLine;
  while (at < end && out.rows.length < most) {
    const row: string[] = [];
    out.rows.push(row);
    out.lines.push(line);
    for (;;) {
      let value = "";
      if (text.charCodeAt(at) === QUOTE) {
        const opened = line;
        let from = ++at;
        let closed = false;
        for (;;) {
          const next = text.indexOf('"', from);
          if (next === -1) break;
          if (text.charCodeAt(next + 1) !== QUOTE) {
            value += text.slice(from, next);
            from = next + 1;
            closed = true;
            break;
          }
          value += text.slice(from, next + 1);
          from = next + 2;
        }
        if (!closed) {
          value += text.slice(from);
          from = end;
          out.quotes.push({ kind: "open-quote", line: opened });
        }
        for (let i = at; i < from; i++) {
          const c = text.charCodeAt(i);
          if (c === LF || (c === CR && text.charCodeAt(i + 1) !== LF)) line++;
        }
        at = from;
      }
      const start = at;
      let c = 0;
      while (at < end && (c = text.charCodeAt(at)) !== sep && c !== LF && c !== CR) at++;
      if (at > start) {
        // Only after a closing quote is there a value already.
        if (value || text.charCodeAt(start - 1) === QUOTE) out.quotes.push({ kind: "stray-quote", line });
        value += text.slice(start, at);
      }
      row.push(value);
      if (at < end && c === sep) {
        at++;
        if (at < end) continue;
        row.push("");
      }
      break;
    }
    if (at < end) {
      at += text.charCodeAt(at) === CR && text.charCodeAt(at + 1) === LF ? 2 : 1;
      line++;
    }
  }
  return out;
}

const isEmptyLine = (row: readonly string[]) => row.length === 1 && (row[0] as string).trim() === "";

/** The separator that cuts the first rows into the same number of fields, and into more than one. */
export function detectSeparator(text: string): Separator {
  const start = text.slice(0, 200_000);
  let best: Separator = ",";
  let bestScore = 0;
  for (const { value } of SEPARATORS) {
    if (!start.includes(value)) continue;
    const { rows } = parseRows(start, value, 1, 100);
    // The slice can cut the last row off.
    if (rows.length > 1 && start.length < text.length && rows.length < 100) rows.pop();
    const filled = rows.filter((row) => !isEmptyLine(row));
    const { value: fields, times } = mostCommon(filled.map((row) => row.length));
    if (fields < 2) continue;
    // Agreement counts most. More columns only decide between separators that agree equally well.
    const score = times / filled.length + Math.min(fields, 50) / 1000;
    if (score > bestScore) [best, bestScore] = [value, score];
  }
  return best;
}

function mostCommon(counts: readonly number[]): { value: number; times: number } {
  const seen = new Map<number, number>();
  for (const n of counts) seen.set(n, (seen.get(n) ?? 0) + 1);
  const [value, times] = [...seen].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [0, 0];
  return { value, times };
}

const looksLikeData = (value: string) => /^[\s+-]*[\d.,]+\s*%?$/.test(value) || /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(value) || /^\S+@\S+\.\S+$/.test(value) || /^(?:true|false|yes|no)$/i.test(value);

/** The first row holds names when its fields are filled, different from each other, and none looks like a value. */
export function looksLikeHeader(first: readonly string[] | undefined): boolean {
  if (!first) return false;
  const filled = first.map((name) => name.trim()).filter(Boolean);
  return filled.length >= Math.max(1, first.length - 1) && new Set(filled).size === filled.length && !filled.some(looksLikeData);
}

/**
 * Letters that were read in the wrong encoding and saved like that: "Ã©" in place of "é", "â€™" in place of "’", "Ø§Ù"
 * in Arabic, and the sign that stands for a letter that is lost.
 */
const BROKEN = /\uFFFD|Ã[\u00A1-\u00BA\u00BC-\u00BF]|â€[\u0080-\u2122]|[ØÙ][\u00A0-\u00BF][ØÙ]/;

/** Every column gets a name of its own, so that a column can be chosen by name. */
export function columnNames(header: readonly string[] | null, width: number): string[] {
  const used = new Set<string>();
  const next = new Map<string, number>();
  return Array.from({ length: width }, (_, i) => {
    const base = header?.[i]?.trim() || `Column ${i + 1}`;
    let name = base;
    for (let n = next.get(base) ?? 2; used.has(name); n++) {
      name = `${base} (${n})`;
      next.set(base, n + 1);
    }
    used.add(name);
    return name;
  });
}

export function readCsv(text: string, options: ReadCsvOptions = {}): CsvTable {
  let source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let firstLine = 1;
  // Excel writes and reads a first line such as "sep=;" that names the separator.
  const hint = /^"?sep=([,;|\t])"?(?:\r\n|\r|\n|$)/i.exec(source);
  if (hint) {
    source = source.slice(hint[0].length);
    firstLine = 2;
  }
  const chosen = options.separator && options.separator !== "auto" ? options.separator : null;
  const separator = chosen ?? (hint?.[1] as Separator | undefined) ?? detectSeparator(source);
  const raw = parseRows(source, separator, firstLine);

  let rows: string[][] = [];
  let lines: number[] = [];
  raw.rows.forEach((row, i) => {
    if (isEmptyLine(row)) return;
    rows.push(row);
    lines.push(raw.lines[i] as number);
  });
  const emptyLines = raw.rows.length - rows.length;
  const hasHeader = options.header === undefined || options.header === "auto" ? looksLikeHeader(rows[0]) : options.header && rows.length > 0;
  const header = hasHeader ? (rows[0] as string[]) : null;
  const headerLine = lines[0] ?? firstLine;
  if (header) [rows, lines] = [rows.slice(1), lines.slice(1)];
  if (rows.length > MAX_ROWS) throw new FileLimitError(`This file has ${rows.length.toLocaleString("en-US")} rows. This page works with up to ${MAX_ROWS.toLocaleString("en-US")}.`);

  // How many fields a row should have: as many as there are names, or as many as most rows have.
  const width = header ? header.length : mostCommon(rows.map((row) => row.length)).value;
  const widest = rows.reduce((most, row) => Math.max(most, row.length), width);
  if (widest > MAX_COLUMNS) throw new FileLimitError(`A row in this file has ${widest.toLocaleString("en-US")} fields. This page works with up to ${MAX_COLUMNS.toLocaleString("en-US")}. Is the separator right?`);

  const problems: CsvProblem[] = [...raw.quotes];
  rows.forEach((row, i) => {
    if (row.length === width) return;
    const line = lines[i] as number;
    const only = row.length === 1 ? (row[0] as string) : "";
    const other = only && SEPARATORS.some((s) => s.value !== separator && only.split(s.value, width + 1).length === width);
    problems.push(other ? { kind: "other-separator", line } : { kind: row.length < width ? "short" : "long", line, fields: row.length });
  });
  if (BROKEN.test(source)) {
    if (header?.some((name) => BROKEN.test(name))) problems.push({ kind: "broken-letters", line: headerLine });
    rows.forEach((row, i) => {
      if (row.some((value) => BROKEN.test(value))) problems.push({ kind: "broken-letters", line: lines[i] as number });
    });
  }
  problems.sort((a, b) => a.line - b.line);
  return { separator, hasHeader, header, columns: columnNames(header, widest), rows, lines, emptyLines, problems };
}

/* Rows to text -------------------------------------------------------------------------------------------------- */

/**
 * Writes rows as CSV. A field is quoted when it holds the separator, a quote, a line break, or a space at an end. Lines
 * end with "\r\n", as RFC 4180 says. In pieces, because one string for a large file can be too long.
 */
export function* writeCsvParts(rows: Iterable<readonly string[]>, separator: Separator): Generator<string> {
  const quoted = new RegExp(`["\\r\\n${separator === "\t" ? "\\t" : separator}]|^\\s|\\s$`);
  const field = (value: string) => (quoted.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  let piece = "";
  for (const row of rows) {
    // A single empty field would read as an empty line.
    piece += `${row.length === 1 && row[0] === "" ? '""' : row.map(field).join(separator)}\r\n`;
    if (piece.length > 1 << 20) {
      yield piece;
      piece = "";
    }
  }
  if (piece) yield piece;
}

export const writeCsv = (rows: Iterable<readonly string[]>, separator: Separator): string => [...writeCsvParts(rows, separator)].join("");
