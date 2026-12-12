import type { CodeFormatOptions, CodeLanguage } from "@toolwright/core/code-format";
import type { CodeFormatWorkerReply, CodeFormatWorkerRequest } from "./code-format.worker";
import { createWatchdog, WORKER_TIMEOUTS, type WorkerWatchdog } from "./worker-watchdog";

let sharedWorker: Worker | null = null;
let nextId = 1;
const pending = new Map<
  number,
  { resolve: (value: string) => void; reject: (reason: Error) => void; watchdog: WorkerWatchdog }
>();

function resetWorker(errorMessage: string): void {
  sharedWorker?.terminate();
  sharedWorker = null;
  for (const [id, entry] of pending) {
    entry.watchdog.clear();
    pending.delete(id);
    entry.reject(new Error(errorMessage));
  }
}

function getWorker(): Worker {
  if (sharedWorker) return sharedWorker;
  if (typeof Worker === "undefined") {
    throw new Error("Web Workers are required to format or minify code in this browser.");
  }
  const worker = new Worker(new URL("./code-format.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<CodeFormatWorkerReply>) => {
    const reply = event.data;
    const entry = pending.get(reply.id);
    if (!entry) return;
    entry.watchdog.clear();
    pending.delete(reply.id);
    if (reply.ok) entry.resolve(reply.output);
    else entry.reject(new Error(reply.message));
  };
  worker.onerror = () => {
    resetWorker("The formatting worker stopped unexpectedly. Try again.");
  };
  sharedWorker = worker;
  return worker;
}

/**
 * Formats or minifies HTML, CSS or JavaScript inside one shared Web Worker.
 * The heavy engine chunk is fetched only when a user runs one of the three tools.
 * If a job stalls past the timeout, the worker is terminated and recreated on the next call.
 */
export function runCodeFormat(
  language: CodeLanguage,
  input: string,
  options: CodeFormatOptions,
  signal?: AbortSignal,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Cancelled", "AbortError"));
      return;
    }
    try {
      const worker = getWorker();
      const id = nextId++;
      const watchdog = createWatchdog(WORKER_TIMEOUTS.codeFormatMs, () => {
        if (!pending.has(id)) return;
        resetWorker("Code formatting timed out. Try a smaller input.");
      });
      const onAbort = () => {
        if (!pending.has(id)) return;
        resetWorker("Cancelled.");
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      pending.set(id, {
        resolve: (value) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(value);
        },
        reject: (err) => {
          signal?.removeEventListener("abort", onAbort);
          reject(err);
        },
        watchdog,
      });
      const request: CodeFormatWorkerRequest = { id, language, input, options };
      worker.postMessage(request);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}
