/**
 * Pure TypeScript logic for HEIC to JPG/PNG conversion:
 * - Size, pixel and batch limits
 * - ISO BMFF / HEIF container validation (ftyp brand inspection)
 * - Pure ISO BMFF EXIF extraction (meta -> iinf + iloc) for optional metadata preservation
 * - EXIF Orientation reset (to 1) and JPEG APP1 / PNG eXIf embedding
 * - Safe output filename generation and deduplication
 *
 * No React, no DOM, no WebAssembly, no network.
 */

const MB = 1024 * 1024;
const MAX_EXIF_BYTES = 2 * MB;
const MAX_JPEG_APP1_TIFF_BYTES = 0xffff - 8; // 2-byte length + 6-byte "Exif\0\0"

export const HEIC_LIMITS = {
  maxFileBytes: 100 * MB,
  maxFiles: 100,
  /** Above this many files the visitor is asked first. */
  warnFiles: 50,
  maxDimension: 16_384,
  maxPixels: 50_000_000,
  defaultQuality: 0.9,
  minQuality: 0.1,
  maxQuality: 1,
} as const;

export type HeicOutputFormat = "jpeg" | "png";

export interface HeicConvertOptions {
  format: HeicOutputFormat;
  /** JPEG quality between 0.1 and 1. Ignored for PNG output. */
  quality: number;
  /** Strip EXIF/GPS metadata by default (false). Set true to copy EXIF into the output file. */
  keepMetadata: boolean;
}

export interface HeicContainerInfo {
  majorBrand: string;
  compatibleBrands: string[];
  /** True when the container declares an image sequence brand (e.g. burst or animation). */
  isSequence: boolean;
}

export interface ExifEmbedResult {
  data: Uint8Array;
  embedded: boolean;
  reason?: string;
}

export class HeicFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HeicFormatError";
  }
}

const HEIF_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "mif1",
  "msf1",
  "heim",
  "heis",
  "hevm",
  "hevs",
]);

const SEQUENCE_BRANDS = new Set(["msf1", "hevc", "hevx", "hevs"]);

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = "";
  for (let i = start; i < end && i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]!);
  }
  return out;
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset]! << 8) | bytes[offset + 1]!) >>> 0;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function readUintBE(bytes: Uint8Array, offset: number, size: number): number {
  let value = 0;
  for (let i = 0; i < size; i++) {
    value = value * 256 + bytes[offset + i]!;
  }
  return value;
}

/** Normalizes and clamps conversion options to safe bounds. */
export function normalizeHeicOptions(input: Partial<HeicConvertOptions> = {}): HeicConvertOptions {
  const format: HeicOutputFormat = input.format === "png" ? "png" : "jpeg";
  const rawQuality = typeof input.quality === "number" && Number.isFinite(input.quality)
    ? input.quality
    : HEIC_LIMITS.defaultQuality;
  const quality = Math.min(HEIC_LIMITS.maxQuality, Math.max(HEIC_LIMITS.minQuality, rawQuality));
  return {
    format,
    quality: Math.round(quality * 100) / 100,
    keepMetadata: input.keepMetadata === true,
  };
}

/**
 * Validates that a file is non-empty, within the browser size cap, and begins with an ISO BMFF
 * `ftyp` box declaring a recognized HEIC/HEIF brand.
 */
export function inspectHeicContainer(bytes: Uint8Array, label = "This file"): HeicContainerInfo {
  if (bytes.length === 0) {
    throw new HeicFormatError(`${label} is empty.`);
  }
  if (bytes.length > HEIC_LIMITS.maxFileBytes) {
    throw new HeicFormatError(
      `${label} is ${(bytes.length / MB).toFixed(1)} MB, which exceeds the ${Math.round(HEIC_LIMITS.maxFileBytes / MB)} MB browser limit.`,
    );
  }

  // Give helpful errors for common non-HEIC files dropped by mistake.
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    throw new HeicFormatError(`${label} is already a JPEG image, not a HEIC file.`);
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    throw new HeicFormatError(`${label} is a PNG image, not a HEIC file. Use Image Converter to change PNG to JPG.`);
  }
  if (bytes.length >= 12 && readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 12) === "WEBP") {
    throw new HeicFormatError(`${label} is a WebP image, not a HEIC file. Use Image Converter to convert WebP.`);
  }
  if (bytes.length >= 4 && readAscii(bytes, 0, 4) === "%PDF") {
    throw new HeicFormatError(`${label} is a PDF document, not a HEIC image.`);
  }

  if (bytes.length < 16) {
    throw new HeicFormatError(`${label} is too short to be a valid HEIC or HEIF image.`);
  }

  const boxSize = readUint32BE(bytes, 0);
  const boxType = readAscii(bytes, 4, 8);
  if (boxType !== "ftyp" || boxSize < 16 || boxSize > bytes.length) {
    throw new HeicFormatError(`${label} is not a valid HEIC or HEIF file (missing ISO BMFF ftyp header).`);
  }

  const majorBrand = readAscii(bytes, 8, 12);
  const compatibleBrands: string[] = [];
  for (let offset = 16; offset + 4 <= boxSize; offset += 4) {
    compatibleBrands.push(readAscii(bytes, offset, offset + 4));
  }

  const allBrands = [majorBrand, ...compatibleBrands];
  const hasHeifBrand = allBrands.some((b) => HEIF_BRANDS.has(b));
  if (!hasHeifBrand) {
    if (allBrands.includes("avif") || allBrands.includes("avis")) {
      throw new HeicFormatError(`${label} is an AVIF image, not a HEIC file. Use Image Converter to convert AVIF.`);
    }
    throw new HeicFormatError(
      `${label} is an ISO media file (${majorBrand.trim() || "unknown"}), not a HEIC or HEIF still image.`,
    );
  }

  const isSequence = allBrands.some((b) => SEQUENCE_BRANDS.has(b));
  return { majorBrand, compatibleBrands, isSequence };
}

interface IsoBox {
  type: string;
  start: number;
  headerSize: number;
  end: number;
}

function iterateBoxes(bytes: Uint8Array, start: number, end: number): IsoBox[] {
  const boxes: IsoBox[] = [];
  let offset = start;
  let guard = 0;
  while (offset + 8 <= end && guard++ < 10_000) {
    const rawSize = readUint32BE(bytes, offset);
    const type = readAscii(bytes, offset + 4, offset + 8);
    let headerSize = 8;
    let size = rawSize;
    if (rawSize === 1) {
      if (offset + 16 > end) break;
      const high = readUint32BE(bytes, offset + 8);
      const low = readUint32BE(bytes, offset + 12);
      if (high > 0x1f_ffff) break; // overflow guard
      size = high * 0x1_0000_0000 + low;
      headerSize = 16;
    } else if (rawSize === 0) {
      size = end - offset;
    }
    if (size < headerSize || offset + size > end) break;
    boxes.push({ type, start: offset, headerSize, end: offset + size });
    offset += size;
  }
  return boxes;
}

function findExifItemId(bytes: Uint8Array, iinfBox: IsoBox): number | null {
  const bodyStart = iinfBox.start + iinfBox.headerSize;
  if (bodyStart + 4 > iinfBox.end) return null;
  const version = bytes[bodyStart]!;
  let cursor = bodyStart + 4;
  if (version === 0) {
    if (cursor + 2 > iinfBox.end) return null;
    cursor += 2; // entry_count (uint16)
  } else {
    if (cursor + 4 > iinfBox.end) return null;
    cursor += 4; // entry_count (uint32)
  }

  const children = iterateBoxes(bytes, cursor, iinfBox.end);
  for (const child of children) {
    if (child.type !== "infe") continue;
    const p = child.start + child.headerSize;
    if (p + 4 > child.end) continue;
    const infeVer = bytes[p]!;
    if (infeVer === 2) {
      if (p + 12 > child.end) continue;
      const itemId = readUint16BE(bytes, p + 4);
      const itemType = readAscii(bytes, p + 8, p + 12);
      if (itemType === "Exif") return itemId;
    } else if (infeVer === 3) {
      if (p + 14 > child.end) continue;
      const itemId = readUint32BE(bytes, p + 4);
      const itemType = readAscii(bytes, p + 10, p + 14);
      if (itemType === "Exif") return itemId;
    }
  }
  return null;
}

function readItemFromIloc(
  bytes: Uint8Array,
  ilocBox: IsoBox,
  targetItemId: number,
  idatPayloadStart: number | null,
  idatPayloadEnd: number | null,
): Uint8Array | null {
  const bodyStart = ilocBox.start + ilocBox.headerSize;
  if (bodyStart + 6 > ilocBox.end) return null;

  const version = bytes[bodyStart]!;
  if (version > 2) return null;
  const sizeByte1 = bytes[bodyStart + 4]!;
  const sizeByte2 = bytes[bodyStart + 5]!;
  const offsetSize = (sizeByte1 >> 4) & 0x0f;
  const lengthSize = sizeByte1 & 0x0f;
  const baseOffsetSize = (sizeByte2 >> 4) & 0x0f;
  const indexSize = version === 1 || version === 2 ? sizeByte2 & 0x0f : 0;

  const validSizes = new Set([0, 4, 8]);
  if (!validSizes.has(offsetSize) || !validSizes.has(lengthSize) || !validSizes.has(baseOffsetSize)) {
    return null;
  }
  if (version >= 1 && !validSizes.has(indexSize)) return null;

  let cursor = bodyStart + 6;
  let itemCount: number;
  if (version < 2) {
    if (cursor + 2 > ilocBox.end) return null;
    itemCount = readUint16BE(bytes, cursor);
    cursor += 2;
  } else {
    if (cursor + 4 > ilocBox.end) return null;
    itemCount = readUint32BE(bytes, cursor);
    cursor += 4;
  }

  for (let i = 0; i < itemCount && cursor < ilocBox.end; i++) {
    let itemId: number;
    if (version < 2) {
      if (cursor + 2 > ilocBox.end) return null;
      itemId = readUint16BE(bytes, cursor);
      cursor += 2;
    } else {
      if (cursor + 4 > ilocBox.end) return null;
      itemId = readUint32BE(bytes, cursor);
      cursor += 4;
    }

    let constructionMethod = 0;
    if (version === 1 || version === 2) {
      if (cursor + 2 > ilocBox.end) return null;
      constructionMethod = bytes[cursor + 1]! & 0x0f;
      cursor += 2;
    }

    if (cursor + 2 > ilocBox.end) return null;
    const dataReferenceIndex = readUint16BE(bytes, cursor);
    cursor += 2;

    if (cursor + baseOffsetSize > ilocBox.end) return null;
    const baseOffset = baseOffsetSize > 0 ? readUintBE(bytes, cursor, baseOffsetSize) : 0;
    cursor += baseOffsetSize;

    if (cursor + 2 > ilocBox.end) return null;
    const extentCount = readUint16BE(bytes, cursor);
    cursor += 2;

    const extentSize = indexSize + offsetSize + lengthSize;
    if (cursor + extentCount * extentSize > ilocBox.end) return null;

    if (itemId !== targetItemId) {
      cursor += extentCount * extentSize;
      continue;
    }

    if (dataReferenceIndex !== 0) return null; // external references never allowed
    if (constructionMethod !== 0 && constructionMethod !== 1) return null;

    const chunks: Uint8Array[] = [];
    let totalLen = 0;
    for (let e = 0; e < extentCount; e++) {
      cursor += indexSize;
      const extOffset = offsetSize > 0 ? readUintBE(bytes, cursor, offsetSize) : 0;
      cursor += offsetSize;
      const extLen = lengthSize > 0 ? readUintBE(bytes, cursor, lengthSize) : 0;
      cursor += lengthSize;

      if (extLen === 0) continue;
      if (totalLen + extLen > MAX_EXIF_BYTES) return null;

      let startPos: number;
      let limitEnd: number;
      if (constructionMethod === 0) {
        startPos = baseOffset + extOffset;
        limitEnd = bytes.length;
      } else {
        if (idatPayloadStart === null || idatPayloadEnd === null) return null;
        startPos = idatPayloadStart + baseOffset + extOffset;
        limitEnd = idatPayloadEnd;
      }

      if (!Number.isSafeInteger(startPos) || startPos < 0 || startPos + extLen > limitEnd) {
        return null;
      }
      chunks.push(bytes.subarray(startPos, startPos + extLen));
      totalLen += extLen;
    }

    if (totalLen === 0) return null;
    const merged = new Uint8Array(totalLen);
    let pos = 0;
    for (const chunk of chunks) {
      merged.set(chunk, pos);
      pos += chunk.length;
    }
    return merged;
  }

  return null;
}

/**
 * Extracts raw TIFF EXIF bytes (`II*\0` or `MM\0*`) from a HEIC/HEIF container's `meta` box,
 * if an `Exif` item is present. Returns `null` when absent or malformed.
 */
export function extractHeicExifTiff(bytes: Uint8Array): Uint8Array | null {
  const topBoxes = iterateBoxes(bytes, 0, bytes.length);
  const metaBox = topBoxes.find((b) => b.type === "meta");
  if (!metaBox) return null;

  // ISO BMFF `meta` is a FullBox (4-byte version + flags before child boxes).
  const metaChildrenStart = metaBox.start + metaBox.headerSize + 4;
  if (metaChildrenStart > metaBox.end) return null;

  const metaChildren = iterateBoxes(bytes, metaChildrenStart, metaBox.end);
  const iinfBox = metaChildren.find((b) => b.type === "iinf");
  const ilocBox = metaChildren.find((b) => b.type === "iloc");
  const idatBox = metaChildren.find((b) => b.type === "idat");
  if (!iinfBox || !ilocBox) return null;

  const exifItemId = findExifItemId(bytes, iinfBox);
  if (exifItemId === null) return null;

  const rawItem = readItemFromIloc(
    bytes,
    ilocBox,
    exifItemId,
    idatBox ? idatBox.start + idatBox.headerSize : null,
    idatBox ? idatBox.end : null,
  );
  if (!rawItem || rawItem.length < 12) return null;

  // ISO/IEC 23008-12 Annex A.2.1: 4-byte unsigned offset from byte 4 to the TIFF header.
  const tiffOffset = 4 + readUint32BE(rawItem, 0);
  if (tiffOffset + 8 > rawItem.length) return null;

  const tiff = rawItem.slice(tiffOffset);
  const isLE = tiff[0] === 0x49 && tiff[1] === 0x49 && tiff[2] === 0x2a && tiff[3] === 0x00;
  const isBE = tiff[0] === 0x4d && tiff[1] === 0x4d && tiff[2] === 0x00 && tiff[3] === 0x2a;
  if (!isLE && !isBE) return null;
  return tiff;
}

/**
 * Returns a copy of raw TIFF EXIF bytes with the IFD0 Orientation tag (`0x0112`) reset to `1`
 * (normal), because decoded HEIC pixels are already rotated upright.
 */
export function resetExifOrientationInTiff(tiff: Uint8Array): Uint8Array {
  const copy = new Uint8Array(tiff);
  if (copy.length < 10) return copy;
  const littleEndian = copy[0] === 0x49 && copy[1] === 0x49;
  const bigEndian = copy[0] === 0x4d && copy[1] === 0x4d;
  if (!littleEndian && !bigEndian) return copy;

  const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  const magic = view.getUint16(2, littleEndian);
  if (magic !== 42) return copy;

  const ifd0Offset = view.getUint32(4, littleEndian);
  if (ifd0Offset < 8 || ifd0Offset + 2 > copy.length) return copy;
  const entryCount = view.getUint16(ifd0Offset, littleEndian);

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifd0Offset + 2 + i * 12;
    if (entryOffset + 12 > copy.length) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    const type = view.getUint16(entryOffset + 2, littleEndian);
    const count = view.getUint32(entryOffset + 4, littleEndian);
    if (tag === 0x0112 && type === 3 && count === 1) {
      view.setUint16(entryOffset + 8, 1, littleEndian);
      break;
    }
  }
  return copy;
}

/** Embeds TIFF EXIF bytes as a JPEG APP1 segment immediately after SOI (`FF D8`). */
export function embedExifIntoJpeg(jpeg: Uint8Array, tiffBytes: Uint8Array): ExifEmbedResult {
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
    return { data: jpeg, embedded: false, reason: "Output is not a valid JPEG." };
  }
  if (tiffBytes.length > MAX_JPEG_APP1_TIFF_BYTES) {
    return {
      data: jpeg,
      embedded: false,
      reason: "EXIF block exceeds the 64 KB JPEG APP1 segment limit and was omitted.",
    };
  }
  const normalizedTiff = resetExifOrientationInTiff(tiffBytes);
  const exifPrefix = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]); // "Exif\0\0"
  const segmentLength = 2 + exifPrefix.length + normalizedTiff.length;
  const app1 = new Uint8Array(2 + segmentLength);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1[2] = (segmentLength >> 8) & 0xff;
  app1[3] = segmentLength & 0xff;
  app1.set(exifPrefix, 4);
  app1.set(normalizedTiff, 10);

  const out = new Uint8Array(jpeg.length + app1.length);
  out.set(jpeg.subarray(0, 2), 0);
  out.set(app1, 2);
  out.set(jpeg.subarray(2), 2 + app1.length);
  return { data: out, embedded: true };
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Embeds TIFF EXIF bytes as a PNG `eXIf` chunk right before the first `IDAT` chunk. */
export function embedExifIntoPng(png: Uint8Array, tiffBytes: Uint8Array): ExifEmbedResult {
  if (
    png.length < 33 ||
    png[0] !== 0x89 ||
    png[1] !== 0x50 ||
    png[2] !== 0x4e ||
    png[3] !== 0x47 ||
    png[4] !== 0x0d ||
    png[5] !== 0x0a ||
    png[6] !== 0x1a ||
    png[7] !== 0x0a
  ) {
    return { data: png, embedded: false, reason: "Output is not a valid PNG." };
  }

  const normalizedTiff = resetExifOrientationInTiff(tiffBytes);
  const typeBytes = new Uint8Array([0x65, 0x58, 0x49, 0x66]); // "eXIf"
  const crcInput = new Uint8Array(4 + normalizedTiff.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(normalizedTiff, 4);
  const checksum = crc32(crcInput);

  const chunk = new Uint8Array(12 + normalizedTiff.length);
  const chunkView = new DataView(chunk.buffer);
  chunkView.setUint32(0, normalizedTiff.length, false);
  chunk.set(crcInput, 4);
  chunkView.setUint32(8 + normalizedTiff.length, checksum, false);

  // Locate the first IDAT chunk (or IEND fallback).
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let insertAt = -1;
  let offset = 8;
  while (offset + 12 <= png.length) {
    const len = view.getUint32(offset, false);
    const type = readAscii(png, offset + 4, offset + 8);
    if (offset + 12 + len > png.length) break;
    if (type === "IDAT" || type === "IEND") {
      insertAt = offset;
      break;
    }
    offset += 12 + len;
  }

  if (insertAt < 8) {
    return { data: png, embedded: false, reason: "Could not locate PNG image data chunk." };
  }

  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(png.subarray(insertAt), insertAt + chunk.length);
  return { data: out, embedded: true };
}

/** Builds a clean output filename (`photo.heic` -> `photo.jpg` / `photo.png`) and deduplicates batch collisions. */
export function buildHeicOutputName(
  inputName: string,
  format: HeicOutputFormat,
  usedNames?: Set<string>,
): string {
  const leaf = inputName.split(/[/\\]/).pop()?.trim() || "image";
  const cleaned = Array.from(leaf, (ch) =>
    ch.charCodeAt(0) < 32 || '<>:"|?*'.includes(ch) ? "_" : ch,
  ).join("");
  const stem = cleaned.replace(/\.(?:heic|heif|hif)$/i, "") || "image";
  const ext = format === "png" ? "png" : "jpg";
  let candidate = `${stem}.${ext}`;

  if (usedNames) {
    let counter = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${stem}-${counter}.${ext}`;
      counter++;
    }
    usedNames.add(candidate.toLowerCase());
  }
  return candidate;
}
