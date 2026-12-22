import type { CleanStep, ColumnFacts } from "@toolwright/core/csv-clean";
import type { Separator } from "@toolwright/core/csv-table";
import type { CsvInfo } from "./csv-info";
import type { CsvReadOptions } from "./csv-source";
import type { CleanSummary, ViewQuery, ViewRow } from "./csv-view.worker";
import { WorkerSession } from "./worker-session";
import { WORKER_TIMEOUTS } from "./worker-watchdog";

export type { CleanSummary, ViewQuery, ViewRow };

/** One CSV file in a worker. */
export class CsvViewSession extends WorkerSession {
  constructor() {
    super(
      () => new Worker(new URL("./csv-view.worker.ts", import.meta.url), { type: "module" }),
      { crashed: "The file could not be opened. Reload the page and try again.", slow: "This takes too long on this device. Split the file into smaller ones." },
      WORKER_TIMEOUTS.csvMs,
    );
  }
  read(source: Blob | string | null, options: CsvReadOptions) {
    return this.ask<CsvInfo>({ type: "read", source, options });
  }
  /** Does these steps on the file as it was opened. */
  clean(steps: readonly CleanStep[]) {
    return this.ask<CleanSummary>({ type: "clean", steps });
  }
  /** Chooses and orders the rows. Answers with their number. */
  view(query: ViewQuery) {
    return this.ask<number>({ type: "view", query });
  }
  rows(from: number, to: number, columns: number[]) {
    return this.ask<ViewRow[]>({ type: "rows", from, to, columns });
  }
  facts(column: number) {
    return this.ask<ColumnFacts>({ type: "facts", column });
  }
  file(columns: number[], separator: Separator, mark: boolean) {
    return this.ask<Blob>({ type: "file", columns, separator, mark });
  }
}
