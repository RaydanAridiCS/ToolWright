/**
 * What the ZIP worker does, apart from its messages. Files and archives are read from where they are, a few megabytes at
 * a time, and results leave as `Blob`s, so memory does not grow with the size of the files.
 */
import {
  classifyZipPreview,
  deduplicatePath,
  extractZipEntryFrom,
  inspectZipFrom,
  packWhole,
  planZip,
  ZIP_LIMITS,
  ZipError,
  zipPacker,
  type ZipArchiveIndex,
  type ZipCompressionLevel,
  type ZipIndexEntry,
} from "@toolwright/core/zip-files";
import { openZipFrame } from "@toolwright/core/zip-frame";
import { createBlobWriter } from "./blob-writer";
import { readParts, readRanges } from "./read-into";

const MB = 1024 * 1024;
/** Files up to this size are compressed whole, which makes them a little smaller than compressing them in parts. */
const WHOLE_BYTES = 8 * MB;

export type ZipJobProgress = (doneBytes: number, totalBytes: number) => void;

export interface ZipInputFile {
  name: string;
  file: File;
}

export interface BuiltZip {
  blob: Blob;
  entryCount: number;
  totalInputBytes: number;
  outputBytes: number;
  level: ZipCompressionLevel;
  names: string[];
}

export async function buildZip(files: readonly ZipInputFile[], options: { level: ZipCompressionLevel }, onProgress: ZipJobProgress = () => undefined): Promise<BuiltZip> {
  const { level, names, totalInputBytes } = planZip(files.map(({ name, file }) => ({ name, size: file.size })), options);
  const frame = openZipFrame();
  const archive = createBlobWriter();
  const content = createBlobWriter();
  let before = 0;
  for (const [i, { file }] of files.entries()) {
    const name = names[i] as string;
    onProgress(before, totalInputBytes);
    if (file.size <= WHOLE_BYTES) {
      const { packed, method, ...sizes } = packWhole(new Uint8Array(await file.arrayBuffer()), level);
      archive.write(frame.add({ name, ...sizes, packedSize: method ? sizes.packedSize : undefined }));
      archive.write(packed);
    } else {
      const packer = zipPacker(level, content.write);
      await readParts(file, (part, done) => {
        packer.push(part);
        onProgress(before + done, totalInputBytes);
      });
      const { method, ...sizes } = packer.end();
      archive.write(frame.add({ name, ...sizes, packedSize: method ? sizes.packedSize : undefined }));
      content.moveTo(archive);
    }
    before += file.size;
  }
  archive.write(frame.end());
  const blob = archive.finish("application/zip");
  return { blob, entryCount: names.length, totalInputBytes, outputBytes: blob.size, level, names };
}

export function inspectArchive(file: Blob): Promise<ZipArchiveIndex> {
  return inspectZipFrom(async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer()), file.size);
}

/** Rejects if any check fails. What was read until then is dropped. */
export async function extractOne(file: Blob, entry: ZipIndexEntry, onProgress: ZipJobProgress = () => undefined): Promise<Blob> {
  const content = createBlobWriter();
  await extractZipEntryFrom(readRanges(file), file.size, entry, content.write, { onInflateProgress: (done) => onProgress(done, entry.uncompressedSize) });
  return content.finish(classifyZipPreview(entry.safePath, entry.uncompressedSize).mime);
}

/** Several files of an archive as one new ZIP, stored without compression. */
export async function extractMany(file: Blob, entries: readonly ZipIndexEntry[], onProgress: ZipJobProgress = () => undefined): Promise<{ blob: Blob; count: number }> {
  const wanted = entries.filter((entry) => !entry.isDirectory);
  if (wanted.length === 0) throw new ZipError("Select at least one file to download.");
  const read = readRanges(file);
  const expected = wanted.reduce((sum, entry) => sum + entry.uncompressedSize, 0);
  const frame = openZipFrame();
  const archive = createBlobWriter();
  const content = createBlobWriter();
  const seen = new Set<string>();
  let total = 0;
  for (const entry of wanted) {
    onProgress(total, expected);
    const { size, crc } = await extractZipEntryFrom(read, file.size, entry, content.write, { onInflateProgress: (done) => onProgress(total + done, expected) });
    total += size;
    if (total > ZIP_LIMITS.maxTotalExtractedBytes) {
      throw new ZipError(`Selected files exceed the ${Math.round(ZIP_LIMITS.maxTotalExtractedBytes / MB)} MB total extraction limit.`);
    }
    archive.write(frame.add({ name: deduplicatePath(entry.safePath, seen), size, crc }));
    content.moveTo(archive);
  }
  archive.write(frame.end());
  return { blob: archive.finish("application/zip"), count: wanted.length };
}
