import type { CompareOptions, ResultRow } from "@toolwright/core/compare-csv";
import type { ReadCsvOptions } from "@toolwright/core/csv-table";
import type { ChangeFilter, CompareSummary, Side } from "./csv-compare.worker";
import type { CsvInfo } from "./csv-info";
import { WorkerSession } from "./worker-session";
import { WORKER_TIMEOUTS } from "./worker-watchdog";

export type { ChangeFilter, CompareSummary, Side };

/** Two CSV files in a worker. */
export class CsvCompareSession extends WorkerSession {
  constructor() {
    super(
      () => new Worker(new URL("./csv-compare.worker.ts", import.meta.url), { type: "module" }),
      { crashed: "The comparison could not run. Reload the page and try again.", slow: "This takes too long on this device. Split the files into smaller ones." },
      WORKER_TIMEOUTS.csvMs,
    );
  }
  read(side: Side, source: Blob | string | null, options: ReadCsvOptions) {
    return this.ask<CsvInfo>({ type: "read", side, source, options });
  }
  suggest() {
    return this.ask<string[]>({ type: "suggest" });
  }
  compare(options: CompareOptions) {
    return this.ask<CompareSummary>({ type: "compare", options });
  }
  rows(filter: ChangeFilter, from: number, to: number, columns: number[]) {
    return this.ask<ResultRow[]>({ type: "rows", filter, from, to, columns });
  }
  file(filter: ChangeFilter) {
    return this.ask<Blob>({ type: "file", filter });
  }
}
