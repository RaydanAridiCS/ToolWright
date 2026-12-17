import type { SheetExportOptions } from "@toolwright/core/sheet-export";
import type { ExcelBookInfo, ExcelExport, ExcelReply, ExcelRequest, ExcelSheetView } from "./excel.worker";
import { createWatchdog, WORKER_TIMEOUTS, type WorkerWatchdog } from "./worker-watchdog";

export type { ExcelBookInfo, ExcelExport, ExcelSheetView };

type Waiting = { resolve(value: unknown): void; reject(reason: Error): void; onProgress?: ((done: number, total: number) => void) | undefined; watchdog: WorkerWatchdog };
type Body = ExcelRequest extends infer R ? (R extends ExcelRequest ? Omit<R, "id"> : never) : never;

/** One open workbook. It has a worker of its own, so closing it stops any work and frees its memory. */
export class ExcelSession {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly waiting = new Map<number, Waiting>();

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("./excel.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<ExcelReply>) => {
      const job = this.waiting.get(data.id);
      if (!job) return;
      if (data.type === "progress") {
        job.watchdog.bump();
        job.onProgress?.(data.done, data.total);
        return;
      }
      job.watchdog.clear();
      this.waiting.delete(data.id);
      if (data.type === "error") job.reject(new Error(data.message));
      else job.resolve(data.result);
    };
    worker.onerror = () => this.stop(new Error("The Excel reader could not run. Reload the page and try again."));
    return (this.worker = worker);
  }

  private stop(reason: Error) {
    this.worker?.terminate();
    this.worker = null;
    for (const job of this.waiting.values()) {
      job.watchdog.clear();
      job.reject(reason);
    }
    this.waiting.clear();
  }

  private run<T>(body: Body, onProgress?: Waiting["onProgress"]): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.nextId++;
      const worker = this.start();
      const watchdog = createWatchdog(WORKER_TIMEOUTS.excelMs, () => this.stop(new Error("This workbook takes too long to read on this device. Split it into smaller files.")));
      this.waiting.set(id, { resolve: resolve as Waiting["resolve"], reject, onProgress, watchdog });
      worker.postMessage({ ...body, id });
    });
  }

  open(file: File) {
    return this.run<ExcelBookInfo>({ type: "open", name: file.name, file });
  }

  view(sheet: number, options: SheetExportOptions) {
    return this.run<ExcelSheetView>({ type: "view", sheet, options });
  }

  export(sheet: number | "all", base: string, options: SheetExportOptions, onProgress?: Waiting["onProgress"]) {
    return this.run<ExcelExport>({ type: "export", sheet, base, options }, onProgress);
  }

  close() {
    this.stop(new DOMException("Closed", "AbortError"));
  }
}
