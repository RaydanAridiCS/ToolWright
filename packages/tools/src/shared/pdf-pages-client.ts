/** Starts `pdf-pages.worker.ts` for one job and ends it afterwards. */
import type { PdfJobProgress, PdfJobResults, PdfJobs, PdfJobType } from "./pdf-pages-job";
import type { PdfPagesReply, PdfPagesRequest } from "./pdf-pages.worker";
import { createWatchdog, WORKER_TIMEOUTS } from "./worker-watchdog";

export class PdfJobStopped extends Error {
  constructor() {
    super("Stopped. Nothing was saved.");
    this.name = "PdfJobStopped";
  }
}

export interface PdfTask {
  /** Ends the work at once and gives its memory back. The promise is rejected with `PdfJobStopped`. */
  signal?: AbortSignal;
  onProgress?: (progress: PdfJobProgress) => void;
}

export function runInPdfWorker<K extends PdfJobType>(type: K, job: PdfJobs[K], { signal, onProgress }: PdfTask = {}): Promise<PdfJobResults[K]> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new PdfJobStopped());
    const worker = new Worker(new URL("./pdf-pages.worker.ts", import.meta.url), { type: "module" });
    const end = (settle: () => void) => {
      watchdog.clear();
      signal?.removeEventListener("abort", stop);
      worker.onmessage = worker.onerror = null;
      worker.terminate();
      settle();
    };
    const stop = () => end(() => reject(new PdfJobStopped()));
    const watchdog = createWatchdog(WORKER_TIMEOUTS.pdfPagesMs, () => end(() => reject(new Error("The PDF took too long and was stopped. Try fewer pages or a smaller file."))));
    signal?.addEventListener("abort", stop, { once: true });
    worker.onmessage = ({ data }: MessageEvent<PdfPagesReply>) => {
      if (data.type === "progress") {
        watchdog.bump();
        onProgress?.(data.progress);
      } else if (data.type === "error") end(() => reject(new Error(data.message)));
      else end(() => resolve(data.result as PdfJobResults[K]));
    };
    worker.onerror = () => end(() => reject(new Error("The PDF could not be processed. The browser may have run out of memory. Close other tabs and try again.")));
    worker.postMessage({ type, job } as PdfPagesRequest);
  });
}
