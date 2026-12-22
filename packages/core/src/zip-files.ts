/**
 * Pure TypeScript ZIP reader, on-demand extractor and archive builder.
 * No React, no DOM, no network.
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

import { Inflate, zipSync } from "fflate";

const MB = 1024 * 1024;

export const ZIP_LIMITS = {
  maxArchiveBytes: 250 * MB,
  maxEntries: 5000,
  maxEntryBytes: 128 * MB,
  maxTotalExtractedBytes: 256 * MB,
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

/** Standard IEEE 802.3 CRC-32 for verifying extracted ZIP entry integrity. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** `before` is the checksum of what came before `data`, for content that arrives in pieces. */
export function crc32(data: Uint8Array, before = 0): number {
  let c = ~before;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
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
  const limits = resolveLimits(options);
  if (bytes.length === 0) throw new ZipError("The file is empty.");
  if (bytes.length > limits.maxArchiveBytes) {
    throw new ZipError(`This archive exceeds the ${Math.round(limits.maxArchiveBytes / MB)} MB browser limit.`);
  }
  if (bytes.length < 22) throw new ZipError("This file is too short to be a valid ZIP archive.");

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocdOffset(bytes, view);
  if (eocdOffset < 0) {
    throw new ZipError("This file is not a valid ZIP archive (end-of-central-directory record not found).");
  }

  let totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdSize = view.getUint32(eocdOffset + 12, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  // Check for ZIP64 locator immediately preceding EOCD.
  if (
    eocdOffset >= 20 &&
    view.getUint32(eocdOffset - 20, true) === SIG_ZIP64_LOCATOR &&
    (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff)
  ) {
    const zip64Offset = readUint64AsNumber(view, eocdOffset - 12);
    if (zip64Offset < 0 || zip64Offset + 56 > bytes.length || view.getUint32(zip64Offset, true) !== SIG_ZIP64_EOCD) {
      throw new ZipError("This ZIP64 archive header is damaged.");
    }
    totalEntries = readUint64AsNumber(view, zip64Offset + 32);
    cdSize = readUint64AsNumber(view, zip64Offset + 40);
    cdOffset = readUint64AsNumber(view, zip64Offset + 48);
  }

  if (totalEntries > limits.maxEntries) {
    throw new ZipError(`This archive contains ${totalEntries.toLocaleString("en-US")} entries, which exceeds the limit of ${limits.maxEntries.toLocaleString("en-US")}.`);
  }
  if (cdOffset < 0 || cdSize < 0 || cdOffset + cdSize > bytes.length) {
    throw new ZipError("This ZIP archive's directory is truncated or corrupted.");
  }

  const entries: ZipIndexEntry[] = [];
  let cursor = cdOffset;
  const cdEnd = cdOffset + cdSize;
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

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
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
    archiveBytes: bytes.length,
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
export function extractZipEntry(archiveBytes: Uint8Array, entry: ZipIndexEntry, options: ExtractZipOptions = {}): Uint8Array {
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

  if (entry.localHeaderOffset < 0 || entry.localHeaderOffset + 30 > archiveBytes.length) {
    throw new ZipError(`Entry "${entry.safePath}" points outside the archive.`);
  }
  const view = new DataView(archiveBytes.buffer, archiveBytes.byteOffset, archiveBytes.byteLength);
  if (view.getUint32(entry.localHeaderOffset, true) !== SIG_LOCAL_HEADER) {
    throw new ZipError(`Local header for "${entry.safePath}" is corrupted.`);
  }
  const localNameLen = view.getUint16(entry.localHeaderOffset + 26, true);
  const localExtraLen = view.getUint16(entry.localHeaderOffset + 28, true);
  const dataStart = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > archiveBytes.length) {
    throw new ZipError(`Compressed data for "${entry.safePath}" is truncated.`);
  }

  const compressed = archiveBytes.subarray(dataStart, dataEnd);
  let output: Uint8Array;

  if (entry.compressionMethod === 0) {
    if (compressed.length > limits.maxEntryBytes) {
      throw new ZipError(`Entry exceeds the ${formatByteLimit(limits.maxEntryBytes)} per-file extraction limit.`);
    }
    output = compressed.slice();
  } else {
    const chunks: Uint8Array[] = [];
    let actualTotal = 0;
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
      chunks.push(chunk.slice());
    });
    const ratioBudget =
      entry.compressedSize > 0
        ? Math.max(limits.minBytesForRatioCheck, Math.floor(entry.compressedSize * limits.maxCompressionRatio))
        : limits.minBytesForRatioCheck;
    const effectiveMaxOutput = Math.min(limits.maxEntryBytes, ratioBudget);
    try {
      if (compressed.length === 0) {
        inflator.push(compressed, true);
      } else {
        for (let offset = 0; offset < compressed.length; ) {
          const remainingBudget = Math.max(0, effectiveMaxOutput - actualTotal);
          const sliceSize = Math.min(
            INFLATE_MAX_SLICE_BYTES,
            Math.max(INFLATE_MIN_SLICE_BYTES, Math.floor(remainingBudget / DEFLATE_MAX_EXPANSION)),
          );
          const end = Math.min(offset + sliceSize, compressed.length);
          inflator.push(compressed.subarray(offset, end), end === compressed.length);
          offset = end;
          if (streamError) break;
        }
      }
    } catch {
      if (!streamError) throw new ZipError(`Could not decompress "${entry.safePath}". The archive may be damaged.`);
    }
    if (streamError) throw streamError;
    output = new Uint8Array(actualTotal);
    let offset = 0;
    for (const c of chunks) {
      output.set(c, offset);
      offset += c.length;
    }
  }

  if ((entry.crc32 !== 0 || output.length > 0) && crc32(output) !== entry.crc32) {
    throw new ZipError(`Checksum mismatch for "${entry.safePath}". The archive may be corrupted.`);
  }
  return output;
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
function deduplicatePath(path: string, seen: Set<string>): string {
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

/** Builds a ZIP archive from the given entries, sanitizing paths and validating limits. */
export function buildZipArchive(entries: readonly ZipCreateEntry[], options: ZipCreateOptions = {}): ZipCreateResult {
  const level = options.level ?? 6;
  if (!isZipCompressionLevel(level)) {
    throw new ZipError("Compression level must be 0 (Store), 1 (Fast), 6 (Balanced) or 9 (Maximum).");
  }
  const maxEntries = options.maxEntries ?? ZIP_LIMITS.maxEntries;
  const maxTotalInputBytes = options.maxTotalInputBytes ?? ZIP_LIMITS.maxArchiveBytes;

  if (entries.length === 0) throw new ZipError("Add at least one file to create a ZIP archive.");
  if (entries.length > maxEntries) {
    throw new ZipError(`Too many files (${entries.length.toLocaleString("en-US")}). Up to ${maxEntries.toLocaleString("en-US")} files are supported.`);
  }

  let totalInputBytes = 0;
  const files: Record<string, Uint8Array> = Object.create(null);
  const seen = new Set<string>();
  const names: string[] = [];

  for (const entry of entries) {
    totalInputBytes += entry.data.length;
    if (totalInputBytes > maxTotalInputBytes) {
      throw new ZipError(`Total input size exceeds the ${Math.round(maxTotalInputBytes / MB)} MB browser limit.`);
    }
    const { safePath } = sanitizeZipPath(entry.name, false);
    const unique = deduplicatePath(safePath, seen);
    files[unique] = entry.data;
    names.push(unique);
  }

  const data = zipSync(files, { level });
  return {
    data,
    entryCount: names.length,
    totalInputBytes,
    outputBytes: data.length,
    level,
    names,
  };
}

/** Extracts multiple selected entries into a downloadable ZIP (for "Download selected" or "Download all"). */
export function repackSelectedEntries(
  archiveBytes: Uint8Array,
  entries: readonly ZipIndexEntry[],
  options: ZipSafetyOptions = {},
): Uint8Array {
  const limits = resolveLimits(options);
  const files: Record<string, Uint8Array> = Object.create(null);
  const seen = new Set<string>();
  let total = 0;
  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const extracted = extractZipEntry(archiveBytes, entry, limits);
    total += extracted.length;
    if (total > limits.maxTotalExtractedBytes) {
      throw new ZipError(`Selected files exceed the ${Math.round(limits.maxTotalExtractedBytes / MB)} MB total extraction limit.`);
    }
    const unique = deduplicatePath(entry.safePath, seen);
    files[unique] = extracted;
  }
  if (Object.keys(files).length === 0) throw new ZipError("Select at least one file to download.");
  return zipSync(files, { level: 0 });
}
