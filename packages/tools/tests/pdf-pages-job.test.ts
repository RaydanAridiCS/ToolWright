// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deletePages, extractPages, getPdfInfo, organizePages, rotatePagesBy } from "@toolwright/core/pdf";
import { alternatePdfs, insertPages } from "@toolwright/core/pdf-insert";
import { mergeDocuments, sequenceFromFiles } from "@toolwright/core/pdf-merge";
import { splitDocument } from "@toolwright/core/pdf-split";
import { crc32 } from "@toolwright/core/zip-files";
import { runInPdfWorker } from "../src/shared/pdf-pages-client";
import { runPdfJob, type MadePdf, type OpenedPdf } from "../src/shared/pdf-pages-job";
import { WORKER_TIMEOUTS } from "../src/shared/worker-watchdog";
import { zipBlobs } from "../src/shared/zip";
import { makePdf as pages } from "../../core/tests/make-pdf";
import { stubPdfWorker } from "./pdf-worker-stub";

const FIXTURES = join(import.meta.dirname, "../../core/tests/fixtures/pdf");
const fixture = (name: string) => new Uint8Array(readFileSync(join(FIXTURES, name)));
const asFile = (bytes: Uint8Array, name = "made-up.pdf") => new File([bytes as Uint8Array<ArrayBuffer>], name, { type: "application/pdf" });

async function expectSame({ blob, crc }: MadePdf, expected: Uint8Array) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  expect(Buffer.compare(bytes, expected)).toBe(0);
  expect(blob.type).toBe("application/pdf");
  expect(crc).toBe(crc32(bytes));
}

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T03:04:05Z") }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the jobs of the page tools", () => {
  it("make the same files as the functions they run", async () => {
    const a = await pages(6, "A");
    const b = await pages(4, "B");
    const file = asFile(a);
    await expectSame(await runPdfJob("extract", { file, pages: [5, 1] }), await extractPages(a, [5, 1]));
    await expectSame(await runPdfJob("delete", { file, pages: [0] }), await deletePages(a, [0]));
    await expectSame(await runPdfJob("rotate", { file, turns: [90, 180] }), await rotatePagesBy(a, [90, 180]));
    await expectSame(await runPdfJob("organize", { file, ops: [{ source: 2, rotate: 90 }, { source: 0 }] }), await organizePages(a, [{ source: 2, rotate: 90 }, { source: 0 }]));

    const files = [asFile(a, "a.pdf"), asFile(b, "b.pdf")];
    const pair = [{ bytes: a, name: "a.pdf" }, { bytes: b, name: "b.pdf" }];
    const sequence = sequenceFromFiles([{ pageCount: 6 }, { pageCount: 4 }]);
    const merged = await runPdfJob("merge", { files, sequence, options: { bookmarkPerFile: true } });
    await expectSame(merged.data, (await mergeDocuments(pair, sequence, { bookmarkPerFile: true })).data);
    expect(merged.pages).toBe(10);
    const inserted = await runPdfJob("insert", { file: files[0]!, pageCount: 6, gaps: [2], insertion: { pages: [3] }, from: files[1] });
    await expectSame(inserted.data, (await insertPages({ ...pair[0]!, pageCount: 6 }, { gaps: [2], insertion: { pages: [3] }, from: pair[1] })).data);
    const sources = [{ pageCount: 6 }, { pageCount: 4, reverse: true }];
    await expectSame((await runPdfJob("mix", { files, sources })).data, (await alternatePdfs(pair, sources)).data);

    const split = await runPdfJob("split", { file, mode: { type: "every", pages: 4 }, base: "x", keepBookmarks: true });
    const expected = await splitDocument(a, { type: "every", pages: 4 }, "x");
    expect(split.parts.map((part) => part.name)).toEqual(expected.parts.map((part) => part.name));
    for (const [i, part] of split.parts.entries()) await expectSame(part.data, expected.parts[i]!.data);

    // The ZIP is put together from the finished parts and their checksums, without reading them.
    const zip = unzipSync(new Uint8Array(await zipBlobs([...split.parts, split.parts[0]!].map((part) => ({ name: part.name, ...part.data }))).arrayBuffer()));
    expect(Object.keys(zip)).toEqual([...split.parts.map((part) => part.name), split.parts[0]!.name.replace(".pdf", " (2).pdf")]);
    expect(Buffer.compare(zip[split.parts[1]!.name]!, expected.parts[1]!.data)).toBe(0);
  });

  it("opens a file with its page sizes, and its bookmarks where a tool wants them", async () => {
    const bytes = await pages(3, "Chapter");
    const plain = await runPdfJob("open", { file: asFile(bytes) });
    expect(plain).toEqual({ info: await getPdfInfo(bytes), bookmarks: [] });
    const { bookmarks } = (await runPdfJob("open", { file: asFile(bytes), bookmarks: true })) as OpenedPdf;
    expect(bookmarks.map(({ title, page }) => [title, page])).toEqual([["Chapter 1", 0], ["Chapter 2", 1], ["Chapter 3", 2]]);
    // Everything goes through `postMessage`.
    expect(structuredClone(bookmarks)).toEqual(bookmarks);
  });

  it("asks for a password only where one is needed, and hands back the plain file", async () => {
    const locked = asFile(fixture("encrypted/aes-256.pdf"), "locked.pdf");
    expect(await runPdfJob("open", { file: locked })).toBe("locked");
    await expect(runPdfJob("unlock", { file: locked, password: "wrong" })).rejects.toThrow(/password/i);

    const restricted = (await runPdfJob("open", { file: asFile(fixture("encrypted/owner-only.pdf")) })) as OpenedPdf;
    expect(restricted.info.pageCount).toBeGreaterThan(0);
    const plain = new Uint8Array(await restricted.plain!.arrayBuffer());
    expect((await getPdfInfo(plain)).pageCount).toBe(restricted.info.pageCount);
  });

  it("explains a file that is not a PDF, is damaged, or is gone", async () => {
    await expect(runPdfJob("open", { file: asFile(new TextEncoder().encode("just some text"), "notes.pdf") })).rejects.toThrow("notes.pdf does not look like a PDF file.");
    await expect(runPdfJob("open", { file: asFile(fixture("corrupt.pdf")) })).rejects.toThrow(/could not be read/);
    const gone = asFile(await pages(2, "A"), "moved.pdf");
    const unreadable = new ReadableStream({ type: "bytes", pull: () => Promise.reject(new DOMException("The requested file could not be read", "NotReadableError")) });
    vi.spyOn(gone, "stream").mockReturnValue(unreadable as ReturnType<File["stream"]>);
    await expect(runPdfJob("extract", { file: gone, pages: [0] })).rejects.toThrow("moved.pdf could not be read. It may have been moved, renamed or changed. Choose it again.");
  });

  it("reports every step, in order and never past the end", async () => {
    const seen: { label: string; done: number; total: number }[] = [];
    const a = asFile(await pages(3, "A"), "a.pdf");
    const b = asFile(await pages(3, "B"), "b.pdf");
    await runPdfJob("merge", { files: [a, b], sequence: sequenceFromFiles([{ pageCount: 3 }, { pageCount: 3 }]), options: {} }, (p) => seen.push(p));
    expect([...new Set(seen.map((p) => p.label))]).toEqual(["Reading a.pdf", "Working on the pages", "Reading b.pdf", "Writing the new PDF"]);
    seen.length = 0;
    await runPdfJob("split", { file: a, mode: { type: "each" }, base: "x", keepBookmarks: true }, (p) => seen.push(p));
    expect([...new Set(seen.map((p) => p.label))]).toEqual(["Reading the PDF", "Working on the pages", "File 1 of 3", "File 2 of 3", "File 3 of 3"]);
    for (const { done, total } of seen) expect(done).toBeLessThanOrEqual(total);
  });
});

describe("runInPdfWorker", () => {
  const job = async () => ({ file: asFile(await pages(2, "A")), pages: [0] });

  it("gives the result and ends the worker", async () => {
    const jobs = stubPdfWorker();
    const { blob } = await runInPdfWorker("extract", await job());
    expect((await getPdfInfo(new Uint8Array(await blob.arrayBuffer()))).pageCount).toBe(1);
    expect(jobs.map((entry) => entry.ended)).toEqual([true]);
  });

  it("ends the worker on Cancel, and does not start one that nobody wants", async () => {
    const jobs = stubPdfWorker({ silent: ["extract"] });
    const stop = new AbortController();
    const running = runInPdfWorker("extract", await job(), { signal: stop.signal });
    stop.abort();
    await expect(running).rejects.toThrow("Stopped. Nothing was saved.");
    expect(jobs[0]!.ended).toBe(true);
    await expect(runInPdfWorker("extract", await job(), { signal: stop.signal })).rejects.toThrow("Stopped");
    expect(jobs).toHaveLength(1);
  });

  it("gives up only after a long silence, and progress starts the wait again", async () => {
    const jobs = stubPdfWorker({ silent: ["extract"] });
    const given = await job();
    vi.useRealTimers();
    vi.useFakeTimers();
    const onProgress = vi.fn();
    const running = runInPdfWorker("extract", given, { onProgress });
    const failed = expect(running).rejects.toThrow("The PDF took too long and was stopped.");
    vi.advanceTimersByTime(WORKER_TIMEOUTS.pdfPagesMs - 1000);
    jobs[0]!.say({ type: "progress", progress: { label: "Reading the PDF", done: 1, total: 2 } });
    vi.advanceTimersByTime(WORKER_TIMEOUTS.pdfPagesMs - 1000);
    expect(jobs[0]!.ended).toBe(false);
    vi.advanceTimersByTime(1000);
    await failed;
    expect(jobs[0]!.ended).toBe(true);
    expect(onProgress).toHaveBeenCalledOnce();
  });
});
