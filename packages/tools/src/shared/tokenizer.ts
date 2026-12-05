/**
 * Counts AI tokens off the main thread. The tokenizer and its 2.4 MB rank table load the first time a count is asked
 * for, in one worker that later counts reuse, so typing never freezes the page.
 */

type Pending = { resolve: (counts: number[]) => void; reject: (error: Error) => void };

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, Pending>();

function failAll(message: string) {
  for (const { reject } of pending.values()) reject(new Error(message));
  pending.clear();
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (worker) return worker;
  const created = new Worker(new URL("./tokenizer.worker.ts", import.meta.url), { type: "module" });
  created.onmessage = ({ data }: MessageEvent<{ id: number; ok: boolean; counts?: number[]; error?: string }>) => {
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    if (data.ok && data.counts) job.resolve(data.counts);
    else job.reject(new Error(data.error ?? "The tokens could not be counted."));
  };
  created.onerror = () => failAll("The token counter could not load. Reload the page and try again.");
  worker = created;
  return created;
}

/** Token counts for each text, in order, using the o200k_base encoding. */
export function countTokens(texts: string[]): Promise<number[]> {
  if (texts.every((text) => !text)) return Promise.resolve(texts.map(() => 0));
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, texts });
  });
}
