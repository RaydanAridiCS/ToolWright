import type { CleanOptions, HarDetails, HarQuery, HarRow } from "@toolwright/core/har";
import type { CleanSummary, HarInfo } from "./har.worker";
import { WorkerSession } from "./worker-session";
import { WORKER_TIMEOUTS } from "./worker-watchdog";

export type { CleanSummary, HarInfo };

/** One HAR file in a worker. */
export class HarSession extends WorkerSession {
  constructor() {
    super(
      () => new Worker(new URL("./har.worker.ts", import.meta.url), { type: "module" }),
      { crashed: "The file could not be opened. Reload the page and try again.", slow: "This takes too long on this device. Record a shorter visit and try again." },
      WORKER_TIMEOUTS.harMs,
    );
  }
  read(file: Blob) {
    return this.ask<HarInfo>({ type: "read", file });
  }
  /** Chooses and orders the requests. Answers with their number. */
  view(query: HarQuery) {
    return this.ask<number>({ type: "view", query });
  }
  rows(from: number, to: number) {
    return this.ask<HarRow[]>({ type: "rows", from, to });
  }
  details(index: number) {
    return this.ask<HarDetails>({ type: "details", index });
  }
  clean(options: CleanOptions) {
    return this.ask<CleanSummary>({ type: "clean", options });
  }
  file() {
    return this.ask<Blob>({ type: "file" });
  }
}
