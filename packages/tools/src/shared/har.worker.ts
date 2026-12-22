/// <reference lib="webworker" />
/** Keeps one HAR file off the main thread: lists its requests, finds the secrets in it, and writes the cleaned file. */
import { HarCleaner, harDetails, harProblems, harRow, parseHar, queryHar, type CleanOptions, type CleanedHar, type FoundSecret, type Har, type HarDetails, type HarQuery, type HarRow, type HarType } from "@toolwright/core/har";
import { answerRequests } from "./worker-session";

export interface HarInfo {
  requests: number;
  /** The most used one first. */
  hosts: { host: string; requests: number }[];
  types: HarType[];
  found: FoundSecret[];
  /** What the HAR format asks for and this file does not have. */
  missing: string[];
}
export type CleanSummary = Omit<CleanedHar, "text"> & { bytes: number; missing: string[] };

export type HarRequest = { id: number } & (
  | { type: "read"; file: Blob }
  | { type: "view"; query: HarQuery }
  | { type: "rows"; from: number; to: number }
  | { type: "details"; index: number }
  | { type: "clean"; options: CleanOptions }
  | { type: "file" }
);

let har: Har | null = null;
let rows: HarRow[] = [];
let order: number[] = [];
let cleaner: HarCleaner | null = null;
let cleaned: Blob | null = null;

function describe(from: Har, secrets: HarCleaner): HarInfo {
  const hosts = new Map<string, number>();
  for (const { host } of rows) hosts.set(host, (hosts.get(host) ?? 0) + 1);
  return {
    requests: rows.length,
    hosts: [...hosts].map(([host, requests]) => ({ host, requests })).sort((a, b) => b.requests - a.requests || (a.host < b.host ? -1 : 1)),
    types: [...new Set(rows.map(({ type }) => type))],
    found: secrets.found(),
    missing: harProblems(from),
  };
}

async function answer(request: HarRequest): Promise<HarInfo | number | HarRow[] | HarDetails | CleanSummary | Blob> {
  if (request.type === "read") {
    har = cleaner = cleaned = null;
    rows = [];
    const next = parseHar(await request.file.text());
    rows = next.entries.map(harRow);
    order = rows.map((_, i) => i);
    har = next;
    cleaner = new HarCleaner(next);
    return describe(next, cleaner);
  }
  if (!har || !cleaner) throw new Error("Open the file again.");
  switch (request.type) {
    case "view":
      order = queryHar(rows, request.query);
      return order.length;
    case "rows":
      return order.slice(request.from, request.to).map((i) => rows[i] as HarRow);
    case "details":
      return harDetails(har.entries[request.index] ?? {}, request.index);
    case "clean": {
      cleaned = null;
      const { text, ...summary } = cleaner.clean(request.options);
      // Read again as any program would, so that what the page says about the new file is checked and not assumed.
      const missing = harProblems(parseHar(text));
      cleaned = new Blob([text], { type: "application/json" });
      return { ...summary, bytes: cleaned.size, missing };
    }
    case "file":
      if (!cleaned) throw new Error("Clean the file again.");
      return cleaned;
  }
}

answerRequests<HarRequest>(self as unknown as DedicatedWorkerGlobalScope, answer, "This file is too large for this device. Record a shorter visit and try again.");
