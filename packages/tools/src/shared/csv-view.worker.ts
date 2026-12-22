/// <reference lib="webworker" />
/** Keeps one CSV file off the main thread: cleans, searches and sorts it, and hands out the rows that are on screen. */
import { cleanTable, columnFacts, numberStyle, problemLines, queryRows, tableRows, type CleanStep, type CleanedTable, type ColumnFacts, type NumberStyle, type StepResult, type TableQuery } from "@toolwright/core/csv-clean";
import { writeCsvParts, type CsvTable, type Separator } from "@toolwright/core/csv-table";
import type { CsvInfo } from "./csv-info";
import { CsvSource, type CsvReadOptions } from "./csv-source";
import { answerRequests } from "./worker-session";

export interface CleanSummary {
  /** Numbers of the columns that are left. */
  columns: number[];
  rows: number;
  results: StepResult[];
}
export interface ViewRow {
  /** The line in the file on which the row starts. */
  line: number;
  cells: string[];
}
export type ViewQuery = Omit<TableQuery, "onlyLines"> & { onlyProblems: boolean };

export type ViewRequest = { id: number } & (
  | { type: "read"; source: Blob | string | null; options: CsvReadOptions }
  | { type: "clean"; steps: CleanStep[] }
  | { type: "view"; query: ViewQuery }
  | { type: "rows"; from: number; to: number; columns: number[] }
  | { type: "facts"; column: number }
  | { type: "file"; columns: number[]; separator: Separator; mark: boolean }
);

const source = new CsvSource();
let table: CsvTable | null = null;
let cleaned: CleanedTable | null = null;
let order: number[] = [];
let styles = new Map<number, NumberStyle>();
let problems: Set<number> | null = null;

function setCleaned(next: CleanedTable | null) {
  cleaned = next;
  order = next ? next.rows.map((_, i) => i) : [];
  styles = new Map();
}

async function answer(request: ViewRequest): Promise<CsvInfo | CleanSummary | number | ViewRow[] | ColumnFacts | Blob> {
  if (request.type === "read") {
    table = null;
    problems = null;
    setCleaned(null);
    const read = await source.read(request.source, request.options);
    table = read.table;
    setCleaned(cleanTable(table, []));
    return read.info;
  }
  if (!table || !cleaned) throw new Error("Open the file again.");
  const { rows, lines } = cleaned;
  const separator = table.separator;
  const styleOf = (column: number) => {
    const known = styles.get(column) ?? numberStyle(rows, column, separator);
    styles.set(column, known);
    return known;
  };
  switch (request.type) {
    case "clean": {
      const next = cleanTable(table, request.steps);
      setCleaned(next);
      return { columns: next.columns, rows: next.rows.length, results: next.results };
    }
    case "view": {
      const { onlyProblems, ...query } = request.query;
      if (onlyProblems) problems ??= problemLines(table);
      order = queryRows(cleaned, { ...query, onlyLines: onlyProblems ? (problems as Set<number>) : undefined }, styleOf);
      return order.length;
    }
    case "rows":
      return order.slice(request.from, request.to).map((i) => ({ line: lines[i] as number, cells: request.columns.map((c) => rows[i]?.[c] ?? "") }));
    case "facts":
      return columnFacts(rows, order, request.column, styleOf(request.column));
    case "file":
      return new Blob([request.mark ? "\uFEFF" : "", ...writeCsvParts(tableRows(cleaned, order, request.columns), request.separator)], { type: `${request.separator === "\t" ? "text/tab-separated-values" : "text/csv"};charset=utf-8` });
  }
}

answerRequests<ViewRequest>(self as never, answer, "This file could not be opened. It may be too large for this device.");
