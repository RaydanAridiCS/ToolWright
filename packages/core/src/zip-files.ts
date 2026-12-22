/**
 * Pure TypeScript ZIP reader, on-demand extractor and archive builder.
 * No React, no DOM, no network.
 *
 * An archive is read in ranges, so a page can open one from a `File` without loading it (`inspectZipFrom`,
 * `extractZipEntryFrom`). The functions that take bytes run the same steps.
 *
 * Security model:
 *  - Reads only the Central Directory on open (O(entries), zero decompression).
 *  - Neutralizes path traversal (`..`, drive letters, leading slashes, control characters).
 *  - Detects encrypted entries (ZipCrypto bit 0 and WinZip AES method 99).
 *  - Enforces entry size, total extracted size and compression-ratio limits on declared
 *    headers, and feeds deflate streams in bounded slices (512 B to 64 KB, sized from the
 *    remaining output budget against deflate's ~1032× max expansion), checking size and ratio
 *    after each slice and stopping on the first breach.
 */

import { Deflate, deflateSync, Inflate, zipSync } from "fflate";
import { crc32 } from "./crc32";

export { crc32 };

const MB = 1024 * 1024;

export const ZIP_LIMITS = {
  maxArchiveBytes: 500 * MB,
  maxEntries: 10_000,
  maxEntryBytes: 256 * MB,
  maxTotalExtractedBytes: 512 * MB,
  /** Maximum allowed uncompressed / compressed ratio once an entry reaches `minBytesForRatioCheck`. */
  maxCompressionRatio: 100,
  minBytesForRatioCheck: 10 * 1024,
  maxTextPreviewBytes: 512 * 1024,
  maxImagePreviewBytes: 10 * MB,
} as const;

export const ZIP_LEVELS = [
  { level: 0 as const, label: "Store (no compression)" },
  { level: 1 as const, label: "Fast" },
  { level: 6 as const, label: "Balanced" },
  { level: 9 as const, label: "Maximum" },
] as const;

export type ZipCompressionLevel = 0 | 1 | 6 | 9;

export function isZipCompressionLevel(value: unknown): value is ZipCompressionLevel {
  return value === 0 || value === 1 || value === 6 || value === 9;
}

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

export interface ZipSafetyOptions {
  maxArchiveBytes?: number;
  maxEntries?: number;
  maxEntryBytes?: number;
  maxTotalExtractedBytes?: number;
  maxCompressionRatio?: number;
  minBytesForRatioCheck?: number;
}

export interface ExtractZipOptions extends ZipSafetyOptions {
  /** Optional observer called with cumulative inflated bytes after each decompressed chunk. */
  onInflateProgress?: (bytesReceived: number) => void;
}

const INFLATE_MIN_SLICE_BYTES = 512;
const INFLATE_MAX_SLICE_BYTES = 64 * 1024;
/** RFC 1951 deflate theoretical maximum expansion ratio (~1032:1). */
const DEFLATE_MAX_EXPANSION = 1032;

function formatByteLimit(bytes: number): string {
  return bytes >= MB ? `${Math.round(bytes / MB)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export interface SanitizedPath {
  /** Safe relative POSIX path with no traversal, drive letter or control chars. */
  safePath: string;
  /** Safe single filename for downloading an individual file. */
  downloadName: string;
  /** True when dangerous segments (`..`, leading `/`, drive letter, backslashes or control chars) were stripped. */
  hadTraversal: boolean;
}

/**
 * Strips path traversal (`..`, leading slashes, Windows drive prefixes, backslashes and
 * control characters) from an untrusted archive entry name.
 */
export function sanitizeZipPath(rawName: string, isDirectory = false): SanitizedPath {
  // eslint-disable-next-line no-control-regex
  const hasControl = /[\x00-\x1f\x7f]/.test(rawName);
  // eslint-disable-next-line no-control-regex
  const cleaned = rawName.replace(/[\x00-\x1f\x7f]/g, "");
  const normalized = cleaned.replaceAll("\\", "/");
  const hasDrive = /^[a-zA-Z]:/.test(normalized);
  const withoutDrive = hasDrive ? normalized.slice(2) : normalized;
  const startsAbsolute = withoutDrive.startsWith("/");
  const rawParts = withoutDrive.split("/");
  const safeParts: string[] = [];
  let hadDotDot = false;

  for (const part of rawParts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      hadDotDot = true;
      continue;
    }
    safeParts.push(part);
  }

  const hadTraversal = hasControl || hasDrive || startsAbsolute || hadDotDot;
  if (safeParts.length === 0) {
    return {
      safePath: isDirectory ? "" : "unnamed-entry",
      downloadName: "unnamed-entry",
      hadTraversal: hadTraversal || rawName.trim().length > 0,
    };
  }
  const safePath = safeParts.join("/");
  const downloadName = safeParts[safeParts.length - 1] ?? "unnamed-entry";
  return { safePath, downloadName, hadTraversal };
}

export interface ZipIndexEntry {
  id: number;
  rawName: string;
  safePath: string;
  downloadName: string;
  hadTraversal: boolean;
  isDirectory: boolean;
  compressionMethod: number;
  encrypted: boolean;
  compressedSize: number;
  uncompressedSize: number;
  compressionRatio: number;
  crc32: number;
  modifiedAt: string | null;
  localHeaderOffset: number;
  /** Non-null when this entry is refused for extraction (zip bomb, too large, encrypted or unsupported method). */
  refusedReason: string | null;
}

export interface ZipArchiveIndex {
  archiveBytes: number;
  entries: ZipIndexEntry[];
  fileCount: number;
  directoryCount: number;
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
  encryptedCount: number;
  refusedCount: number;
  traversalCount: number;
  exceedsTotalLimit: boolean;
}

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CENTRAL_HEADER = 0x02014b50;
const SIG_LOCAL_HEADER = 0x04034b50;

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
const latin1Decoder = new TextDecoder("latin1");

function readUint64AsNumber(view: DataView, offset: number): number {
  const lo = view.getUint32(offset, true);
  const hi = view.getUint32(offset + 4, true);
  return hi * 0x1_0000_0000 + lo;
}

function decodeDosDateTime(dosTime: number, dosDate: number): string | null {
  const year = ((dosDate >> 9) & 0x7f) + 1980;
  const month = (dosDate >> 5) & 0x0f;
  const day = dosDate & 0x1f;
  const hour = (dosTime >> 11) & 0x1f;
  const minute = (dosTime >> 5) & 0x3f;
  const second = (dosTime & 0x1f) * 2;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Gives the bytes from `start` up to `end`, for example from a slice of a `File`. */
export type ReadRange = (start: number, end: number) => Promise<Uint8Array>;

/** Steps that ask for ranges of an archive. Whoever runs them has the archive in memory or reads it from a file. */
type RangeSteps<T> = Generator<readonly [start: number, end: number], T, Uint8Array>;

function runInMemory<T>(archive: Uint8Array, steps: RangeSteps<T>): T {
  let step = steps.next();
  while (!step.done) step = steps.next(archive.subarray(step.value[0], step.value[1]));
  return step.value;
}

async function runFrom<T>(read: ReadRange, steps: RangeSteps<T>): Promise<T> {
  let step = steps.next();
  while (!step.done) {
    const [start, end] = step.value;
    const bytes = await read(start, end);
    if (bytes.length !== end - start) throw new ZipError("The archive could not be read to its end. Choose it again.");
    step = steps.next(bytes);
  }
  return step.value;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The end record, the longest comment after it and the ZIP64 locator before it. */
const ARCHIVE_END_BYTES = 22 + 65_535 + 20;
/** How much of an entry is asked for at a time. */
const RANGE_BYTES = 4 * MB;

function findEocdOffset(bytes: Uint8Array, view: DataView): number {
  const minOffset = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen === bytes.length) return i;
    }
  }
  return -1;
}

function resolveLimits(options: ZipSafetyOptions = {}) {
  return {
    maxArchiveBytes: options.maxArchiveBytes ?? ZIP_LIMITS.maxArchiveBytes,
    maxEntries: options.maxEntries ?? ZIP_LIMITS.maxEntries,
    maxEntryBytes: options.maxEntryBytes ?? ZIP_LIMITS.maxEntryBytes,
    maxTotalExtractedBytes: options.maxTotalExtractedBytes ?? ZIP_LIMITS.maxTotalExtractedBytes,
    maxCompressionRatio: options.maxCompressionRatio ?? ZIP_LIMITS.maxCompressionRatio,
    minBytesForRatioCheck: options.minBytesForRatioCheck ?? ZIP_LIMITS.minBytesForRatioCheck,
  };
}

/**
 * Parses a ZIP archive's Central Directory without decompressing any file contents.
 * Throws a readable `ZipError` if the input is empty, oversized, truncated or not a ZIP file.
 */
export function inspectZip(bytes: Uint8Array, options: ZipSafetyOptions = {}): ZipArchiveIndex {
  return runInMemory(bytes, inspectSteps(bytes.length, options));
}

/** The same for an archive that is not in memory. Only its end and its directory are read. */
export function inspectZipFrom(read: ReadRange, archiveBytes: number, options: ZipSafetyOptions = {}): Promise<ZipArchiveIndex> {
  return runFrom(read, inspectSteps(archiveBytes, options));
}

function* inspectSteps(archiveBytes: number, options: ZipSafetyOptions): RangeSteps<ZipArchiveIndex> {
  const limits = resolveLimits(options);
  if (archiveBytes === 0) throw new ZipError("The file is empty.");
  if (archiveBytes > limits.maxArchiveBytes) {
    throw new ZipError(`This archive exceeds the ${Math.round(limits.maxArchiveBytes / MB)} MB browser limit.`);
  }
  if (archiveBytes < 22) throw new ZipError("This file is too short to be a valid ZIP archive.");

  const tail = yield [Math.max(0, archiveBytes - ARCHIVE_END_BYTES), archiveBytes];
  const tailView = viewOf(tail);
  const eocdOffset = findEocdOffset(tail, tailView);
  if (eocdOffset < 0) {
    throw new ZipError("This file is not a valid ZIP archive (end-of-central-directory record not found).");
  }

  let totalEntries = tailView.getUint16(eocdOffset + 10, true);
  let cdSize = tailView.getUint32(eocdOffset + 12, true);
  let cdOffset = tailView.getUint32(eocdOffset + 16, true);

  // Check for ZIP64 locator immediately preceding EOCD.
  if (
    eocdOffset >= 20 &&
    tailView.getUint32(eocdOffset - 20, true) === SIG_ZIP64_LOCATOR &&
    (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff)
  ) {
    const zip64Offset = readUint64AsNumber(tailView, eocdOffset - 12);
    if (zip64Offset < 0 || zip64Offset + 56 > archiveBytes) throw new ZipError("This ZIP64 archive header is damaged.");
    const zip64View = viewOf(yield [zip64Offset, zip64Offset + 56]);
    if (zip64View.getUint32(0, true) !== SIG_ZIP64_EOCD) throw new ZipError("This ZIP64 archive header is damaged.");
    totalEntries = readUint64AsNumber(zip64View, 32);
    cdSize = readUint64AsNumber(zip64View, 40);
    cdOffset = readUint64AsNumber(zip64View, 48);
  }

  if (totalEntries > limits.maxEntries) {
    throw new ZipError(`This archive contains ${totalEntries.toLocaleString("en-US")} entries, which exceeds the limit of ${limits.maxEntries.toLocaleString("en-US")}.`);
  }
  if (cdOffset < 0 || cdSize < 0 || cdOffset + cdSize > archiveBytes) {
    throw new ZipError("This ZIP archive's directory is truncated or corrupted.");
  }

  const directory = yield [cdOffset, cdOffset + cdSize];
  const view = viewOf(directory);
  const entries: ZipIndexEntry[] = [];
  let cursor = 0;
  const cdEnd = cdSize;
  let fileCount = 0;
  let directoryCount = 0;
  let totalCompressedBytes = 0;
  let totalUncompressedBytes = 0;
  let encryptedCount = 0;
  let refusedCount = 0;
  let traversalCount = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > cdEnd) throw new ZipError("This ZIP archive ended before all directory entries could be read.");
    if (view.getUint32(cursor, true) !== SIG_CENTRAL_HEADER) {
      throw new ZipError("This ZIP archive has a corrupted directory entry.");
    }

    const flags = view.getUint16(cursor + 8, true);
    const compressionMethod = view.getUint16(cursor + 10, true);
    const dosTime = view.getUint16(cursor + 12, true);
    const dosDate = view.getUint16(cursor + 14, true);
    const entryCrc = view.getUint32(cursor + 16, true);
    let compressedSize = view.getUint32(cursor + 20, true);
    let uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const externalAttrs = view.getUint32(cursor + 38, true);
    let localHeaderOffset = view.getUint32(cursor + 42, true);

    const headerEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (headerEnd > cdEnd) throw new ZipError("A ZIP directory entry extends past the end of the directory.");

    const nameBytes = directory.subarray(cursor + 46, cursor + 46 + nameLen);
    const isUtf8 = (flags & 0x0800) !== 0;
    const rawName = (isUtf8 ? utf8Decoder : latin1Decoder).decode(nameBytes);

    // Read ZIP64 extra fields when 32-bit fields hold sentinel 0xffffffff.
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      let ex = cursor + 46 + nameLen;
      const exEnd = ex + extraLen;
      while (ex + 4 <= exEnd) {
        const tag = view.getUint16(ex, true);
        const len = view.getUint16(ex + 2, true);
        if (tag === 0x0001 && ex + 4 + len <= exEnd) {
          let p = ex + 4;
          if (uncompressedSize === 0xffffffff && p + 8 <= ex + 4 + len) {
            uncompressedSize = readUint64AsNumber(view, p);
            p += 8;
          }
          if (compressedSize === 0xffffffff && p + 8 <= ex + 4 + len) {
            compressedSize = readUint64AsNumber(view, p);
            p += 8;
          }
          if (localHeaderOffset === 0xffffffff && p + 8 <= ex + 4 + len) {
            localHeaderOffset = readUint64AsNumber(view, p);
          }
          break;
        }
        ex += 4 + len;
      }
    }

    const isDirectory = rawName.endsWith("/") || rawName.endsWith("\\") || ((externalAttrs & 0x10) !== 0 && uncompressedSize === 0);
    const { safePath, downloadName, hadTraversal } = sanitizeZipPath(rawName, isDirectory);
    const encrypted = (flags & 0x0001) !== 0 || compressionMethod === 99;
    const compressionRatio =
      compressedSize > 0
        ? uncompressedSize / compressedSize
        : uncompressedSize > 0
          ? Number.POSITIVE_INFINITY
          : 1;

    let refusedReason: string | null = null;
    if (!isDirectory) {
      if (encrypted) {
        refusedReason = "Password-protected entry (ZipCrypto and AES encrypted ZIPs are not supported).";
      } else if (compressionMethod !== 0 && compressionMethod !== 8) {
        refusedReason = `Unsupported compression method (${compressionMethod}). Only Store and Deflate are supported.`;
      } else if (uncompressedSize > limits.maxEntryBytes) {
        refusedReason = `Entry exceeds the ${Math.round(limits.maxEntryBytes / MB)} MB per-file extraction limit.`;
      } else if (uncompressedSize >= limits.minBytesForRatioCheck && compressionRatio > limits.maxCompressionRatio) {
        const ratioText = Number.isFinite(compressionRatio) ? `${Math.round(compressionRatio)}×` : "extreme";
        refusedReason = `Compression ratio (${ratioText}) exceeds the ${limits.maxCompressionRatio}× safety limit (refused as a possible zip bomb).`;
      }
    }

    if (isDirectory) {
      directoryCount++;
    } else {
      fileCount++;
      totalCompressedBytes += compressedSize;
      totalUncompressedBytes += uncompressedSize;
    }
    if (encrypted) encryptedCount++;
    if (refusedReason) refusedCount++;
    if (hadTraversal) traversalCount++;

    entries.push({
      id: i,
      rawName,
      safePath,
      downloadName,
      hadTraversal,
      isDirectory,
      compressionMethod,
      encrypted,
      compressedSize,
      uncompressedSize,
      compressionRatio,
      crc32: entryCrc,
      modifiedAt: decodeDosDateTime(dosTime, dosDate),
      localHeaderOffset,
      refusedReason,
    });

    cursor = headerEnd;
  }

  return {
    archiveBytes,
    entries,
    fileCount,
    directoryCount,
    totalCompressedBytes,
    totalUncompressedBytes,
    encryptedCount,
    refusedCount,
    traversalCount,
    exceedsTotalLimit: totalUncompressedBytes > limits.maxTotalExtractedBytes,
  };
}

/**
 * Extracts one file entry on demand from the archive bytes, enforcing size, ratio and CRC-32 checks.
 * Feeds compressed deflate bytes in small slices and checks size and ratio limits after each slice,
 * stopping on the first breach so a crafted stream whose actual output exceeds its declared header
 * cannot inflate an entire bomb into memory.
 */
export function extractZipEntry(archive: Uint8Array, entry: ZipIndexEntry, options: ExtractZipOptions = {}): Uint8Array {
  const chunks: Uint8Array[] = [];
  const { size } = runInMemory(archive, extractSteps(archive.length, entry, (chunk) => chunks.push(chunk.slice()), options));
  const output = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    output.set(chunk, at);
    at += chunk.length;
  }
  return output;
}

export interface ExtractedEntry {
  size: number;
  crc: number;
}

/**
 * The same for an archive that is not in memory, and without collecting the content: `write` gets it in chunks, which
 * it has to copy or use at once. The checksum comes last, so nothing may be handed to the visitor before this resolves.
 */
export function extractZipEntryFrom(read: ReadRange, archiveBytes: number, entry: ZipIndexEntry, write: (chunk: Uint8Array) => void, options: ExtractZipOptions = {}): Promise<ExtractedEntry> {
  return runFrom(read, extractSteps(archiveBytes, entry, write, options));
}

function* extractSteps(archiveBytes: number, entry: ZipIndexEntry, write: (chunk: Uint8Array) => void, options: ExtractZipOptions): RangeSteps<ExtractedEntry> {
  const limits = resolveLimits(options);
  if (entry.isDirectory) throw new ZipError("Cannot extract a folder as a single file.");
  if (entry.refusedReason) throw new ZipError(entry.refusedReason);
  if (entry.encrypted) throw new ZipError("Password-protected entries are not supported.");
  if (entry.compressionMethod !== 0 && entry.compressionMethod !== 8) {
    throw new ZipError(`Unsupported compression method (${entry.compressionMethod}).`);
  }
  if (entry.uncompressedSize > limits.maxEntryBytes) {
    throw new ZipError(`Entry exceeds the ${formatByteLimit(limits.maxEntryBytes)} per-file extraction limit.`);
  }
  if (entry.uncompressedSize >= limits.minBytesForRatioCheck && entry.compressionRatio > limits.maxCompressionRatio) {
    throw new ZipError(`Compression ratio exceeds the ${limits.maxCompressionRatio}× safety limit (refused as a possible zip bomb).`);
  }

  if (entry.localHeaderOffset < 0 || entry.localHeaderOffset + 30 > archiveBytes) {
    throw new ZipError(`Entry "${entry.safePath}" points outside the archive.`);
  }
  const header = viewOf(yield [entry.localHeaderOffset, entry.localHeaderOffset + 30]);
  if (header.getUint32(0, true) !== SIG_LOCAL_HEADER) {
    throw new ZipError(`Local header for "${entry.safePath}" is corrupted.`);
  }
  const localNameLen = header.getUint16(26, true);
  const localExtraLen = header.getUint16(28, true);
  const dataStart = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > archiveBytes) {
    throw new ZipError(`Compressed data for "${entry.safePath}" is truncated.`);
  }

  let actualTotal = 0;
  let crc = 0;

  if (entry.compressionMethod === 0) {
    if (entry.compressedSize > limits.maxEntryBytes) {
      throw new ZipError(`Entry exceeds the ${formatByteLimit(limits.maxEntryBytes)} per-file extraction limit.`);
    }
    for (let at = dataStart; at < dataEnd; at += RANGE_BYTES) {
      const part = yield [at, Math.min(at + RANGE_BYTES, dataEnd)];
      crc = crc32(part, crc);
      actualTotal += part.length;
      write(part);
      options.onInflateProgress?.(actualTotal);
    }
  } else {
    let streamError: Error | null = null;
    const inflator = new Inflate((chunk) => {
      if (streamError) return;
      actualTotal += chunk.length;
      options.onInflateProgress?.(actualTotal);
      if (actualTotal > limits.maxEntryBytes) {
        streamError = new ZipError(
          `Entry "${entry.safePath}" expanded beyond the ${formatByteLimit(limits.maxEntryBytes)} limit.`,
        );
        return;
      }
      if (
        actualTotal >= limits.minBytesForRatioCheck &&
        (entry.compressedSize === 0 || actualTotal / entry.compressedSize > limits.maxCompressionRatio)
      ) {
        streamError = new ZipError(
          `Entry "${entry.safePath}" exceeded the ${limits.maxCompressionRatio}× compression ratio limit while extracting (refused as a possible zip bomb).`,
        );
        return;
      }
      crc = crc32(chunk, crc);
      write(chunk);
    });
    const ratioBudget =
      entry.compressedSize > 0
        ? Math.max(limits.minBytesForRatioCheck, Math.floor(entry.compressedSize * limits.maxCompressionRatio))
        : limits.minBytesForRatioCheck;
    const effectiveMaxOutput = Math.min(limits.maxEntryBytes, ratioBudget);
    const inflate = (slice: Uint8Array, last: boolean) => {
      try {
        inflator.push(slice, last);
      } catch {
        if (!streamError) throw new ZipError(`Could not decompress "${entry.safePath}". The archive may be damaged.`);
      }
      if (streamError) throw streamError;
    };
    if (entry.compressedSize === 0) inflate(new Uint8Array(0), true);
    for (let at = dataStart; at < dataEnd; ) {
      const part = yield [at, Math.min(at + RANGE_BYTES, dataEnd)];
      for (let offset = 0; offset < part.length; ) {
        const remainingBudget = Math.max(0, effectiveMaxOutput - actualTotal);
        const sliceSize = Math.min(
          INFLATE_MAX_SLICE_BYTES,
          Math.max(INFLATE_MIN_SLICE_BYTES, Math.floor(remainingBudget / DEFLATE_MAX_EXPANSION)),
        );
        const end = Math.min(offset + sliceSize, part.length);
        inflate(part.subarray(offset, end), at + end === dataEnd);
        offset = end;
      }
      at += part.length;
    }
  }

  if ((entry.crc32 !== 0 || actualTotal > 0) && crc !== entry.crc32) {
    throw new ZipError(`Checksum mismatch for "${entry.safePath}". The archive may be corrupted.`);
  }
  return { size: actualTotal, crc };
}

export type PreviewKind = "text" | "image" | "none";

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "json", "jsonl", "csv", "tsv", "xml", "html", "htm", "svg",
  "css", "scss", "less", "js", "mjs", "cjs", "ts", "tsx", "jsx", "yaml", "yml", "toml",
  "ini", "cfg", "conf", "log", "sh", "bash", "zsh", "py", "rb", "go", "rs", "java", "c",
  "h", "cpp", "hpp", "sql", "graphql", "gql", "env", "gitignore", "editorconfig",
]);

const TEXT_FILENAMES = new Set(["readme", "license", "licence", "dockerfile", "makefile", "changelog", "authors"]);

const IMAGE_MIMES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
};

/**
 * Classifies how an extracted entry can be previewed safely.
 * HTML and SVG are strictly classified as `"text"` so they are never rendered as live documents.
 */
export function classifyZipPreview(safePath: string, uncompressedSize: number): { kind: PreviewKind; mime: string } {
  const base = safePath.split("/").pop()?.toLowerCase() ?? "";
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1) : "";

  if (ext in IMAGE_MIMES) {
    if (uncompressedSize <= ZIP_LIMITS.maxImagePreviewBytes) {
      return { kind: "image", mime: IMAGE_MIMES[ext]! };
    }
    return { kind: "none", mime: IMAGE_MIMES[ext]! };
  }
  if (TEXT_EXTENSIONS.has(ext) || TEXT_FILENAMES.has(base)) {
    if (uncompressedSize <= ZIP_LIMITS.maxTextPreviewBytes) {
      return { kind: "text", mime: "text/plain; charset=utf-8" };
    }
    return { kind: "none", mime: "text/plain; charset=utf-8" };
  }
  return { kind: "none", mime: "application/octet-stream" };
}

export interface ZipCreateEntry {
  name: string;
  data: Uint8Array;
}

export interface ZipCreateOptions {
  level?: ZipCompressionLevel;
  maxEntries?: number;
  maxTotalInputBytes?: number;
}

export interface ZipCreateResult {
  data: Uint8Array;
  entryCount: number;
  totalInputBytes: number;
  outputBytes: number;
  level: ZipCompressionLevel;
  names: string[];
}

/** Deduplicates a sanitized relative path cleanly (`dir/a.txt` -> `dir/a (2).txt`). */
export function deduplicatePath(path: string, seen: Set<string>): string {
  if (!seen.has(path)) {
    seen.add(path);
    return path;
  }
  const slash = path.lastIndexOf("/");
  const dir = slash >= 0 ? path.slice(0, slash + 1) : "";
  const file = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = file.lastIndexOf(".");
  const stem = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot) : "";
  for (let i = 2; ; i++) {
    const candidate = `${dir}${stem} (${i})${ext}`;
    if (!seen.has(candidate)) {
      seen.add(candidate);
      return candidate;
    }
  }
}

/** Checks the level, the number of files and their total size, and gives every file a safe name of its own. */
export function planZip(files: readonly { name: string; size: number }[], options: ZipCreateOptions = {}): { level: ZipCompressionLevel; names: string[]; totalInputBytes: number } {
  const level = options.level ?? 6;
  if (!isZipCompressionLevel(level)) {
    throw new ZipError("Compression level must be 0 (Store), 1 (Fast), 6 (Balanced) or 9 (Maximum).");
  }
  const maxEntries = options.maxEntries ?? ZIP_LIMITS.maxEntries;
  const maxTotalInputBytes = options.maxTotalInputBytes ?? ZIP_LIMITS.maxArchiveBytes;

  if (files.length === 0) throw new ZipError("Add at least one file to create a ZIP archive.");
  if (files.length > maxEntries) {
    throw new ZipError(`Too many files (${files.length.toLocaleString("en-US")}). Up to ${maxEntries.toLocaleString("en-US")} files are supported.`);
  }
  const totalInputBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (totalInputBytes > maxTotalInputBytes) {
    throw new ZipError(`Total input size exceeds the ${Math.round(maxTotalInputBytes / MB)} MB browser limit.`);
  }
  const seen = new Set<string>();
  return { level, names: files.map((file) => deduplicatePath(sanitizeZipPath(file.name, false).safePath, seen)), totalInputBytes };
}

/** Builds a ZIP archive in memory. Zip Files packs one file at a time instead, with `planZip` and `zipPacker`. */
export function buildZipArchive(entries: readonly ZipCreateEntry[], options: ZipCreateOptions = {}): ZipCreateResult {
  const { level, names, totalInputBytes } = planZip(entries.map(({ name, data }) => ({ name, size: data.length })), options);
  const files: Record<string, Uint8Array> = Object.create(null);
  entries.forEach((entry, i) => (files[names[i] as string] = entry.data));
  const data = zipSync(files, { level });
  return { data, entryCount: names.length, totalInputBytes, outputBytes: data.length, level, names };
}

export interface PackedFile extends ExtractedEntry {
  /** 0 is stored, 8 is deflate. */
  method: 0 | 8;
  packedSize: number;
}

/** Compresses one whole file, like `zipSync` does. For files that fit in memory without a thought. */
export function packWhole(data: Uint8Array, level: ZipCompressionLevel): PackedFile & { packed: Uint8Array } {
  const packed = level === 0 ? data : deflateSync(data, { level });
  return { packed, method: level === 0 ? 0 : 8, size: data.length, packedSize: packed.length, crc: crc32(data) };
}

/** Compresses one file that arrives in parts. `write` gets the compressed chunks, which it has to copy or use at once. */
export function zipPacker(level: ZipCompressionLevel, write: (chunk: Uint8Array) => void): { push: (part: Uint8Array) => void; end: () => PackedFile } {
  let size = 0;
  let packedSize = 0;
  let crc = 0;
  const out = (chunk: Uint8Array) => {
    packedSize += chunk.length;
    if (chunk.length > 0) write(chunk);
  };
  const deflate = level === 0 ? null : new Deflate({ level }, out);
  return {
    push(part) {
      size += part.length;
      crc = crc32(part, crc);
      if (deflate) deflate.push(part);
      else out(part);
    },
    end() {
      deflate?.push(new Uint8Array(0), true);
      return { method: deflate ? 8 : 0, size, packedSize, crc };
    },
  };
}
