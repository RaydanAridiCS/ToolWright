import type { WordPage } from "@toolwright/core/word-layout";
import type { WordStats } from "@toolwright/core/pdf-to-word";

export function buildWord(pages: WordPage[], title: string, detectTables: boolean, signal: AbortSignal): Promise<{ data: Uint8Array; stats: WordStats }> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException("Cancelled", "AbortError")); return; }
    const worker = new Worker(new URL("./word.worker.ts", import.meta.url), { type: "module" });
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener("abort", abort); worker.terminate(); };
    const abort = () => { cleanup(); reject(new DOMException("Cancelled", "AbortError")); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("Word conversion took too long. Split the PDF and try again.")); }, 120_000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () => { cleanup(); reject(new Error("The Word converter could not run. Reload the page and try again.")); };
    worker.onmessage = ({ data }) => { cleanup(); if (data.ok) resolve({ data: data.data, stats: data.stats }); else reject(new Error(data.error)); };
    worker.postMessage({ pages, title, detectTables });
  });
}
