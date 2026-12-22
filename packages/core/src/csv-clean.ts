/**
 * Cleans, searches and sorts a table that was read by csv-table. Every value stays the text that it was: numbers are only
 * read to put rows in order, and are never written back. Rows are not copied, except those whose values change.
 */
import type { CsvTable, Separator } from "./csv-table";

/* Clean-up ------------------------------------------------------------------------------------------------------ */

export type CleanStep =
  | { type: "trim" }
  | { type: "empty-rows" }
  | { type: "empty-columns" }
  /** Numbers of the columns that have to be equal. None means the whole row. */
  | { type: "duplicates"; columns: readonly number[] };

export interface StepResult {
  type: CleanStep["type"];
  /** Rows that were changed or removed. */
  rows: number;
  /** Numbers of the columns that were removed. */
  columns: number[];
}

export interface CleanedTable {
  /** The names as they stand in the file, or null when it has none. */
  header: string[] | null;
  /** Numbers of the columns that are left. A row still has its fields at their first places. */
  columns: number[];
  rows: string[][];
  /** The line in the file on which each row starts. */
  lines: number[];
  results: StepResult[];
}

/** Does the steps in their order. To undo one, do the others again from the start. */
export function cleanTable(table: Pick<CsvTable, "header" | "columns" | "rows" | "lines">, steps: readonly CleanStep[]): CleanedTable {
  let { header, rows, lines } = table;
  let columns = table.columns.map((_, i) => i);
  const results = steps.map((step): StepResult => {
    if (step.type === "empty-columns") {
      const filled = new Uint8Array(table.columns.length);
      let open = columns.length;
      for (const row of rows) {
        if (!open) break;
        for (let i = 0; i < row.length; i++) {
          if (!filled[i] && (row[i] as string).trim()) {
            filled[i] = 1;
            open--;
          }
        }
      }
      const removed = columns.filter((c) => !filled[c]);
      columns = columns.filter((c) => filled[c]);
      return { type: step.type, rows: 0, columns: removed };
    }
    if (step.type === "trim") {
      let changed = 0;
      const trim = (row: string[]) => {
        if (row.every((value) => value.trim() === value)) return row;
        changed++;
        return row.map((value) => value.trim());
      };
      // The row with the names is a row too.
      header = header && trim(header);
      rows = rows.map(trim);
      return { type: step.type, rows: changed, columns: [] };
    }
    const before = rows.length;
    let keep: (row: string[]) => boolean;
    if (step.type === "empty-rows") keep = (row) => row.some((value) => value.trim() !== "");
    else {
      const seen = new Set<string>();
      const chosen = step.columns.filter((c) => columns.includes(c));
      const by = chosen.length ? chosen : columns;
      keep = (row) => {
        // The length in front keeps "ab" + "c" apart from "a" + "bc".
        let key = "";
        for (const c of by) {
          const value = row[c] ?? "";
          key += `${value.length}:${value}`;
        }
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      };
    }
    const keptRows: string[][] = [];
    const keptLines: number[] = [];
    rows.forEach((row, i) => {
      if (!keep(row)) return;
      keptRows.push(row);
      keptLines.push(lines[i] as number);
    });
    [rows, lines] = [keptRows, keptLines];
    return { type: step.type, rows: before - rows.length, columns: [] };
  });
  return { header, columns, rows, lines, results };
}

/** Rows for a file: the names, when the file has them, and the given rows and columns in the given order. */
export function* tableRows({ header, rows }: Pick<CleanedTable, "header" | "rows">, order: Iterable<number>, columns: readonly number[]): Generator<string[]> {
  if (header) yield columns.map((c) => header[c] ?? "");
  for (const row of order) yield columns.map((c) => rows[row]?.[c] ?? "");
}

/* Order --------------------------------------------------------------------------------------------------------- */

/** How a column writes its numbers: 1,234.5 or 1.234,5. */
export type NumberStyle = "point" | "comma";

const POINT = /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i;
const COMMA = /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/;

/** The number in a text, or NaN. */
export function readNumber(text: string, style: NumberStyle): number {
  const value = text.trim();
  const first = value.charCodeAt(0);
  // Most texts start with something else, and are out without a pattern.
  if (!((first >= 48 && first <= 57) || first === 43 || first === 45)) return NaN;
  if (style === "point") return POINT.test(value) ? Number(value.replace(/,/g, "")) : NaN;
  return COMMA.test(value) ? Number(value.replace(/\./g, "").replace(",", ".")) : NaN;
}

/** The style that reads more values of the column. When both read as many, a file with semicolons uses commas. */
export function numberStyle(rows: readonly (readonly string[])[], column: number, separator: Separator): NumberStyle {
  let point = 0;
  let comma = 0;
  for (const row of rows) {
    const value = row[column] ?? "";
    if (!value.includes(",") && !value.includes(".")) continue;
    if (!Number.isNaN(readNumber(value, "point"))) point++;
    if (!Number.isNaN(readNumber(value, "comma"))) comma++;
  }
  return point === comma ? (separator === ";" ? "comma" : "point") : point > comma ? "point" : "comma";
}

/** Letters without regard to case, accents next to their letter, and "item 2" in front of "item 10". */
const collator = new Intl.Collator("en", { numeric: true });

/** Numbers by size, then texts by letter, then empty values. */
export function compareValues(a: string, b: string, style: NumberStyle): number {
  const emptyA = a.trim() === "";
  const emptyB = b.trim() === "";
  if (emptyA || emptyB) return Number(emptyA) - Number(emptyB);
  const x = readNumber(a, style);
  const y = readNumber(b, style);
  if (Number.isNaN(x) !== Number.isNaN(y)) return Number.isNaN(x) ? 1 : -1;
  return Number.isNaN(x) ? collator.compare(a, b) : x - y;
}

/** Sorts row numbers by a column. Rows with equal values keep their order, and empty values are last both ways. */
export function sortRows(rows: readonly (readonly string[])[], order: readonly number[], column: number, descending: boolean, style: NumberStyle): number[] {
  const numbers: number[] = [];
  const texts: number[] = [];
  const empty: number[] = [];
  // One key for each row number: the number itself, or the place of the text among all different texts.
  const keys = new Float64Array(rows.length);
  const places = new Map<string, number>();
  const textOf = (row: number) => rows[row]?.[column] ?? "";
  for (const row of order) {
    const value = textOf(row);
    if (value.trim() === "") {
      empty.push(row);
      continue;
    }
    const number = readNumber(value, style);
    if (Number.isNaN(number)) {
      texts.push(row);
      places.set(value, 0);
    } else {
      numbers.push(row);
      keys[row] = number;
    }
  }
  let place = 0;
  let last: string | null = null;
  for (const value of [...places.keys()].sort(collator.compare)) {
    // Texts that the order treats as equal share a place, so that the rows keep their order.
    if (last !== null && collator.compare(last, value) !== 0) place++;
    places.set(value, place);
    last = value;
  }
  for (const row of texts) keys[row] = places.get(textOf(row)) as number;
  const sign = descending ? -1 : 1;
  const byKey = (a: number, b: number) => sign * ((keys[a] as number) - (keys[b] as number));
  numbers.sort(byKey);
  texts.sort(byKey);
  return descending ? texts.concat(numbers, empty) : numbers.concat(texts, empty);
}

/* Search and filters -------------------------------------------------------------------------------------------- */

export type FilterTest = "contains" | "lacks" | "is" | "is-not" | "more" | "less" | "empty" | "filled";

export interface ColumnFilter {
  column: number;
  test: FilterTest;
  value: string;
}

export interface TableQuery {
  /** Looked for in the columns of searchIn. */
  search: string;
  searchIn: readonly number[];
  /** A row has to pass all of them. */
  filters: readonly ColumnFilter[];
  sort: { column: number; descending: boolean } | null;
  /** Lines of rows to show. Without it, all rows are shown. */
  onlyLines?: ReadonlySet<number>;
}

/** Whether a filter does anything yet. While its value is empty, it lets every row through. */
export const isFilterReady = ({ test, value }: ColumnFilter) => test === "empty" || test === "filled" || value.trim() !== "";

function filterTest({ column, test, value }: ColumnFilter, style: NumberStyle): (row: readonly string[]) => boolean {
  const wanted = value.trim().toLowerCase();
  const textOf = (row: readonly string[]) => (row[column] ?? "").toLowerCase();
  if (test === "contains") return (row) => textOf(row).includes(wanted);
  if (test === "lacks") return (row) => !textOf(row).includes(wanted);
  if (test === "is") return (row) => textOf(row).trim() === wanted;
  if (test === "is-not") return (row) => textOf(row).trim() !== wanted;
  if (test === "empty") return (row) => !textOf(row).trim();
  if (test === "filled") return (row) => textOf(row).trim() !== "";
  // A number is compared with numbers, and a text, such as 2026-01-31, with texts.
  const isText = Number.isNaN(readNumber(wanted, style));
  const sign = test === "more" ? 1 : -1;
  return (row) => {
    const own = row[column] ?? "";
    return own.trim() !== "" && Number.isNaN(readNumber(own, style)) === isText && sign * compareValues(own, wanted, style) > 0;
  };
}

/** The numbers of the rows that pass the search and the filters, in the wanted order. */
export function queryRows({ rows, lines }: Pick<CleanedTable, "rows" | "lines">, query: TableQuery, styleOf: (column: number) => NumberStyle): number[] {
  const tests = query.filters.filter(isFilterReady).map((filter) => filterTest(filter, styleOf(filter.column)));
  const search = query.search.trim().toLowerCase();
  if (search) tests.push((row) => query.searchIn.some((c) => (row[c] ?? "").toLowerCase().includes(search)));
  const order: number[] = [];
  rows.forEach((row, i) => {
    if (query.onlyLines && !query.onlyLines.has(lines[i] as number)) return;
    if (tests.every((test) => test(row))) order.push(i);
  });
  return query.sort ? sortRows(rows, order, query.sort.column, query.sort.descending, styleOf(query.sort.column)) : order;
}

/** The lines on which rows with a problem start. A problem can be on a later line of a row with line breaks. */
export function problemLines({ lines, problems }: Pick<CsvTable, "lines" | "problems">): Set<number> {
  const out = new Set<number>();
  for (const { line } of problems) {
    let low = 0;
    let high = lines.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((lines[middle] as number) <= line) low = middle + 1;
      else high = middle;
    }
    if (low > 0) out.add(lines[low - 1] as number);
  }
  return out;
}

/* Facts about a column ------------------------------------------------------------------------------------------ */

export interface ColumnFacts {
  /** Rows with a value that is more than spaces. */
  filled: number;
  empty: number;
  /** Different values, where "A" and "a" are two. Empty ones do not count. */
  distinct: number;
  /** The first and the last value in the order of the column. Null when every value is empty. */
  smallest: string | null;
  largest: string | null;
}

export function columnFacts(rows: readonly (readonly string[])[], order: readonly number[], column: number, style: NumberStyle): ColumnFacts {
  const values = new Set<string>();
  let empty = 0;
  for (const row of order) {
    const value = rows[row]?.[column] ?? "";
    if (value.trim() === "") empty++;
    else values.add(value);
  }
  let smallest: string | null = null;
  let largest: string | null = null;
  for (const value of values) {
    if (smallest === null || compareValues(value, smallest, style) < 0) smallest = value;
    if (largest === null || compareValues(value, largest, style) > 0) largest = value;
  }
  return { filled: order.length - empty, empty, distinct: values.size, smallest, largest };
}
