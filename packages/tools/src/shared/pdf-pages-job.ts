/**
 * The work of the tools that move whole pages (Merge, Split, Extract, Delete, Rotate, Organizer, Insert, Alternate & Mix),
 * for `pdf-pages.worker.ts`. It gets the visitor's `File`s, reads one only when it is needed, and gives back `Blob`s, so
 * a file is in memory once while the job runs and not at all when it is done.
 */
import { deletePages, extractPages, isPdf, loadPdf, organizePages, pdfInfoOf, rotatePagesBy, type PageOp, type PdfInfo, type PdfWork, type SplitPart } from "@toolwright/core/pdf";
import { formatMegabytes, PDF_SIZES } from "@toolwright/core/file-limits";
import { alternatePdfs, insertPages, type Gap, type InsertResult, type Insertion, type MixResult, type MixSource } from "@toolwright/core/pdf-insert";
import { mergeDocuments, type MergeEntry, type MergeOptions, type MergeResult } from "@toolwright/core/pdf-merge";
import { readOutline, type OutlineItem } from "@toolwright/core/pdf-outline";
import { preparePdf, shareBytes, type SharedBytes } from "@toolwright/core/pdf-pieces";
import { splitDocument, type SplitPlanMode } from "@toolwright/core/pdf-split";
import { crc32 } from "@toolwright/core/zip-files";
import { errorMessage } from "./format";
import { readInto } from "./read-into";

export interface PdfJobs {
  /** Reads what a tool shows about a file. `bookmarks` is for Split. */
  open: { file: File; bookmarks?: boolean };
  unlock: { file: File; password: string; bookmarks?: boolean };
  extract: { file: File; pages: number[] };
  delete: { file: File; pages: number[] };
  rotate: { file: File; turns: number[] };
  organize: { file: File; ops: PageOp[] };
  merge: { files: File[]; sequence: MergeEntry[]; options: MergeOptions };
  insert: { file: File; pageCount: number; gaps: Gap[]; insertion: Insertion; from?: File };
  mix: { files: File[]; sources: MixSource[] };
  split: { file: File; mode: SplitPlanMode; base: string; keepBookmarks: boolean };
}
export type PdfJobType = keyof PdfJobs;

export interface OpenedPdf {
  info: PdfInfo;
  bookmarks: OutlineItem[];
  /** The file without its password or restrictions, when it had any. */
  plain?: Blob;
}

/** A finished file and its checksum, which a ZIP needs. */
export interface MadePdf {
  blob: Blob;
  crc: number;
}

export interface PdfJobResults {
  open: OpenedPdf | "locked";
  unlock: OpenedPdf;
  extract: MadePdf;
  delete: MadePdf;
  rotate: MadePdf;
  organize: MadePdf;
  merge: MergeResult<MadePdf>;
  insert: InsertResult<MadePdf>;
  mix: MixResult<MadePdf>;
  split: { parts: SplitPart<MadePdf>[]; oversized: number };
}

export interface PdfJobProgress {
  label: string;
  done: number;
  total: number;
}
type Report = (progress: PdfJobProgress) => void;

async function readFile(file: Blob, name: string, onRead: (done: number) => void): Promise<SharedBytes> {
  try {
    return await readInto(file, shareBytes(new Uint8Array(file.size)), { onRead });
  } catch (err) {
    // A `File` is only a reference to a file on the disk.
    if (err instanceof DOMException) throw new Error(`${name} could not be read. It may have been moved, renamed or changed. Choose it again.`);
    throw err;
  }
}

/** Opens files and saves results the way the worker does. `reading` and `writing` say what the bar shows. */
function pageWork(reading: (name: string) => string, report: Report, writing: ((done: number, total: number) => PdfJobProgress) | null): PdfWork<File, MadePdf> {
  return {
    async open(file, label) {
      const text = reading(file.name);
      const bytes = await readFile(file, file.name, (done) => report({ label: text, done, total: file.size }));
      report({ label: "Working on the pages", done: 0, total: 1 });
      return loadPdf(bytes, label, Infinity, "pdfPages");
    },
    async save(doc) {
      const prepared = await preparePdf(doc);
      const pieces: Blob[] = [];
      let crc = 0;
      let written = 0;
      prepared.write((piece) => {
        pieces.push(new Blob([piece as Uint8Array<ArrayBuffer>]));
        crc = crc32(piece, crc);
        written += piece.length;
        report(writing ? writing(written, prepared.size) : { label: "Writing the new PDF", done: written, total: prepared.size });
      });
      return { blob: new Blob(pieces, { type: "application/pdf" }), crc };
    },
  };
}

/** What the page needs of a bookmark: the way it scrolls is an object of pdf-lib, which cannot leave the worker. */
const plainBookmarks = (items: readonly OutlineItem[]): OutlineItem[] => items.map(({ title, page, children }) => ({ title, page, view: [], children: plainBookmarks(children) }));

function bookmarksOf(doc: Parameters<typeof readOutline>[0]): OutlineItem[] {
  try {
    return plainBookmarks(readOutline(doc));
  } catch {
    return []; // damaged bookmarks do not stop anyone from splitting the pages
  }
}

async function openPdf({ file, bookmarks }: PdfJobs["open"], report: Report): Promise<OpenedPdf> {
  const start = await readFile(file.slice(0, 1024), file.name, () => undefined);
  if (!isPdf(start)) throw new Error(`${file.name} does not look like a PDF file.`);
  const doc = await pageWork(() => "Reading the PDF", report, null).open(file);
  return { info: pdfInfoOf(doc), bookmarks: bookmarks ? bookmarksOf(doc) : [] };
}

/** Taking the encryption off needs several copies of the file, so a protected one can be less big. */
function checkLockedSize({ name, size }: File) {
  if (size > PDF_SIZES.maxBytes) throw new Error(`${name} is password-protected. A protected PDF can be up to ${formatMegabytes(PDF_SIZES.maxBytes)} here, and this one is ${formatMegabytes(size)}.`);
}

/** Takes the encryption off in memory, then reads the plain file like any other. */
async function openDecrypted({ file, bookmarks }: PdfJobs["open"], password: string, report: Report): Promise<OpenedPdf> {
  const { decryptPdf } = await import("@toolwright/core/pdf-crypto");
  const sealed = await readFile(file, file.name, (done) => report({ label: "Reading the PDF", done, total: file.size }));
  const plain = await decryptPdf(sealed, password);
  const doc = await loadPdf(shareBytes(plain), undefined, Infinity, "pdfPages");
  return { info: pdfInfoOf(doc), bookmarks: bookmarks ? bookmarksOf(doc) : [], plain: new Blob([plain as Uint8Array<ArrayBuffer>], { type: "application/pdf" }) };
}

/**
 * A password-protected PDF gives "locked". One that opens without a password (it only restricts printing or copying) is
 * decrypted at once, as any reader would open it. The code for that loads only when such a file turns up.
 */
async function openOrLocked(job: PdfJobs["open"], report: Report): Promise<OpenedPdf | "locked"> {
  try {
    return await openPdf(job, report);
  } catch (err) {
    if (!/password-protected/.test(errorMessage(err))) throw err;
    checkLockedSize(job.file);
    const { readPdfSecurity } = await import("@toolwright/core/pdf-crypto");
    const security = await readPdfSecurity(await readFile(job.file, job.file.name, () => undefined));
    return security && !security.needsPassword ? openDecrypted(job, "", report) : "locked";
  }
}

const named = (file: File) => ({ bytes: file, name: file.name });

const RUN: { [K in PdfJobType]: (job: PdfJobs[K], report: Report) => Promise<PdfJobResults[K]> } = {
  open: openOrLocked,
  unlock: (job, report) => openDecrypted(job, job.password, report),
  extract: (job, report) => extractPages(job.file, job.pages, single(report)),
  delete: (job, report) => deletePages(job.file, job.pages, single(report)),
  rotate: (job, report) => rotatePagesBy(job.file, job.turns, single(report)),
  organize: (job, report) => organizePages(job.file, job.ops, single(report)),
  merge: (job, report) => mergeDocuments(job.files.map(named), job.sequence, job.options, several(report)),
  insert: ({ file, pageCount, gaps, insertion, from }, report) => insertPages({ ...named(file), pageCount }, { gaps, insertion, from: from && named(from) }, several(report)),
  mix: (job, report) => alternatePdfs(job.files.map(named), job.sources, several(report)),
  split({ file, mode, base, keepBookmarks }, report) {
    let at = { done: 0, total: 1 };
    const label = () => (mode.type === "size" ? `Page ${at.done + 1} of ${at.total}` : `File ${Math.min(at.done + 1, at.total)} of ${at.total}`);
    const work = pageWork(() => "Reading the PDF", report, (done, total) => ({ label: label(), done: at.done + (mode.type === "size" ? 0 : done / total), total: at.total }));
    return splitDocument(file, mode, base, { keepBookmarks, onProgress: (p) => { at = p; if (p.done < p.total) report({ label: label(), ...p }); } }, work);
  },
};

const single = (report: Report) => pageWork(() => "Reading the PDF", report, null);
const several = (report: Report) => pageWork((name) => `Reading ${name}`, report, null);

export function runPdfJob<K extends PdfJobType>(type: K, job: PdfJobs[K], report: Report = () => undefined): Promise<PdfJobResults[K]> {
  return RUN[type](job, report);
}
