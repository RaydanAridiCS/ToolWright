/// <reference lib="webworker" />
/**
 * Off-main-thread ZIP inspection, on-demand extraction and archive creation.
 * The worker keeps nothing between requests; nothing ever leaves the browser tab.
 */
import type { ZipArchiveIndex, ZipCompressionLevel, ZipIndexEntry } from "@toolwright/core/zip-files";
import { buildZip, extractMany, extractOne, inspectArchive, type BuiltZip, type ZipInputFile } from "./zip-archive-job";

export type ZipWorkerRequest =
  | { type: "inspect"; id: number; file: File }
  | { type: "extract-one"; id: number; file: File; entry: ZipIndexEntry }
  | { type: "extract-many"; id: number; file: File; entries: ZipIndexEntry[] }
  | { type: "build"; id: number; files: ZipInputFile[]; level: ZipCompressionLevel };

export interface ZipWorkerResults {
  inspect: ZipArchiveIndex;
  "extract-one": Blob;
  "extract-many": { blob: Blob; count: number };
  build: BuiltZip;
}

export type ZipWorkerReply =
  | { type: "done"; id: number; result: ZipWorkerResults[keyof ZipWorkerResults] }
  | { type: "progress"; id: number; done: number; total: number }
  | { type: "error"; id: number; message: string };

const scope = self as unknown as {
  postMessage(message: ZipWorkerReply): void;
  onmessage: ((event: MessageEvent<ZipWorkerRequest>) => void) | null;
};

/** Often enough for a bar that moves, and rare enough for a page that shows thousands of files. */
const PROGRESS_EVERY_MS = 100;

function run(req: ZipWorkerRequest, onProgress: (done: number, total: number) => void): Promise<ZipWorkerResults[keyof ZipWorkerResults]> {
  if (req.type === "inspect") return inspectArchive(req.file);
  if (req.type === "build") return buildZip(req.files, { level: req.level }, onProgress);
  if (req.type === "extract-one") return extractOne(req.file, req.entry, onProgress);
  return extractMany(req.file, req.entries, onProgress);
}

scope.onmessage = ({ data: req }) => {
  const { id } = req;
  let last = 0;
  run(req, (done, total) => {
    const now = performance.now();
    if (now - last < PROGRESS_EVERY_MS) return;
    last = now;
    scope.postMessage({ type: "progress", id, done, total });
  }).then(
    (result) => scope.postMessage({ type: "done", id, result }),
    (err: unknown) => scope.postMessage({ type: "error", id, message: err instanceof Error && err.message ? err.message : "The ZIP operation failed." }),
  );
};
