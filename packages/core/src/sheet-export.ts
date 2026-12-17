/** Writes the rows of an Excel sheet as CSV, TSV or JSON. */
import { FileLimitError } from "./file-limits";
import {
  columnName,
  startsLikeFormula,
  type SheetFacts,
  type XlsxBook,
  type XlsxCell,
} from "./xlsx-reader";
import {
  formatIsoDate,
  formatNumber,
  formatSerial,
  type DateStyle,
} from "./xlsx-values";

export interface SheetExportOptions {
  format: "csv" | "tsv" | "json";
  /** For CSV. */
  separator: "," | ";" | "|";
  /** Puts the UTF-8 mark in front, so that Excel reads accents and Arabic correctly. Not for JSON. */
  mark: boolean;
  dates: DateStyle;
  skipEmptyRows: boolean;
  /** Puts a ' in front of texts that start like a formula. Not for JSON. */
  protect: boolean;
  /** JSON: the first row with something in it holds the names of the fields. */
  names: boolean;
}

export const EXPORT_DEFAULTS: SheetExportOptions = {
  format: "csv",
  separator: ",",
  mark: true,
  dates: "iso",
  skipEmptyRows: false,
  protect: false,
  names: true,
};

/** Fields of the finished file, empty ones included. One stray cell far away can make a small sheet enormous. */
export const MAX_FIELDS = 100_000_000;
export const MAX_OUTPUT_MB = 250;
const PIECE = 1 << 20;

const isMoment = ({ format }: XlsxCell) =>
  Boolean(format && (format.date || format.time || format.elapsed));

/** The text of a cell in the finished file. */
export function cellText(
  cell: XlsxCell,
  dates: DateStyle,
  from1904: boolean,
): string {
  const { kind, raw, format } = cell;
  if (kind === "iso-date") return formatIsoDate(raw, dates);
  if (kind !== "number") return raw;
  const moment = isMoment(cell)
    ? formatSerial(raw, format!, from1904, dates)
    : null;
  if (moment !== null) return moment;
  const number = formatNumber(raw);
  return format?.pad && /^\d+$/.test(number)
    ? number.padStart(format.pad, "0")
    : number;
}

const guard = (cell: XlsxCell, text: string, options: SheetExportOptions) =>
  options.protect &&
  options.format !== "json" &&
  cell.kind === "text" &&
  startsLikeFormula(text)
    ? `'${text}`
    : text;

/** A number stays a number only when JSON can hold it exactly. */
function jsonValue(cell: XlsxCell, text: string): string | number | boolean {
  if (cell.kind === "boolean") return text === "TRUE";
  if (cell.kind !== "number") return text;
  const n = Number(text);
  return Number.isFinite(n) && formatNumber(String(n)) === text ? n : text;
}

/** Field names from the first row: unique, and never empty. */
export function fieldNames(
  first: readonly (string | undefined)[],
  count: number,
): string[] {
  const used = new Set<string>();
  return Array.from({ length: count }, (_, i) => {
    const base = first[i]?.trim() || `column_${columnName(i)}`;
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
    used.add(name);
    return name;
  });
}

export interface SheetFile {
  parts: Uint8Array<ArrayBuffer>[];
  bytes: number;
  /** Lines or records written. */
  records: number;
}

export function exportSheet(
  book: XlsxBook,
  sheet: number,
  facts: SheetFacts,
  options: SheetExportOptions,
): SheetFile {
  const { cols } = facts;
  const lines = options.skipEmptyRows ? facts.filledRows : facts.rows;
  if (lines * cols > MAX_FIELDS) {
    throw new FileLimitError(
      `This sheet reaches to ${columnName(cols - 1)}${facts.rows}, which gives ${(lines * cols).toLocaleString("en-US")} fields, most of them empty. ${options.skipEmptyRows ? "Delete the cells far out in Excel first." : "Leave out the empty rows, or delete the cells far out in Excel first."}`,
    );
  }
  const file: SheetFile = { parts: [], bytes: 0, records: 0 };
  const encoder = new TextEncoder();
  let piece = "";
  const flush = () => {
    const data = encoder.encode(piece);
    piece = "";
    file.bytes += data.length;
    if (file.bytes > MAX_OUTPUT_MB * 1024 * 1024)
      throw new FileLimitError(
        `The finished file would be larger than ${MAX_OUTPUT_MB} MB. Split the sheet first.`,
      );
    if (data.length) file.parts.push(data);
  };
  const add = (text: string) => {
    piece += text;
    if (piece.length >= PIECE) flush();
  };
  /** Goes through the rows and fills the gaps between them, unless empty rows are left out. */
  const eachRow = (write: (cells: readonly XlsxCell[]) => boolean | void) => {
    let next = 1;
    book.scan(sheet, (row, cells) => {
      if (!options.skipEmptyRows)
        for (; next < row; next++) if (write([]) !== false) file.records++;
      next = row + 1;
      if (write(cells) !== false) file.records++;
    });
  };
  const text = (cell: XlsxCell) => cellText(cell, options.dates, book.from1904);

  if (options.format === "json") {
    let names: string[] | null = null;
    add("[");
    eachRow((cells) => {
      if (options.names && !names) {
        if (!cells.length) return false;
        const first: string[] = [];
        for (const cell of cells) first[cell.col] = text(cell);
        names = fieldNames(first, cols).map((name) => JSON.stringify(name));
        return false;
      }
      const values = new Array<string>(cols).fill("null");
      for (const cell of cells)
        values[cell.col] = JSON.stringify(jsonValue(cell, text(cell)));
      add(
        `${file.records ? "," : ""}\n  ${names ? `{${values.map((v, i) => `${names![i]}:${v}`).join(",")}}` : `[${values.join(",")}]`}`,
      );
    });
    add(file.records ? "\n]\n" : "]\n");
  } else {
    const separator = options.format === "tsv" ? "\t" : options.separator;
    const needsQuotes = (value: string) =>
      value.includes(separator) || /["\r\n]/.test(value);
    if (options.mark) add("\uFEFF");
    eachRow((cells) => {
      const fields = new Array<string>(cols).fill("");
      for (const cell of cells) {
        const value = guard(cell, text(cell), options);
        fields[cell.col] = needsQuotes(value)
          ? `"${value.replace(/"/g, '""')}"`
          : value;
      }
      add(`${fields.join(separator)}\r\n`);
    });
  }
  flush();
  return file;
}

export interface SheetPreview {
  /** Row numbers as in Excel. */
  rows: { number: number; fields: string[] }[];
  /** The column names A, B, C. */
  letters: string[];
}

/** The first rows, with the values as they will be in the file. */
export function previewSheet(
  book: XlsxBook,
  sheet: number,
  facts: SheetFacts,
  options: SheetExportOptions,
  maxRows = 20,
  maxCols = 30,
): SheetPreview {
  const rows: SheetPreview["rows"] = [];
  const cols = Math.min(maxCols, facts.cols);
  const blank = () => new Array<string>(cols).fill("");
  let next = 1;
  book.scan(sheet, (row, cells) => {
    if (!options.skipEmptyRows)
      for (; next < row && rows.length < maxRows; next++)
        rows.push({ number: next, fields: blank() });
    next = row + 1;
    if (rows.length >= maxRows) return false;
    const fields = blank();
    for (const cell of cells)
      if (cell.col < cols)
        fields[cell.col] = guard(
          cell,
          cellText(cell, options.dates, book.from1904),
          options,
        ).slice(0, 200);
    rows.push({ number: row, fields });
    return rows.length < maxRows;
  });
  return { rows, letters: Array.from({ length: cols }, (_, i) => columnName(i)) };
}

/** A file name from the name of a sheet. */
export const sheetFileName = (
  name: string,
  format: SheetExportOptions["format"],
) =>
  `${
    name
      .replace(/[\p{Cc}<>:"/\\|?*]+/gu, "-")
      .replace(/^[\s.]+|[\s.]+$/g, "")
      .slice(0, 100) || "sheet"
  }.${format}`;
