/// <reference lib="webworker" />
/**
 * Runs one job of the page tools off the main thread, so that the page can still be scrolled and clicked. The client ends
 * the worker after every job, which gives all of its memory back at once.
 */
import { errorMessage } from "./format";
import { runPdfJob, type PdfJobProgress, type PdfJobs, type PdfJobResults, type PdfJobType } from "./pdf-pages-job";

export type PdfPagesRequest = { [K in PdfJobType]: { type: K; job: PdfJobs[K] } }[PdfJobType];
export type PdfPagesReply = { type: "progress"; progress: PdfJobProgress } | { type: "result"; result: PdfJobResults[PdfJobType] } | { type: "error"; message: string };

const scope = self as unknown as { postMessage(message: PdfPagesReply): void; onmessage: ((event: MessageEvent<PdfPagesRequest>) => void) | null };

/** Progress is for reading, so a few reports a second are enough. The first one of a new step always goes out. */
const EVERY_MS = 60;

scope.onmessage = async ({ data }) => {
  let label = "";
  let last = 0;
  const report = (progress: PdfJobProgress) => {
    const now = performance.now();
    if (progress.label === label && now - last < EVERY_MS) return;
    label = progress.label;
    last = now;
    scope.postMessage({ type: "progress", progress });
  };
  try {
    scope.postMessage({ type: "result", result: await runPdfJob(data.type, data.job as never, report) });
  } catch (err) {
    scope.postMessage({ type: "error", message: errorMessage(err, "The PDF could not be processed.") });
  }
};
