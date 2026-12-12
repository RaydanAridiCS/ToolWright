import type { OptimizeOptions, OptimizeResult } from "@toolwright/core/svg-optimize";
import type { OptimizeReply, OptimizeRequest } from "./svg-optimize.worker";
import { createWatchdog, WORKER_TIMEOUTS } from "./worker-watchdog";

export type OptimizeOutcome = { result: OptimizeResult } | { error: string };

/**
 * Optimize several SVGs in a worker. `onItem` is called as each one finishes. `cancel()` ends the worker at once, so changing a
 * setting never leaves an old run going. An inactivity timeout terminates a stalled worker automatically.
 */
export function optimizeInWorker(
  jobs: { id: number; source: string }[],
  options: OptimizeOptions,
  onItem: (id: number, outcome: OptimizeOutcome) => void,
  timeoutMs: number = WORKER_TIMEOUTS.svgOptimizeMs,
): { done: Promise<void>; cancel(): void } {
  const worker = new Worker(new URL("./svg-optimize.worker.ts", import.meta.url), { type: "module" });
  let finish: () => void = () => {};
  let watchdog: ReturnType<typeof createWatchdog> | null = null;
  const done = new Promise<void>((resolve, reject) => {
    finish = resolve;
    watchdog = createWatchdog(timeoutMs, () => {
      worker.terminate();
      reject(new Error("SVG optimization timed out. Try a smaller or simpler SVG."));
    });
    worker.onmessage = (event: MessageEvent<OptimizeReply>) => {
      const reply = event.data;
      watchdog?.bump();
      if (reply.type === "item") onItem(reply.id, { result: reply.result });
      else if (reply.type === "failed") onItem(reply.id, { error: reply.message });
      else {
        watchdog?.clear();
        worker.terminate();
        resolve();
      }
    };
    worker.onerror = () => {
      watchdog?.clear();
      worker.terminate();
      reject(new Error("The optimizer failed in this browser."));
    };
  });
  worker.postMessage({ jobs, options } satisfies OptimizeRequest);
  return {
    done,
    cancel() {
      watchdog?.clear();
      worker.terminate();
      finish();
    },
  };
}
