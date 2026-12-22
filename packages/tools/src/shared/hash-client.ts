/** Starts `hash.worker.ts` for one file and ends it afterwards, which also gives the memory of the file back. */
import type { HashResult } from "@toolwright/core/hash";
import type { HashReply } from "./hash.worker";
import { createWatchdog, WORKER_TIMEOUTS } from "./worker-watchdog";

/** Aborting ends the work at once. The promise then stays open, because nobody waits for it any more. */
export function hashInWorker(file: File, signal: AbortSignal, onProgress: (done: number) => void): Promise<HashResult[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./hash.worker.ts", import.meta.url), { type: "module" });
    const end = () => {
      watchdog.clear();
      signal.removeEventListener("abort", end);
      worker.onmessage = worker.onerror = null;
      worker.terminate();
    };
    const fail = (message: string) => {
      end();
      reject(new Error(message));
    };
    const watchdog = createWatchdog(WORKER_TIMEOUTS.hashMs, () => fail("Hashing took too long and was stopped. Try a smaller file."));
    signal.addEventListener("abort", end);
    worker.onmessage = ({ data }: MessageEvent<HashReply>) => {
      if (data.type === "progress") {
        watchdog.bump();
        onProgress(data.done);
      } else if (data.type === "error") fail(data.message);
      else {
        end();
        resolve(data.result);
      }
    };
    worker.onerror = () => fail("The file could not be hashed. The browser may have run out of memory. Close other tabs and try again.");
    worker.postMessage(file);
  });
}
