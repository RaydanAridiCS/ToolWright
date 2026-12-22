/// <reference lib="webworker" />
/** Keeps two CSV files off the main thread, compares them and hands out the rows that are on screen. */
import { CompareView, compareTables, suggestKeys, type CompareOptions, type ResultColumn, type ResultRow, type RowChangeType } from "@toolwright/core/compare-csv";
import { writeCsvParts, type CsvTable } from "@toolwright/core/csv-table";
import type { CsvInfo } from "./csv-info";
import { CsvSource, type CsvReadOptions } from "./csv-source";
import { answerRequests } from "./worker-session";

export type Side = "before" | "after";
export type ChangeFilter = RowChangeType | "all";

export interface CompareSummary {
  counts: Record<RowChangeType, number>;
  same: number;
  columns: ResultColumn[];
  repeatedKeys: { total: number; first: { key: string[]; before: number; after: number }[] };
}

export type CompareRequest = { id: number } & (
  | { type: "read"; side: Side; source: Blob | string | null; options: CsvReadOptions }
  | { type: "suggest" }
  | { type: "compare"; options: CompareOptions }
  | { type: "rows"; filter: ChangeFilter; from: number; to: number; columns: number[] }
  | { type: "file"; filter: ChangeFilter }
);

const sources: Record<Side, CsvSource> = { before: new CsvSource(), after: new CsvSource() };
const tables: Partial<Record<Side, CsvTable>> = {};
let view: CompareView | null = null;

async function answer(request: CompareRequest): Promise<CsvInfo | string[] | CompareSummary | ResultRow[] | Blob> {
  if (request.type === "read") {
    const { side, source, options } = request;
    view = null;
    delete tables[side];
    const { table, info } = await sources[side].read(source, options);
    tables[side] = table;
    return info;
  }
  const { before, after } = tables;
  if (!before || !after) throw new Error("Open both files again.");
  if (request.type === "suggest") return suggestKeys(before, after);
  if (request.type === "compare") {
    view = null;
    const result = compareTables(before, after, request.options);
    view = new CompareView(before, after, result, request.options.keys);
    return { counts: result.counts, same: result.same, columns: view.columns, repeatedKeys: { total: result.repeatedKeys.length, first: result.repeatedKeys.slice(0, 5) } };
  }
  if (!view) throw new Error("Compare the files again.");
  if (request.type === "rows") return view.rows(request.filter, request.from, request.to, request.columns);
  // The mark at the start makes Excel read accents and Arabic correctly.
  return new Blob(["\uFEFF", ...writeCsvParts(view.file(request.filter), ",")], { type: "text/csv;charset=utf-8" });
}

answerRequests<CompareRequest>(self as never, answer, "These files could not be compared. They may be too large for this device.");
