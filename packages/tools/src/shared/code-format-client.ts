import type { CodeFormatOptions, CodeLanguage } from "@toolwright/core/code-format";
import type { CodeFormatWorkerReply, CodeFormatWorkerRequest } from "./code-format.worker";

let sharedWorker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (value: string) => void; reject: (reason: Error) => void }>();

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
    pending.delete(reply.id);
    if (reply.ok) entry.resolve(reply.output);
    else entry.reject(new Error(reply.message));
  };
  worker.onerror = () => {
    sharedWorker = null;
    for (const [id, entry] of pending) {
      pending.delete(id);
      entry.reject(new Error("The formatting worker stopped unexpectedly. Try again."));
    }
  };
  sharedWorker = worker;
  return worker;
}

/**
 * Formats or minifies HTML, CSS or JavaScript inside one shared Web Worker.
 * The heavy engine chunk is fetched only when a user runs one of the three tools.
 */
export function runCodeFormat(
  language: CodeLanguage,
  input: string,
  options: CodeFormatOptions,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    try {
      const worker = getWorker();
      const id = nextId++;
      pending.set(id, { resolve, reject });
      const request: CodeFormatWorkerRequest = { id, language, input, options };
      worker.postMessage(request);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}
