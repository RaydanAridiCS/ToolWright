import { useEffect, useMemo, useState } from "react";
import { isLongText, type BackgroundTransform } from "@toolwright/ui";
import { doTextWork, type TextWork, type TextWorkDone } from "./text-work";
import type { TextWorkName, TextWorkReply, TextWorkRequest } from "./text-work.worker";
import { errorMessage } from "./format";
import { WORKER_TIMEOUTS, createWatchdog } from "./worker-watchdog";

/**
 * Does a tool's work on a long text in a worker of its own. Stopping it ends the worker. The tools that use this work
 * offline once their page is open, and the worker is fetched later: when that fails, the page does the work itself.
 */
function runTextWork(tool: TextWorkName, work: TextWork, input: Blob, options: unknown, signal: AbortSignal): Promise<TextWorkDone> {
  const here = () => doTextWork(work, input, options);
  if (typeof Worker === "undefined") return here();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./text-work.worker.ts", import.meta.url), { type: "module" });
    let loaded = false;
    const watchdog = createWatchdog(WORKER_TIMEOUTS.textWorkMs, () => {
      end();
      reject(new Error("This text took too long. Try a smaller part."));
    });
    const end = () => {
      watchdog.clear();
      signal.removeEventListener("abort", stop);
      worker.terminate();
    };
    const stop = () => {
      end();
      reject(new DOMException("Cancelled", "AbortError"));
    };
    const fail = (message: string) => {
      end();
      if (loaded) reject(new Error(message));
      else here().then(resolve, reject);
    };
    signal.addEventListener("abort", stop, { once: true });
    worker.onmessage = ({ data }: MessageEvent<TextWorkReply>) => {
      if (data === "loaded") {
        loaded = true;
      } else if (data.ok) {
        end();
        resolve(data.done);
      } else fail(data.message);
    };
    worker.onerror = () => fail("The browser could not finish this text. It may need more memory than there is. Try a smaller part.");
    worker.postMessage({ tool, input, options } satisfies TextWorkRequest);
  });
}

/** For the `background` of a `TransformTool`. */
export const inBackground =
  (tool: TextWorkName, work: TextWork): BackgroundTransform =>
  (input, options, signal) =>
    runTextWork(tool, work, input, options, signal);

/**
 * What a tool shows about a text: worked out at once, or in the background for a long one. `result` is null until it fits
 * the text and the options, so nothing old is shown. Keep `options` the same object while nothing changes.
 */
export function useTextWork<O, R>(tool: TextWorkName, details: (input: string, options: O) => R, input: string, options: O): { result: R | null; error: string | null } {
  const long = isLongText(input);
  const now = useMemo(() => (long ? null : details(input, options)), [long, details, input, options]);
  const [later, setLater] = useState<{ input: string; options: O; result: R | null; error: string | null } | null>(null);
  useEffect(() => {
    setLater(null);
    if (!long) return;
    const stop = new AbortController();
    runTextWork(tool, { details }, new Blob([input]), options, stop.signal).then(
      (done) => !stop.signal.aborted && setLater({ input, options, result: done.details as R, error: null }),
      (err) => !stop.signal.aborted && setLater({ input, options, result: null, error: errorMessage(err, "This text could not be read.") }),
    );
    return () => stop.abort();
  }, [tool, details, long, input, options]);
  if (!long) return { result: now, error: null };
  return later?.input === input && later.options === options ? later : { result: null, error: null };
}
