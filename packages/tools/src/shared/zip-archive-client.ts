import type { ZipArchiveIndex, ZipCompressionLevel, ZipIndexEntry } from "@toolwright/core/zip-files";
import type { BuiltZip, ZipInputFile } from "./zip-archive-job";
import type { ZipWorkerReply, ZipWorkerRequest, ZipWorkerResults } from "./zip-archive.worker";
import { createWatchdog, WORKER_TIMEOUTS, type WorkerWatchdog } from "./worker-watchdog";

export class ZipAborted extends Error {
  constructor() {
    super("Operation was cancelled.");
    this.name = "ZipAborted";
  }
}

/** In bytes. */
export interface ZipProgress {
  done: number;
  total: number;
}

export interface ZipTask<T> {
  promise: Promise<T>;
  cancel(): void;
}

/**
 * Worker client for Unzip Files and Zip Files.
 * Files are sent as they are, without reading them, and Cancel ends the worker at once.
 */
export class ZipWorkerSession {
  private worker: Worker | null = null;
  private nextId = 1;
  private abortCurrent: (() => void) | null = null;

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    if (typeof Worker === "undefined") {
      throw new Error("Web Workers are not supported in this browser.");
    }
    const worker = new Worker(new URL("./zip-archive.worker.ts", import.meta.url), { type: "module" });
    this.worker = worker;
    return worker;
  }

  private run<K extends ZipWorkerRequest["type"]>(request: Extract<ZipWorkerRequest, { type: K }>, onProgress?: (progress: ZipProgress) => void): ZipTask<ZipWorkerResults[K]> {
    const deferred: { resolve?: (value: ZipWorkerResults[K]) => void; reject?: (reason: unknown) => void } = {};
    let cancelled = false;
    let watchdog: WorkerWatchdog | null = null;
    const promise = new Promise<ZipWorkerResults[K]>((resolve, reject) => {
      deferred.resolve = resolve;
      deferred.reject = reject;
    });

    const cleanup = () => {
      watchdog?.clear();
      watchdog = null;
      if (this.abortCurrent === cancel) this.abortCurrent = null;
    };

    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      this.worker?.terminate();
      this.worker = null;
      cleanup();
      deferred.reject?.(new ZipAborted());
    };
    this.abortCurrent = cancel;

    try {
      const worker = this.ensureWorker();
      const { id } = request;
      watchdog = createWatchdog(WORKER_TIMEOUTS.zipMs, () => {
        if (cancelled) return;
        cancelled = true;
        this.worker?.terminate();
        this.worker = null;
        cleanup();
        deferred.reject?.(new Error("ZIP operation timed out without progress. Try a smaller archive."));
      });
      worker.onmessage = (event: MessageEvent<ZipWorkerReply>) => {
        const reply = event.data;
        if (reply.id !== id) return;
        if (reply.type === "progress") {
          watchdog?.bump();
          onProgress?.({ done: reply.done, total: reply.total });
          return;
        }
        cleanup();
        if (reply.type === "error") {
          deferred.reject?.(new Error(reply.message));
          return;
        }
        deferred.resolve?.(reply.result as ZipWorkerResults[K]);
      };
      worker.onerror = () => {
        cleanup();
        this.worker?.terminate();
        this.worker = null;
        deferred.reject?.(new Error("The ZIP worker could not start in this browser."));
      };
      worker.postMessage(request);
    } catch (err) {
      cleanup();
      deferred.reject?.(err);
    }

    return { promise, cancel };
  }

  inspect(file: File): ZipTask<ZipArchiveIndex> {
    return this.run<"inspect">({ type: "inspect", id: this.nextId++, file });
  }

  extractOne(file: File, entry: ZipIndexEntry, onProgress?: (progress: ZipProgress) => void): ZipTask<Blob> {
    return this.run<"extract-one">({ type: "extract-one", id: this.nextId++, file, entry }, onProgress);
  }

  extractMany(file: File, entries: ZipIndexEntry[], onProgress?: (progress: ZipProgress) => void): ZipTask<{ blob: Blob; count: number }> {
    return this.run<"extract-many">({ type: "extract-many", id: this.nextId++, file, entries }, onProgress);
  }

  build(files: ZipInputFile[], level: ZipCompressionLevel, onProgress?: (progress: ZipProgress) => void): ZipTask<BuiltZip> {
    return this.run<"build">({ type: "build", id: this.nextId++, files, level }, onProgress);
  }

  dispose() {
    this.abortCurrent?.();
    this.worker?.terminate();
    this.worker = null;
  }
}
