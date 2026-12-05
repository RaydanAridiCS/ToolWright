import type { WordPage } from "@toolwright/core/word-layout";
import type { WordStats } from "@toolwright/core/pdf-to-word";
import type { MdDocumentStats } from "@toolwright/core/markdown-document";
import type { WordJob } from "./word.worker";

/** Runs one job in the Word worker, which alone loads the docx library. */
function runWordJob<S>(job: WordJob, signal: AbortSignal, timeoutMessage: string): Promise<{ data: Uint8Array; stats: S }> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException("Cancelled", "AbortError")); return; }
    const worker = new Worker(new URL("./word.worker.ts", import.meta.url), { type: "module" });
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener("abort", abort); worker.terminate(); };
    const abort = () => { cleanup(); reject(new DOMException("Cancelled", "AbortError")); };
    const timer = setTimeout(() => { cleanup(); reject(new Error(timeoutMessage)); }, 120_000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () => { cleanup(); reject(new Error("The Word converter could not run. Reload the page and try again.")); };
    worker.onmessage = ({ data }) => { cleanup(); if (data.ok) resolve({ data: data.data, stats: data.stats }); else reject(new Error(data.error)); };
    worker.postMessage(job);
  });
}

export function buildWord(pages: WordPage[], title: string, detectTables: boolean, signal: AbortSignal): Promise<{ data: Uint8Array; stats: WordStats }> {
  return runWordJob({ kind: "pdf", pages, title, detectTables }, signal, "Word conversion took too long. Split the PDF and try again.");
}

export function buildWordFromMarkdown(markdown: string, title: string, pageSize: "a4" | "letter", signal: AbortSignal): Promise<{ data: Uint8Array; stats: MdDocumentStats }> {
  return runWordJob({ kind: "markdown", markdown, title, pageSize }, signal, "Creating the Word document took too long. Split the Markdown and try again.");
}
