/// <reference lib="webworker" />
/**
 * Reads one Excel workbook off the main thread and writes its sheets as CSV, TSV or JSON. The workbook stays in this
 * worker between requests; nothing leaves the browser tab.
 */
import { exportSheet, MAX_OUTPUT_MB, previewSheet, sheetFileName, type SheetExportOptions, type SheetPreview } from "@toolwright/core/sheet-export";
import { XlsxBook, checkIsXlsx, type SheetFacts } from "@toolwright/core/xlsx-reader";
import { buildZipArchive } from "@toolwright/core/zip-files";

export interface ExcelBookInfo {
  sheets: { name: string; hidden: boolean }[];
  otherSheets: number;
}

export interface ExcelSheetView {
  facts: SheetFacts;
  preview: SheetPreview;
}

export interface ExcelExport {
  blob: Blob;
  filename: string;
  files: number;
}

export type ExcelRequest =
  | { type: "open"; id: number; name: string; file: Blob }
  | { type: "view"; id: number; sheet: number; options: SheetExportOptions }
  | { type: "export"; id: number; sheet: number | "all"; base: string; options: SheetExportOptions };

export type ExcelReply =
  | { type: "progress"; id: number; done: number; total: number }
  | { type: "done"; id: number; result: ExcelBookInfo | ExcelSheetView | ExcelExport }
  | { type: "error"; id: number; message: string };

const scope = self as unknown as {
  postMessage(message: ExcelReply): void;
  onmessage: ((event: MessageEvent<ExcelRequest>) => void) | null;
};

const MIME = { csv: "text/csv;charset=utf-8", tsv: "text/tab-separated-values;charset=utf-8", json: "application/json" } as const;

let book: XlsxBook | null = null;
let facts = new Map<number, SheetFacts>();

function factsOf(sheet: number): SheetFacts {
  let known = facts.get(sheet);
  if (!known) facts.set(sheet, (known = book!.scan(sheet, () => {})));
  return known;
}

async function run(request: ExcelRequest): Promise<ExcelBookInfo | ExcelSheetView | ExcelExport> {
  if (request.type === "open") {
    book = null;
    facts = new Map();
    const bytes = new Uint8Array(await request.file.arrayBuffer());
    await checkIsXlsx(request.name, bytes);
    book = new XlsxBook(bytes);
    return { sheets: book.sheets, otherSheets: book.otherSheets };
  }
  if (!book) throw new Error("Open the workbook again.");
  const { options } = request;
  if (request.type === "view") {
    const known = factsOf(request.sheet);
    return { facts: known, preview: previewSheet(book, request.sheet, known, options) };
  }
  if (request.sheet !== "all") {
    const { parts } = exportSheet(book, request.sheet, factsOf(request.sheet), options);
    const name = book.sheets.length > 1 ? `${request.base}-${book.sheets[request.sheet]!.name}` : request.base;
    return { blob: new Blob(parts, { type: MIME[options.format] }), filename: sheetFileName(name, options.format), files: 1 };
  }
  const entries: { name: string; data: Uint8Array }[] = [];
  for (const [index, sheet] of book.sheets.entries()) {
    scope.postMessage({ type: "progress", id: request.id, done: index, total: book.sheets.length });
    const { parts, bytes } = exportSheet(book, index, factsOf(index), options);
    const data = new Uint8Array(bytes);
    let at = 0;
    for (const part of parts) {
      data.set(part, at);
      at += part.length;
    }
    entries.push({ name: sheetFileName(sheet.name, options.format), data });
  }
  const zip = buildZipArchive(entries, { level: 6, maxTotalInputBytes: MAX_OUTPUT_MB * 1024 * 1024 });
  return { blob: new Blob([zip.data as Uint8Array<ArrayBuffer>], { type: "application/zip" }), filename: sheetFileName(request.base, options.format).replace(/\.\w+$/, ".zip"), files: zip.entryCount };
}

// One request after another, so that "view" never runs while "open" is still reading the file.
let queue: Promise<void> = Promise.resolve();
scope.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      scope.postMessage({ type: "done", id: data.id, result: await run(data) });
    } catch (err) {
      const known = err instanceof Error && err.message && !(err instanceof RangeError || err instanceof TypeError);
      scope.postMessage({ type: "error", id: data.id, message: known ? (err as Error).message : "This workbook could not be read. It may be too large for this device." });
    }
  });
};
