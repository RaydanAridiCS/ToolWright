import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { PDFDocument, PDFRawStream, StandardFonts, type PDFRef } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deletePages, extractPages, loadPdf, organizePages, rotatePagesBy, type PdfWork } from "../src/pdf";
import { alternatePdfs, insertPages } from "../src/pdf-insert";
import { mergeDocuments, sequenceFromFiles } from "../src/pdf-merge";
import { writeOutline } from "../src/pdf-outline";
import { pdfToBytes, preparePdf, SharedBytes, shareBytes } from "../src/pdf-pieces";
import { splitDocument, type SplitPlanMode } from "../src/pdf-split";
import { crc32, inspectZip } from "../src/zip-files";
import { storedZipFrame } from "../src/zip-stored";

const FOLDER = join(import.meta.dirname, "fixtures/pdf");
const FIXTURES = readdirSync(FOLDER)
  .filter((name) => name.endsWith(".pdf") && name !== "corrupt.pdf") // nothing can open that one
  .map((name) => [name, new Uint8Array(readFileSync(join(FOLDER, name)))] as const);

const noise = (length: number, seed: number) => {
  const out = new Uint8Array(length);
  for (let i = 0, x = seed; i < length; i++) out[i] = (x = (x * 1103515245 + 12345) & 0x7fffffff) >> 16;
  return out;
};

/** Pages with text, a picture-like stream each, a shared font, bookmarks, a link and a form field. */
async function rich(pages: number, streamBytes: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([300 + i, 400]);
    page.drawText(`Page ${i + 1}`, { x: 20, y: 200, font, size: 12 });
    const picture = PDFRawStream.of(doc.context.obj({ Type: "XObject", Subtype: "Form", BBox: [0, 0, 1, 1] }), noise(streamBytes, i + 1));
    page.node.setXObject(page.node.newXObject("Pic", doc.context.register(picture)), doc.context.register(picture));
  }
  const field = doc.getForm().createTextField("name");
  field.setText("Made up");
  field.addToPage(doc.getPage(0), { x: 20, y: 20, width: 100, height: 20 });
  const link = doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 50, 50], Dest: [doc.getPage(pages - 1).ref, "Fit"] }));
  doc.getPage(1).node.addAnnot(link);
  writeOutline(doc, doc.getPages().map((page, i) => ({ title: `Part ${i + 1}`, pageRef: page.ref as PDFRef, children: [] })));
  doc.setTitle("Made up");
  return doc.save();
}

/** The worker's way: the file is shared, and the result leaves in pieces. Small pieces, so that everything is cut somewhere. */
function inPieces(pieceBytes: number): PdfWork<Uint8Array, Uint8Array> & { largest: number } {
  const work = {
    largest: 0,
    open: (bytes: Uint8Array, label?: string) => loadPdf(shareBytes(bytes), label, Infinity, "pdfPages"),
    async save(doc: PDFDocument) {
      const prepared = await preparePdf(doc, pieceBytes);
      const pieces: Uint8Array[] = [];
      prepared.write((piece) => {
        work.largest = Math.max(work.largest, piece.length);
        pieces.push(piece.slice()); // as a Blob does: the memory is used again
      });
      return new Uint8Array(Buffer.concat(pieces));
    },
  };
  return work;
}
const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(a, b) === 0;

// pdf-lib writes the time into a new document.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T03:04:05Z") }));
afterEach(() => void vi.useRealTimers());

describe("SharedBytes", () => {
  it("gives views of the same memory and keeps an offset", () => {
    const whole = new Uint8Array([9, 9, 1, 2, 3, 4]);
    const shared = shareBytes(whole.subarray(2));
    expect([...shared]).toEqual([1, 2, 3, 4]);
    const part = shared.slice(1, 3);
    expect(part).toBeInstanceOf(SharedBytes);
    expect([...part]).toEqual([2, 3]);
    expect(part.buffer).toBe(whole.buffer);
    expect([...part.slice(-1)]).toEqual([3]);
  });
});

describe("preparePdf", () => {
  it.each(FIXTURES)("writes %s exactly as pdf-lib does", async (_name, bytes) => {
    const doc = await PDFDocument.load(shareBytes(bytes), { ignoreEncryption: true, updateMetadata: false });
    const expected = await doc.save({ useObjectStreams: true });
    for (const pieceBytes of [64, 4096, 4 * 1024 * 1024]) {
      const prepared = await preparePdf(doc, pieceBytes);
      expect(prepared.size).toBe(expected.length);
      expect(same(pdfToBytes(prepared), expected)).toBe(true);
    }
  });

  it("never writes into the file it was read from", async () => {
    const bytes = await rich(4, 9000);
    const before = bytes.slice();
    const work = inPieces(1000);
    await organizePages(bytes, [{ source: 3, rotate: 90 }, { source: 0 }], work);
    await mergeDocuments([{ bytes, name: "a.pdf" }], sequenceFromFiles([{ pageCount: 4 }]), { bookmarkPerFile: true }, work);
    expect(same(bytes, before)).toBe(true);
  });

  it("keeps the pieces small, and cuts a long stream", async () => {
    const work = inPieces(1000);
    await extractPages(await rich(3, 9000), [0, 1, 2], work);
    // The list of objects at the end cannot be cut. It stays far below the size of a stream.
    expect(work.largest).toBeLessThan(2500);
  });
});

describe("the page tools give the same file both ways", () => {
  const work = inPieces(1500);
  const files = async () => [await rich(6, 3000), await rich(4, 5000)] as const;

  it("extract, delete, rotate and organize", async () => {
    const [bytes] = await files();
    expect(same(await extractPages(bytes, [4, 0, 0, 2], work), await extractPages(bytes, [4, 0, 0, 2]))).toBe(true);
    expect(same(await deletePages(bytes, [1, 3], work), await deletePages(bytes, [1, 3]))).toBe(true);
    expect(same(await rotatePagesBy(bytes, [90, 0, 270], work), await rotatePagesBy(bytes, [90, 0, 270]))).toBe(true);
    const ops = [{ source: 5, rotate: 180 as const }, { source: 1 }, { source: 1 }];
    expect(same(await organizePages(bytes, ops, work), await organizePages(bytes, ops))).toBe(true);
  });

  it("merge, insert and mix, with bookmarks, a repeated page and renamed fields", async () => {
    const [a, b] = await files();
    const pair = [
      { bytes: a, name: "a.pdf" },
      { bytes: b, name: "b.pdf" },
    ];
    const sequence = [...sequenceFromFiles([{ pageCount: 6 }, { pageCount: 4 }], true), { file: 1, page: 2, turn: 90 }, { file: 0, page: 0 }];
    const merged = await mergeDocuments(pair, sequence, { bookmarkPerFile: true });
    const pieces = await mergeDocuments(pair, sequence, { bookmarkPerFile: true }, work);
    expect(merged.renamedFields).toBeGreaterThan(0);
    expect({ ...pieces, data: null }).toEqual({ ...merged, data: null });
    expect(same(pieces.data, merged.data)).toBe(true);

    const document = { bytes: a, name: "a.pdf", pageCount: 6 };
    const options = { gaps: [0, 3], insertion: { pages: [1, 0] }, from: { bytes: b, name: "b.pdf" } };
    expect(same((await insertPages(document, options, work)).data, (await insertPages(document, options)).data)).toBe(true);
    const sources = [{ pageCount: 6 }, { pageCount: 4, reverse: true }];
    expect(same((await alternatePdfs(pair, sources, work)).data, (await alternatePdfs(pair, sources)).data)).toBe(true);
  });

  it.each<[string, SplitPlanMode]>([
    ["cuts", { type: "cuts", starts: [2, 5] }],
    ["bookmarks", { type: "bookmarks", level: 1 }],
    ["size", { type: "size", maxBytes: 20 * 1024 }],
  ])("split by %s, one part at a time", async (_name, mode) => {
    const bytes = await rich(9, 6000);
    const plain = await splitDocument(bytes, mode, "x");
    const order: string[] = [];
    const pieces = await splitDocument(bytes, mode, "x", { onProgress: ({ done, total }) => void (done < total && order.push("make")) }, {
      open: work.open,
      save: async (doc) => {
        order.push("save");
        return work.save(doc);
      },
    });
    expect(pieces.parts.length).toBeGreaterThan(1);
    expect(pieces.parts.map((p) => ({ ...p, data: null }))).toEqual(plain.parts.map((p) => ({ ...p, data: null })));
    pieces.parts.forEach((part, i) => expect(same(part.data, plain.parts[i]!.data), part.name).toBe(true));
    // Every part is saved before the next one is made.
    expect(order.join(" ")).not.toMatch(/save save/);
    expect(order.filter((step) => step === "save")).toHaveLength(pieces.parts.length);
    expect(order.at(-1)).toBe("save");
  });
});

describe("storedZipFrame", () => {
  const FILES = [
    { name: "report-1.pdf", data: noise(5000, 1) },
    { name: "Übersicht – ملف.pdf", data: noise(3, 2) },
    { name: "folder/empty.pdf", data: new Uint8Array(0) },
  ];
  const build = (files: typeof FILES) => {
    const { headers, end } = storedZipFrame(files.map(({ name, data }) => ({ name, size: data.length, crc: crc32(data) })), new Date(2026, 11, 22, 13, 30, 10));
    return new Uint8Array(Buffer.concat([...files.flatMap((file, i) => [headers[i]!, file.data]), end]));
  };

  it("makes a ZIP that two readers open, with names in any script", () => {
    const zip = build(FILES);
    const read = unzipSync(zip);
    expect(Object.keys(read)).toEqual(FILES.map((file) => file.name));
    for (const file of FILES) expect(same(read[file.name]!, file.data), file.name).toBe(true);
    expect(inspectZip(zip).entries.map((entry) => entry.crc32)).toEqual(FILES.map((file) => crc32(file.data)));
    expect(unzipSync(build([]))).toEqual({});
  });

  it("refuses what an ordinary ZIP cannot hold", () => {
    const big = { name: "a.pdf", size: 3 * 1024 ** 3, crc: 0 };
    expect(() => storedZipFrame([big])).not.toThrow();
    expect(() => storedZipFrame([big, big])).toThrow("Download them one by one");
  });

  it("works out a checksum in pieces", () => {
    const data = noise(10_000, 7);
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(data.subarray(4321), crc32(data.subarray(0, 4321)))).toBe(crc32(data));
  });
});
