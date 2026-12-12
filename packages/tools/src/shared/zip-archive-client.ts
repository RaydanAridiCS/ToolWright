import type {
  ZipArchiveIndex,
  ZipCompressionLevel,
  ZipCreateEntry,
  ZipCreateResult,
} from "@toolwright/core/zip-files";
import type { ZipWorkerReply, ZipWorkerRequest } from "./zip-archive.worker";
import { createWatchdog, WORKER_TIMEOUTS, type WorkerWatchdog } from "./worker-watchdog";

export class ZipAborted extends Error {
  constructor() {
    super("Operation was cancelled.");
    this.name = "ZipAborted";
  }
}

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
 * Keeps large archive bytes off the main thread and supports immediate cancellation.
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

  private run<T>(
    buildRequest: (id: number) => { request: ZipWorkerRequest; transfer?: Transferable[] },
    pick: (reply: ZipWorkerReply) => T | undefined,
    onProgress?: (progress: ZipProgress) => void,
  ): ZipTask<T> {
    const deferred: { resolve?: (value: T) => void; reject?: (reason: unknown) => void } = {};
    let cancelled = false;
    let watchdog: WorkerWatchdog | null = null;
    const promise = new Promise<T>((resolve, reject) => {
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
      const id = this.nextId++;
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
        const value = pick(reply);
        if (value !== undefined) deferred.resolve?.(value);
      };
      worker.onerror = () => {
        cleanup();
        this.worker?.terminate();
        this.worker = null;
        deferred.reject?.(new Error("The ZIP worker could not start in this browser."));
      };
      const { request, transfer } = buildRequest(id);
      worker.postMessage(request, transfer ?? []);
    } catch (err) {
      cleanup();
      deferred.reject?.(err);
    }

    return { promise, cancel };
  }

  inspect(bytes: Uint8Array): ZipTask<ZipArchiveIndex> {
    // Pass a copy so transferring does not detach a buffer the caller may still hold.
    const copy = bytes.slice();
    return this.run(
      (id) => ({ request: { type: "inspect", id, bytes: copy }, transfer: [copy.buffer] }),
      (reply) => (reply.type === "index" ? reply.index : undefined),
    );
  }

  extractOne(entryId: number): ZipTask<Uint8Array> {
    return this.run(
      (id) => ({ request: { type: "extract-one", id, entryId } }),
      (reply) => (reply.type === "entry" ? reply.data : undefined),
    );
  }

  extractMany(entryIds: number[], onProgress?: (progress: ZipProgress) => void): ZipTask<{ data: Uint8Array; count: number }> {
    return this.run(
      (id) => ({ request: { type: "extract-many", id, entryIds } }),
      (reply) => (reply.type === "bundle" ? { data: reply.data, count: reply.count } : undefined),
      onProgress,
    );
  }

  build(entries: ZipCreateEntry[], level: ZipCompressionLevel, onProgress?: (progress: ZipProgress) => void): ZipTask<ZipCreateResult> {
    const cloned = entries.map((e) => ({ name: e.name, data: e.data.slice() }));
    const transfer = cloned.map((e) => e.data.buffer);
    return this.run(
      (id) => ({ request: { type: "build", id, entries: cloned, level }, transfer }),
      (reply) => (reply.type === "built" ? reply.result : undefined),
      onProgress,
    );
  }

  dispose() {
    this.abortCurrent?.();
    this.worker?.terminate();
    this.worker = null;
  }
}
