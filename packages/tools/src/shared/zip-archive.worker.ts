/// <reference lib="webworker" />
/**
 * Off-main-thread ZIP inspection, on-demand extraction and archive creation.
 * Archive bytes stay in this worker; nothing ever leaves the browser tab.
 */
import {
  buildZipArchive,
  extractZipEntry,
  inspectZip,
  repackSelectedEntries,
  type ZipArchiveIndex,
  type ZipCompressionLevel,
  type ZipCreateEntry,
  type ZipCreateResult,
} from "@toolwright/core/zip-files";

export type ZipWorkerRequest =
  | { type: "inspect"; id: number; bytes: Uint8Array }
  | { type: "extract-one"; id: number; entryId: number }
  | { type: "extract-many"; id: number; entryIds: number[] }
  | { type: "build"; id: number; entries: ZipCreateEntry[]; level: ZipCompressionLevel };

export type ZipWorkerReply =
  | { type: "index"; id: number; index: ZipArchiveIndex }
  | { type: "entry"; id: number; entryId: number; data: Uint8Array }
  | { type: "bundle"; id: number; data: Uint8Array; count: number }
  | { type: "built"; id: number; result: ZipCreateResult }
  | { type: "progress"; id: number; done: number; total: number }
  | { type: "error"; id: number; message: string };

const scope = self as unknown as {
  postMessage(message: ZipWorkerReply, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ZipWorkerRequest>) => void) | null;
};

let loadedBytes: Uint8Array | null = null;
let loadedIndex: ZipArchiveIndex | null = null;

const messageOf = (err: unknown) => (err instanceof Error && err.message ? err.message : "The ZIP operation failed.");

scope.onmessage = (event) => {
  const req = event.data;
  const { id } = req;
  try {
    if (req.type === "inspect") {
      loadedBytes = req.bytes;
      loadedIndex = inspectZip(req.bytes);
      scope.postMessage({ type: "index", id, index: loadedIndex });
      return;
    }

    if (req.type === "build") {
      scope.postMessage({ type: "progress", id, done: 0, total: req.entries.length });
      const result = buildZipArchive(req.entries, { level: req.level });
      scope.postMessage({ type: "progress", id, done: req.entries.length, total: req.entries.length });
      scope.postMessage({ type: "built", id, result }, [result.data.buffer as ArrayBuffer]);
      return;
    }

    if (!loadedBytes || !loadedIndex) {
      throw new Error("No ZIP archive is loaded.");
    }

    if (req.type === "extract-one") {
      const entry = loadedIndex.entries.find((e) => e.id === req.entryId);
      if (!entry) throw new Error("The selected entry could not be found.");
      const data = extractZipEntry(loadedBytes, entry);
      scope.postMessage({ type: "entry", id, entryId: entry.id, data }, [data.buffer as ArrayBuffer]);
      return;
    }

    if (req.type === "extract-many") {
      const wanted = new Set(req.entryIds);
      const selected = loadedIndex.entries.filter((e) => !e.isDirectory && wanted.has(e.id));
      scope.postMessage({ type: "progress", id, done: 0, total: selected.length });
      const data = repackSelectedEntries(loadedBytes, selected);
      scope.postMessage({ type: "progress", id, done: selected.length, total: selected.length });
      scope.postMessage({ type: "bundle", id, data, count: selected.length }, [data.buffer as ArrayBuffer]);
    }
  } catch (err) {
    scope.postMessage({ type: "error", id, message: messageOf(err) });
  }
};
