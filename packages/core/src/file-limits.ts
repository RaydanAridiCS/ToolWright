/**
 * Shared safety limits for untrusted user files across Toolwright tools.
 * Pure TypeScript: no React, no DOM, no network.
 */

import { inspectZip, ZIP_LIMITS, type ZipArchiveIndex } from "./zip-files";
import { ENCRYPT_LIMITS } from "./encrypt-file";
import { GIF_LIMITS } from "./gif-limits";
import { OCR_LIMITS } from "./ocr";
import { QR_SCAN_LIMITS } from "./qr-code-scanner";

const MB = 1024 * 1024;

/**
 * PDF sizes. Every PDF tool reads them from here. Above `warnBytes` the visitor is asked before the file is read, on a
 * small device from `smallDeviceWarnBytes` on. Above `maxBytes` one file is refused, on every device.
 */
export const PDF_SIZES = {
  warnBytes: 100 * MB,
  smallDeviceWarnBytes: 50 * MB,
  maxBytes: 300 * MB,
} as const;

/**
 * Merge, Split, Extract, Delete, Rotate and Alternate & Mix work in a worker that holds the file once, so they take more.
 * The Page Organizer and Insert work the same way, but with thousands of pages their lists need too much memory on top.
 */
export const PDF_PAGE_SIZES = {
  ...PDF_SIZES,
  maxBytes: 500 * MB,
} as const;

/** For Merge and Alternate & Mix, which need all of their files in memory together. */
export const PDF_PAGES_TOTAL_BYTES = 1000 * MB;

export const HASH_MAX_BYTES = 500 * MB;

export const FILE_LIMITS = {
  pdf: {
    maxBytes: PDF_SIZES.maxBytes,
    maxPages: 5_000,
    maxNestingDepth: 200,
  },
  pdfPages: {
    maxBytes: PDF_PAGE_SIZES.maxBytes,
  },
  docx: {
    maxBytes: 100 * MB,
    maxEntries: 5_000,
    maxEntryBytes: 64 * MB,
    maxTotalExtractedBytes: 200 * MB,
    maxCompressionRatio: 100,
  },
  pptx: {
    maxBytes: 100 * MB,
    maxSlides: 500,
    maxEntries: 5_000,
    maxEntryBytes: 64 * MB,
    maxXmlBytes: 120 * MB,
    maxCompressionRatio: 100,
  },
  xlsx: {
    maxBytes: 100 * MB,
    maxEntries: 5_000,
    maxEntryBytes: 128 * MB,
    maxTotalExtractedBytes: 400 * MB,
    maxCompressionRatio: 100,
  },
  zip: ZIP_LIMITS,
  svg: {
    maxBytes: 20 * MB,
  },
  html: {
    maxBytes: 20 * MB,
  },
  image: {
    maxBytes: 100 * MB,
    maxPixels: 50_000_000,
    maxDimension: 16_384,
  },
  /** Compress, Convert and Resize, which open one picture at a time. */
  bigImage: {
    maxBytes: 200 * MB,
    maxPixels: 100_000_000,
    /** Above this many pixels the visitor is asked first. */
    warnPixels: 50_000_000,
    maxDimension: 16_384,
  },
  gif: {
    maxBytes: GIF_LIMITS.maxFileBytes,
    maxFrames: GIF_LIMITS.maxFrames,
    maxPixels: GIF_LIMITS.maxTotalPixels,
  },
  qr: {
    maxBytes: QR_SCAN_LIMITS.maxImageBytes,
    maxPixels: 50_000_000,
    maxDimension: 16_384,
    maxDecodeDimension: QR_SCAN_LIMITS.maxDecodeDimension,
  },
  ocr: {
    maxBytes: OCR_LIMITS.maxFileMB * MB,
    maxPages: OCR_LIMITS.maxPages,
    maxImagePixels: OCR_LIMITS.maxImagePixels,
  },
} as const;

export type FileKind = "pdf" | "pdfPages" | "docx" | "pptx" | "xlsx" | "zip" | "svg" | "html" | "image" | "bigImage" | "gif" | "qr" | "ocr";

export interface LimitCheck {
  /** Set when the file must not be processed. */
  refuse?: string;
  /** Set when it can be processed but may be slow. */
  warn?: string;
}

/** What the browser tells about the device. Both are hints: they move the warning and never refuse a file. */
export interface DeviceHint {
  /** `navigator.deviceMemory`, rounded by the browser. Missing in Firefox and Safari. */
  memoryGB?: number;
  /** The main pointer is a finger. Used only when the memory is not known. */
  coarsePointer?: boolean;
}

export function isSmallDevice({ memoryGB, coarsePointer }: DeviceHint): boolean {
  return memoryGB === undefined ? coarsePointer === true : memoryGB <= 4;
}

/** "240 MB", "300.4 MB". One decimal, and only when it says something. */
export function formatMegabytes(bytes: number): string {
  return `${(Math.ceil((bytes / MB) * 10) / 10).toString()} MB`;
}

/** `pdfTogether` is for the page tools that open several files at once. */
export type OpenKind = "pdf" | "pdfPages" | "pdfTogether" | "zip" | "encrypt" | "hash";

interface OpenSizes {
  warnBytes: number;
  smallDeviceWarnBytes: number;
  maxBytes: number;
  maxTotalBytes?: number;
}

const OPEN_SIZES: Record<OpenKind, OpenSizes> = {
  pdf: PDF_SIZES,
  pdfPages: PDF_PAGE_SIZES,
  pdfTogether: { ...PDF_PAGE_SIZES, maxTotalBytes: PDF_PAGES_TOTAL_BYTES },
  // The files for a new ZIP, and the ZIP to unpack. Zip Files shows by itself when all files together are too much.
  zip: { warnBytes: 200 * MB, smallDeviceWarnBytes: 100 * MB, maxBytes: ZIP_LIMITS.maxArchiveBytes },
  encrypt: { warnBytes: 250 * MB, smallDeviceWarnBytes: 125 * MB, maxBytes: ENCRYPT_LIMITS.maxEncryptedBytes },
  hash: { warnBytes: 200 * MB, smallDeviceWarnBytes: 100 * MB, maxBytes: HASH_MAX_BYTES },
};

/**
 * Asked before files are read into memory. `sizes` are the new files, `openBytes` is what the tool already has: the
 * warning counts them together. The refusal looks at each file alone, and at all of them where the kind has a total.
 */
export function checkOpenSize(kind: OpenKind, sizes: readonly number[], device: DeviceHint = {}, openBytes = 0): LimitCheck {
  const limits = OPEN_SIZES[kind];
  const largest = Math.max(0, ...sizes);
  if (largest > limits.maxBytes) {
    const [what, advice] = kind.startsWith("pdf") ? ["A PDF", " Split it or make it smaller with a program on your computer first."] : ["A file", ""];
    return { refuse: `This file is ${formatMegabytes(largest)}. ${what} can be up to ${formatMegabytes(limits.maxBytes)} here.${advice}` };
  }
  const total = sizes.reduce((sum, size) => sum + size, openBytes);
  if (limits.maxTotalBytes !== undefined && total > limits.maxTotalBytes) {
    return { refuse: `Together these files are ${formatMegabytes(total)}. Up to ${formatMegabytes(limits.maxTotalBytes)} can be open here at once.` };
  }
  const big = isSmallDevice(device) ? total >= limits.smallDeviceWarnBytes : total > limits.warnBytes;
  if (!big) return {};
  const what = sizes.length === 1 && openBytes === 0 ? `This is a big file (${formatMegabytes(total)}).` : `Together these files are big (${formatMegabytes(total)}).`;
  return { warn: `${what} Your device may slow down, or this tab may crash. Save your other work first.` };
}

/**
 * For content that takes far more memory opened than its file size tells: sound, pictures and animations. `bytes` is what it
 * takes opened, and `warnBytes` is above what the visitor is asked, half of it on a small device.
 */
export function checkOpenMemory(bytes: number, warnBytes: number, device: DeviceHint = {}, what = "Opened, this file"): LimitCheck {
  const big = isSmallDevice(device) ? bytes >= warnBytes / 2 : bytes > warnBytes;
  return big ? { warn: `${what} takes about ${Math.round(bytes / MB)} MB of memory. Your device may slow down, or this tab may crash. Save your other work first.` } : {};
}

/** For batches that keep every result until the visitor clears it. `warnCount` is half as much on a small device. */
export function checkBatchCount(count: number, warnCount: number, device: DeviceHint = {}): LimitCheck {
  const big = isSmallDevice(device) ? count >= warnCount / 2 : count > warnCount;
  return big ? { warn: `These are ${count} pictures, and every result stays in memory until you clear it. Your device may slow down, or this tab may crash. Save your other work first.` } : {};
}

/** More than this, iPhones cannot draw (the ceiling of a canvas in iOS Safari is about 16.7 million pixels). */
export const PHONE_CANVAS_PIXELS = 16_000_000;

/** A note for phones and tablets. The page finds out for sure only when it draws the result. */
export function checkPhoneCanvas(pixels: number, { coarsePointer }: DeviceHint): LimitCheck {
  return coarsePointer && pixels > PHONE_CANVAS_PIXELS ? { warn: `This picture has ${Math.round(pixels / 1e6)} million pixels. Some phones cannot save pictures this large.` } : {};
}

export class FileLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileLimitError";
  }
}

function maxBytesFor(kind: FileKind): number {
  if (kind === "zip") return FILE_LIMITS.zip.maxArchiveBytes;
  return FILE_LIMITS[kind].maxBytes;
}

/** Verifies that a file is non-empty and within the size cap for its kind. */
export function checkFileSize(kind: FileKind, byteLength: number, label = "This file"): void {
  if (byteLength <= 0) {
    throw new FileLimitError(`${label} is empty.`);
  }
  const limit = maxBytesFor(kind);
  if (byteLength > limit) {
    throw new FileLimitError(
      `${label} is ${(byteLength / MB).toFixed(1)} MB, which exceeds the ${Math.round(limit / MB)} MB browser limit.`,
    );
  }
}

/** Verifies that a PDF page count is within safe browser bounds. */
export function checkPdfPageCount(pageCount: number, maxPages: number = FILE_LIMITS.pdf.maxPages): void {
  if (!Number.isInteger(pageCount) || pageCount < 0) {
    throw new FileLimitError("This PDF has an invalid page count.");
  }
  if (pageCount > maxPages) {
    throw new FileLimitError(
      `This PDF claims ${pageCount.toLocaleString("en-US")} pages, which exceeds the ${maxPages.toLocaleString("en-US")}-page browser limit.`,
    );
  }
}

/**
 * Scans raw PDF bytes before full parsing to reject obvious hostile PDFs early:
 * - Unreasonably huge declared `/Count N` values in page tree dictionaries (e.g. 1,000,000 pages)
 * - Excessive dictionary/array nesting depth (`<<` / `[`) that can overflow recursive parsers.
 */
export function precheckPdfStructure(bytes: Uint8Array, label = "PDF", kind: "pdf" | "pdfPages" = "pdf"): void {
  checkFileSize(kind, bytes.length, label);
  // Inspect ASCII structure in bounded slices (skipping binary stream bodies roughly by ignoring high bytes).
  // Check declared /Count values in page trees without allocating a full decoded string for huge files.
  const scanLimit = Math.min(bytes.length, 4 * MB);
  const sample = new TextDecoder("latin1").decode(bytes.subarray(0, scanLimit));

  // Reject hostile /Count values (e.g. `/Type /Pages /Count 1000000`).
  for (const match of sample.matchAll(/\/Count\s+(\d{5,})/g)) {
    const claimed = Number(match[1]);
    if (Number.isFinite(claimed) && claimed > FILE_LIMITS.pdf.maxPages) {
      checkPdfPageCount(claimed);
    }
  }

  // Check bracket/dictionary nesting depth outside PDF literal strings `(...)`, comments `%...\n`,
  // and binary `stream ... endstream` payloads. Reset depth at each `endobj` since indirect objects
  // are independent.
  let depth = 0;
  let inLiteral = 0;
  let escaped = false;
  for (let i = 0; i < sample.length; i++) {
    const ch = sample.charCodeAt(i);
    if (inLiteral > 0) {
      if (escaped) {
        escaped = false;
      } else if (ch === 0x5c) {
        escaped = true;
      } else if (ch === 0x28) {
        inLiteral++;
      } else if (ch === 0x29) {
        inLiteral--;
      }
      continue;
    }
    // Skip PDF comments `% ... \n`
    if (ch === 0x25) {
      while (i < sample.length && sample.charCodeAt(i) !== 0x0a && sample.charCodeAt(i) !== 0x0d) {
        i++;
      }
      continue;
    }
    // Skip binary `stream ... endstream` payloads so random image/compressed bytes are not parsed as brackets.
    if (
      ch === 0x73 &&
      sample.startsWith("stream", i) &&
      (i === 0 ||
        sample.charCodeAt(i - 1) <= 0x20 ||
        sample.charCodeAt(i - 1) === 0x3e)
    ) {
      const after = sample.charCodeAt(i + 6);
      if (after === 0x0a || (after === 0x0d && sample.charCodeAt(i + 7) === 0x0a)) {
        const endIdx = sample.indexOf("endstream", i + 7);
        if (endIdx === -1) break;
        i = endIdx + 8;
        continue;
      }
    }
    // Reset nesting depth at `endobj` boundaries.
    if (
      ch === 0x65 &&
      sample.startsWith("endobj", i) &&
      (i === 0 || sample.charCodeAt(i - 1) <= 0x20)
    ) {
      depth = 0;
      i += 5;
      continue;
    }
    if (ch === 0x28) {
      inLiteral = 1;
    } else if (ch === 0x5b) {
      depth++;
      if (depth > FILE_LIMITS.pdf.maxNestingDepth) {
        throw new FileLimitError(
          `${label} is nested too deeply (over ${FILE_LIMITS.pdf.maxNestingDepth} levels) and was refused for safety.`,
        );
      }
    } else if (ch === 0x5d) {
      if (depth > 0) depth--;
    } else if (ch === 0x3c && sample.charCodeAt(i + 1) === 0x3c) {
      depth++;
      i++;
      if (depth > FILE_LIMITS.pdf.maxNestingDepth) {
        throw new FileLimitError(
          `${label} is nested too deeply (over ${FILE_LIMITS.pdf.maxNestingDepth} levels) and was refused for safety.`,
        );
      }
    } else if (ch === 0x3e && sample.charCodeAt(i + 1) === 0x3e) {
      if (depth > 0) depth--;
      i++;
    }
  }
}

/** Verifies image dimensions and total pixel count before canvas allocation. */
export function checkImagePixels(
  width: number,
  height: number,
  maxPixels: number = FILE_LIMITS.image.maxPixels,
  maxDimension: number = FILE_LIMITS.image.maxDimension,
): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new FileLimitError("This image has invalid dimensions.");
  }
  if (width > maxDimension || height > maxDimension) {
    throw new FileLimitError(
      `This image is ${Math.round(width)} × ${Math.round(height)} px, which exceeds the ${maxDimension.toLocaleString("en-US")} px per-side browser limit.`,
    );
  }
  const pixels = width * height;
  if (pixels > maxPixels) {
    throw new FileLimitError(
      `This image is ${(pixels / 1_000_000).toFixed(1)} megapixels, which exceeds the ${Math.round(maxPixels / 1_000_000)} megapixel browser limit.`,
    );
  }
}

/**
 * Refuses oversized SVGs and XML/SVG entity-expansion bombs (`<!ENTITY ...>` inside `<!DOCTYPE`)
 * before any DOM or XML parser runs.
 */
export function checkSvgSafety(source: string, maxBytes: number = FILE_LIMITS.svg.maxBytes): void {
  const byteLength = new TextEncoder().encode(source).length;
  if (byteLength === 0) throw new FileLimitError("The SVG is empty.");
  if (byteLength > maxBytes) {
    throw new FileLimitError(
      `This SVG is ${(byteLength / MB).toFixed(1)} MB, which exceeds the ${Math.round(maxBytes / MB)} MB browser limit.`,
    );
  }
  if (/<!ENTITY\b/i.test(source)) {
    throw new FileLimitError(
      "This SVG declares XML entities (<!ENTITY>), which are refused to prevent entity-expansion attacks.",
    );
  }
}

/**
 * Checks XML text extracted from Office containers (.docx / .pptx / .xlsx) for entity declarations
 * before it is parsed.
 */
export function checkXmlEntitySafety(xmlText: string): void {
  if (/<!ENTITY\b/i.test(xmlText)) {
    throw new FileLimitError(
      "This document declares XML entities (<!ENTITY>), which are refused for safety.",
    );
  }
}

/**
 * Inspects a ZIP-based container (ZIP, DOCX, PPTX or XLSX) via its Central Directory without decompressing
 * any entry, refusing oversized archives, excessive entry counts, zip bombs (>100× ratio) or
 * total uncompressed sizes above the per-format limit.
 */
export function checkArchiveSafety(bytes: Uint8Array, kind: "zip" | "docx" | "pptx" | "xlsx"): ZipArchiveIndex {
  checkFileSize(kind, bytes.length, `This ${kind.toUpperCase()} file`);
  const opts =
    kind === "docx" || kind === "xlsx"
      ? {
          maxArchiveBytes: FILE_LIMITS[kind].maxBytes,
          maxEntries: FILE_LIMITS[kind].maxEntries,
          maxEntryBytes: FILE_LIMITS[kind].maxEntryBytes,
          maxTotalExtractedBytes: FILE_LIMITS[kind].maxTotalExtractedBytes,
          maxCompressionRatio: FILE_LIMITS[kind].maxCompressionRatio,
        }
      : kind === "pptx"
        ? {
            maxArchiveBytes: FILE_LIMITS.pptx.maxBytes,
            maxEntries: FILE_LIMITS.pptx.maxEntries,
            maxEntryBytes: FILE_LIMITS.pptx.maxEntryBytes,
            maxTotalExtractedBytes: FILE_LIMITS.pptx.maxXmlBytes * 2,
            maxCompressionRatio: FILE_LIMITS.pptx.maxCompressionRatio,
          }
        : {
            maxArchiveBytes: FILE_LIMITS.zip.maxArchiveBytes,
            maxEntries: FILE_LIMITS.zip.maxEntries,
            maxEntryBytes: FILE_LIMITS.zip.maxEntryBytes,
            maxTotalExtractedBytes: FILE_LIMITS.zip.maxTotalExtractedBytes,
            maxCompressionRatio: FILE_LIMITS.zip.maxCompressionRatio,
          };

  const index = inspectZip(bytes, opts);
  if (kind !== "zip") {
    if (index.exceedsTotalLimit) {
      throw new FileLimitError(
        `This ${kind.toUpperCase()} file expands beyond the ${Math.round(opts.maxTotalExtractedBytes / MB)} MB safety limit and was refused.`,
      );
    }
    const bombEntry = index.entries.find((e) => !e.isDirectory && e.refusedReason && !e.encrypted);
    if (bombEntry) {
      throw new FileLimitError(
        `This ${kind.toUpperCase()} file contains an unsafe entry ("${bombEntry.safePath}"): ${bombEntry.refusedReason}`,
      );
    }
  }
  return index;
}
