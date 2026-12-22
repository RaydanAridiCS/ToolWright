/**
 * JSON to Markdown table. Reads an array of objects (the usual API or export shape), an array of arrays, an array of
 * plain values or a single object, and writes a GitHub-flavored Markdown table. An object that wraps one list of
 * records, such as `{ "data": [...] }`, is unwrapped and the key is reported.
 */
import { flattenObject } from "./convert";

export interface JsonTableOptions {
  /** Nested objects become `a.b` columns. Off: they are written as compact JSON in one cell. */
  flatten?: boolean;
  /** Right-align columns whose values are all numbers. */
  alignNumbers?: boolean;
  /** Largest number of columns written; more is refused with a message. */
  maxColumns?: number;
}

export interface JsonTable {
  markdown: string;
  rows: number;
  columns: number;
  /** The key the records were found under, such as "data", or "" for the top level. */
  path: string;
}

export class JsonTableError extends Error {}

type Row = Record<string, unknown>;
const isRecord = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value);

/** A Markdown table cell: pipes escaped, line breaks as <br>, nothing else changed. */
export function markdownCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : typeof value === "string" ? value : typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r\n?|\n/g, "<br>").trim();
}

/** Find the list of records: the value itself, or the one array of objects an object wraps. */
function records(data: unknown): { list: unknown[]; path: string } {
  if (Array.isArray(data)) return { list: data, path: "" };
  if (isRecord(data)) {
    const lists = Object.entries(data).filter(([, value]) => Array.isArray(value) && value.length > 0 && value.every((item) => isRecord(item)));
    if (lists.length === 1) return { list: lists[0]![1] as unknown[], path: lists[0]![0] };
    // A single object becomes a two-column Key | Value table.
    return { list: Object.entries(data).map(([key, value]) => ({ Key: key, Value: value })), path: "" };
  }
  throw new JsonTableError("Paste a JSON array or object. A single value has no table to make.");
}

export function jsonToMarkdownTable(text: string, options: JsonTableOptions = {}): JsonTable {
  const { flatten = true, alignNumbers = true, maxColumns = 200 } = options;
  if (!text.trim()) return { markdown: "", rows: 0, columns: 0, path: "" };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new JsonTableError(`This is not valid JSON: ${err instanceof Error ? err.message : "it could not be read"}.`);
  }
  const { list, path } = records(data);
  if (!list.length) throw new JsonTableError("The list is empty, so there are no rows to show.");

  let header: string[];
  let rows: unknown[][];
  if (list.every(Array.isArray)) {
    // Array of arrays: the first row is the header.
    const [first, ...rest] = list as unknown[][];
    const width = list.reduce<number>((most, row) => Math.max(most, (row as unknown[]).length), 0);
    header = Array.from({ length: width }, (_, i) => (first![i] === undefined ? `Column ${i + 1}` : String(first![i])));
    rows = rest;
  } else if (list.every(isRecord)) {
    const shaped = (list as Row[]).map((row) => (flatten ? flattenObject(row) : row));
    const keys = new Set<string>();
    for (const row of shaped) for (const key of Object.keys(row)) keys.add(key);
    header = [...keys];
    rows = shaped.map((row) => header.map((key) => (Object.prototype.hasOwnProperty.call(row, key) ? row[key] : undefined)));
  } else {
    // Plain values, or a mix: one column.
    header = ["Value"];
    rows = list.map((value) => [value]);
  }
  if (header.length > maxColumns) throw new JsonTableError(`This would make ${header.length} columns. Turn off flattening, or pick fewer fields, to keep it under ${maxColumns}.`);

  const numeric = header.map((_, c) => {
    const values = rows.map((row) => row[c]).filter((value) => value !== null && value !== undefined && value !== "");
    return alignNumbers && values.length > 0 && values.every((value) => typeof value === "number");
  });
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const markdown = [
    line(header.map((name) => markdownCell(name) || " ")),
    line(numeric.map((right) => (right ? "---:" : "---"))),
    ...rows.map((row) => line(header.map((_, c) => markdownCell(row[c])))),
  ].join("\n");
  return { markdown, rows: rows.length, columns: header.length, path };
}

/** The JSON with all optional whitespace removed, the fairest size to compare a table against. Null when invalid. */
export function minifyJson(text: string): string | null {
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return null;
  }
}
