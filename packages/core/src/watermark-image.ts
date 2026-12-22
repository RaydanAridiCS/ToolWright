/**
 * Pure geometry, layout, tiling, validation and metadata-copy helpers for Watermark & Add Text to Image.
 * No React, no DOM, no network.
 */

import { detectImageKind } from "./image-meta";

const MB = 1024 * 1024;

export const WATERMARK_LIMITS = {
  maxFileBytes: 100 * MB,
  maxLogoBytes: 10 * MB,
  maxBatchFiles: 100,
  /** Above this many files the visitor is asked first. */
  warnBatchFiles: 50,
  maxPixels: 50_000_000,
  maxTextBoxes: 20,
  maxTextLength: 500,
  maxTiles: 400,
} as const;

export type WatermarkFontId = "display" | "body" | "mono" | "serif" | "system";

export interface WatermarkFontDef {
  id: WatermarkFontId;
  label: string;
  /** CSS variable defined on :root for self-hosted site fonts, or null for local serif/system stacks. */
  cssVar: string | null;
  fallback: string;
}

export const WATERMARK_FONTS: readonly WatermarkFontDef[] = [
  { id: "body", label: "Instrument Sans", cssVar: "--font-body", fallback: "Arial, sans-serif" },
  { id: "display", label: "Bricolage Grotesque", cssVar: "--font-display", fallback: "Arial, sans-serif" },
  { id: "mono", label: "Geist Mono", cssVar: "--font-mono", fallback: "ui-monospace, monospace" },
  { id: "serif", label: "Serif (Georgia)", cssVar: null, fallback: 'Georgia, "Times New Roman", serif' },
  { id: "system", label: "System Sans", cssVar: null, fallback: "system-ui, -apple-system, sans-serif" },
] as const;

export type WatermarkAnchor =
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-left"
  | "center"
  | "middle-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export const WATERMARK_ANCHORS: readonly { value: WatermarkAnchor; label: string }[] = [
  { value: "top-left", label: "Top left" },
  { value: "top-center", label: "Top center" },
  { value: "top-right", label: "Top right" },
  { value: "middle-left", label: "Middle left" },
  { value: "center", label: "Center" },
  { value: "middle-right", label: "Middle right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-center", label: "Bottom center" },
  { value: "bottom-right", label: "Bottom right" },
] as const;

export type TextAlignment = "left" | "center" | "right";
export type WatermarkMode = "watermark" | "text";
export type WatermarkSourceKind = "text" | "logo";
export type WatermarkPlacement = "single" | "tiled";
export type OutputFormatChoice = "original" | "image/jpeg" | "image/png" | "image/webp";

export interface TextBox {
  id: string;
  text: string;
  /** Center X in [0, 1], relative to image width. */
  x: number;
  /** Center Y in [0, 1], relative to image height. */
  y: number;
  font: WatermarkFontId;
  /** Font size as percentage of the image's shorter side (1..30). */
  sizePct: number;
  color: string;
  /** 0.05..1 */
  opacity: number;
  /** Degrees in [-180, 180]. */
  rotation: number;
  outline: boolean;
  outlineColor: string;
  /** Outline stroke thickness relative to font size (0.02..0.25). */
  outlineWidthRatio: number;
  align: TextAlignment;
}

export interface WatermarkSettings {
  source: WatermarkSourceKind;
  placement: WatermarkPlacement;
  text: string;
  font: WatermarkFontId;
  color: string;
  outline: boolean;
  outlineColor: string;
  anchor: WatermarkAnchor;
  /** Margin from anchored edges as a percentage of the image's shorter side (0..25). */
  marginPct: number;
  /** Mark scale as a percentage of the image's shorter side (2..60). */
  scalePct: number;
  /** Opacity in [0.05, 1]. */
  opacity: number;
  /** Degrees in [-180, 180]. */
  rotation: number;
  /** Center-to-center spacing gap as a percentage of the shorter side (10..100). */
  tileSpacingPct: number;
  /** Offset alternating rows by half a horizontal step. */
  tileStagger: boolean;
}

export interface ResolvedTextBoxLayout {
  cx: number;
  cy: number;
  fontSizePx: number;
  lineHeightPx: number;
  outlineWidthPx: number;
  lines: string[];
  rotationRad: number;
}

export interface ResolvedAnchorPosition {
  cx: number;
  cy: number;
  x: number;
  y: number;
  relX: number;
  relY: number;
}

export interface TilePoint {
  cx: number;
  cy: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function validateImageSizeBytes(bytes: number, label = "Image"): void {
  if (bytes <= 0) throw new Error(`${label} is empty.`);
  if (bytes > WATERMARK_LIMITS.maxFileBytes) {
    throw new Error(`${label} exceeds the ${Math.round(WATERMARK_LIMITS.maxFileBytes / MB)} MB browser limit.`);
  }
}

export function validateLogoSizeBytes(bytes: number): void {
  if (bytes <= 0) throw new Error("Logo file is empty.");
  if (bytes > WATERMARK_LIMITS.maxLogoBytes) {
    throw new Error(`Logo exceeds the ${Math.round(WATERMARK_LIMITS.maxLogoBytes / MB)} MB browser limit.`);
  }
}

export function validateImageDimensions(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error("Image dimensions must be positive numbers.");
  }
  if (width * height > WATERMARK_LIMITS.maxPixels) {
    throw new Error(
      `Image is ${(width * height / 1_000_000).toFixed(1)} megapixels, which exceeds the ${WATERMARK_LIMITS.maxPixels / 1_000_000} megapixel limit.`,
    );
  }
}

export function validateBatchCount(count: number): void {
  if (count < 1) throw new Error("Add at least one image.");
  if (count > WATERMARK_LIMITS.maxBatchFiles) {
    throw new Error(`Up to ${WATERMARK_LIMITS.maxBatchFiles} images can be watermarked in one batch.`);
  }
}

export function createDefaultTextBox(id: string, text = "Sample text"): TextBox {
  return {
    id,
    text,
    x: 0.5,
    y: 0.5,
    font: "display",
    sizePct: 7,
    color: "#ffffff",
    opacity: 0.95,
    rotation: 0,
    outline: true,
    outlineColor: "#1b1a15",
    outlineWidthRatio: 0.08,
    align: "center",
  };
}

export function createDefaultWatermarkSettings(): WatermarkSettings {
  return {
    source: "text",
    placement: "single",
    text: "© Studio Name",
    font: "body",
    color: "#ffffff",
    outline: true,
    outlineColor: "#1b1a15",
    anchor: "bottom-right",
    marginPct: 4,
    scalePct: 8,
    opacity: 0.65,
    rotation: 0,
    tileSpacingPct: 35,
    tileStagger: true,
  };
}

export function sanitizeTextBox(box: TextBox): TextBox {
  return {
    ...box,
    text: box.text.slice(0, WATERMARK_LIMITS.maxTextLength),
    x: clamp(box.x, 0, 1),
    y: clamp(box.y, 0, 1),
    sizePct: clamp(box.sizePct, 1, 30),
    opacity: clamp(box.opacity, 0.05, 1),
    rotation: clamp(box.rotation, -180, 180),
    outlineWidthRatio: clamp(box.outlineWidthRatio, 0.02, 0.25),
  };
}

export function nudgeTextBox(box: TextBox, dx: number, dy: number): TextBox {
  return {
    ...box,
    x: Math.round(clamp(box.x + dx, 0, 1) * 1000) / 1000,
    y: Math.round(clamp(box.y + dy, 0, 1) * 1000) / 1000,
  };
}

/**
 * Computes pixel coordinates and font metrics for a text box on an image of size (imgWidth, imgHeight).
 * All sizing is relative to the image's shorter side so the preview and full-resolution output match.
 */
export function resolveTextBoxLayout(box: TextBox, imgWidth: number, imgHeight: number): ResolvedTextBoxLayout {
  validateImageDimensions(imgWidth, imgHeight);
  const safe = sanitizeTextBox(box);
  const shortSide = Math.min(imgWidth, imgHeight);
  const fontSizePx = Math.max(8, (shortSide * safe.sizePct) / 100);
  const lineHeightPx = fontSizePx * 1.2;
  const outlineWidthPx = safe.outline ? Math.max(1, fontSizePx * safe.outlineWidthRatio) : 0;
  const lines = safe.text.replace(/\r\n?/g, "\n").split("\n");
  return {
    cx: safe.x * imgWidth,
    cy: safe.y * imgHeight,
    fontSizePx,
    lineHeightPx,
    outlineWidthPx,
    lines,
    rotationRad: (safe.rotation * Math.PI) / 180,
  };
}

/**
 * Scales a logo proportionally so its longer side equals `scalePct`% of the target image's shorter side.
 */
export function resolveLogoSize(
  logoWidth: number,
  logoHeight: number,
  imgWidth: number,
  imgHeight: number,
  scalePct: number,
): { width: number; height: number } {
  validateImageDimensions(imgWidth, imgHeight);
  if (logoWidth <= 0 || logoHeight <= 0) throw new Error("Logo dimensions must be positive.");
  const shortSide = Math.min(imgWidth, imgHeight);
  const targetMax = Math.max(12, (shortSide * clamp(scalePct, 2, 60)) / 100);
  const ratio = targetMax / Math.max(logoWidth, logoHeight);
  return {
    width: Math.max(1, logoWidth * ratio),
    height: Math.max(1, logoHeight * ratio),
  };
}

/**
 * Computes where a single mark of size (markWidth, markHeight) lands for a 9-point anchor
 * on an image of size (imgWidth, imgHeight). Margin is proportional to the image's shorter side.
 */
export function resolveAnchorPosition(
  anchor: WatermarkAnchor,
  imgWidth: number,
  imgHeight: number,
  markWidth: number,
  markHeight: number,
  marginPct: number,
): ResolvedAnchorPosition {
  validateImageDimensions(imgWidth, imgHeight);
  const shortSide = Math.min(imgWidth, imgHeight);
  const margin = (shortSide * clamp(marginPct, 0, 25)) / 100;
  const halfW = Math.max(0, markWidth) / 2;
  const halfH = Math.max(0, markHeight) / 2;

  let cx: number;
  if (anchor.endsWith("left")) cx = margin + halfW;
  else if (anchor.endsWith("right")) cx = imgWidth - margin - halfW;
  else cx = imgWidth / 2;

  let cy: number;
  if (anchor.startsWith("top")) cy = margin + halfH;
  else if (anchor.startsWith("bottom")) cy = imgHeight - margin - halfH;
  else cy = imgHeight / 2;

  return {
    cx,
    cy,
    x: cx - halfW,
    y: cy - halfH,
    relX: cx / imgWidth,
    relY: cy / imgHeight,
  };
}

/**
 * Computes tile centers for a repeating watermark grid covering the entire image,
 * accounting for rotation and optional staggered rows. Always bounded by `WATERMARK_LIMITS.maxTiles`.
 */
export function computeTilePositions(
  imgWidth: number,
  imgHeight: number,
  markWidth: number,
  markHeight: number,
  tileSpacingPct: number,
  rotationDeg: number,
  stagger: boolean,
): TilePoint[] {
  validateImageDimensions(imgWidth, imgHeight);
  const shortSide = Math.min(imgWidth, imgHeight);
  const gap = (shortSide * clamp(tileSpacingPct, 10, 100)) / 100;
  const stepX = Math.max(24, Math.max(1, markWidth) + gap);
  const stepY = Math.max(24, Math.max(1, markHeight) + gap);

  // Expand grid to cover the diagonal bounding box so rotated grids leave no blank corners.
  const diag = Math.hypot(imgWidth, imgHeight);
  const halfDiag = diag / 2;
  const cols = Math.ceil(diag / stepX) + 2;
  const rows = Math.ceil(diag / stepY) + 2;

  // If the grid would exceed maxTiles, widen steps proportionally to keep coverage uniform.
  const rawCount = cols * rows;
  const scaleFactor = rawCount > WATERMARK_LIMITS.maxTiles ? Math.sqrt(rawCount / WATERMARK_LIMITS.maxTiles) : 1;
  const finalStepX = stepX * scaleFactor;
  const finalStepY = stepY * scaleFactor;

  const rad = (clamp(rotationDeg, -180, 180) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const centerX = imgWidth / 2;
  const centerY = imgHeight / 2;

  const points: TilePoint[] = [];
  const rowMin = -Math.ceil(halfDiag / finalStepY) - 1;
  const rowMax = Math.ceil(halfDiag / finalStepY) + 1;
  const colMin = -Math.ceil(halfDiag / finalStepX) - 1;
  const colMax = Math.ceil(halfDiag / finalStepX) + 1;

  const padX = Math.max(markWidth, markHeight);
  const padY = padX;

  for (let r = rowMin; r <= rowMax; r++) {
    const rowShift = stagger && Math.abs(r) % 2 === 1 ? finalStepX / 2 : 0;
    const ly = r * finalStepY;
    for (let c = colMin; c <= colMax; c++) {
      const lx = c * finalStepX + rowShift;
      const cx = centerX + lx * cos - ly * sin;
      const cy = centerY + lx * sin + ly * cos;
      if (cx >= -padX && cx <= imgWidth + padX && cy >= -padY && cy <= imgHeight + padY) {
        points.push({ cx, cy });
        if (points.length >= WATERMARK_LIMITS.maxTiles) return points;
      }
    }
  }
  return points;
}

export function resolveOutputMime(inputMime: string, choice: OutputFormatChoice): "image/jpeg" | "image/png" | "image/webp" {
  if (choice !== "original") return choice;
  if (inputMime === "image/jpeg" || inputMime === "image/jpg") return "image/jpeg";
  if (inputMime === "image/webp") return "image/webp";
  return "image/png";
}

/* ----------------------------------------------------------------------------------------------- */
/* Optional photo metadata preservation (JPEG / PNG)                                                */
/* ----------------------------------------------------------------------------------------------- */

export interface MetadataCopyResult {
  data: Uint8Array;
  preserved: boolean;
  note: string;
}

function concatArrays(parts: readonly Uint8Array[]): Uint8Array {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function asciiAt(bytes: Uint8Array, start: number, end: number): string {
  let s = "";
  for (let i = start; i < end && i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return s;
}

/**
 * Normalizes EXIF Orientation tag (0x0112) to 1 inside a copied JPEG APP1 Exif segment
 * so pixels already rotated during canvas decoding are not rotated a second time.
 */
function normalizeExifOrientation(segment: Uint8Array): Uint8Array {
  // Segment layout: FF E1 lenHi lenLo "Exif\0\0" TIFF-header...
  if (segment.length < 18 || asciiAt(segment, 4, 10) !== "Exif\0\0") return segment;
  const copy = segment.slice();
  const tiffStart = 10;
  const littleEndian = copy[tiffStart] === 0x49 && copy[tiffStart + 1] === 0x49;
  const bigEndian = copy[tiffStart] === 0x4d && copy[tiffStart + 1] === 0x4d;
  if (!littleEndian && !bigEndian) return copy;

  const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  const magic = view.getUint16(tiffStart + 2, littleEndian);
  if (magic !== 42) return copy;
  const ifdOffset = view.getUint32(tiffStart + 4, littleEndian);
  const ifdPos = tiffStart + ifdOffset;
  if (ifdPos + 2 > copy.length) return copy;

  const entryCount = view.getUint16(ifdPos, littleEndian);
  for (let i = 0; i < entryCount; i++) {
    const entryPos = ifdPos + 2 + i * 12;
    if (entryPos + 12 > copy.length) break;
    const tag = view.getUint16(entryPos, littleEndian);
    const type = view.getUint16(entryPos + 2, littleEndian);
    if (tag === 0x0112 && type === 3) {
      view.setUint16(entryPos + 8, 1, littleEndian);
      break;
    }
  }
  return copy;
}

function extractJpegMetadataSegments(jpeg: Uint8Array): Uint8Array[] {
  const segments: Uint8Array[] = [];
  let i = 2;
  while (i + 4 <= jpeg.length && jpeg[i] === 0xff) {
    while (i + 1 < jpeg.length && jpeg[i + 1] === 0xff) i++;
    const marker = jpeg[i + 1]!;
    if (marker === 0xda || marker === 0xd9) break;
    if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) {
      i += 2;
      continue;
    }
    const len = ((jpeg[i + 2]! << 8) | jpeg[i + 3]!);
    if (len < 2 || i + 2 + len > jpeg.length) break;
    const seg = jpeg.slice(i, i + 2 + len);
    // Keep APP1 (EXIF/XMP), APP2 (ICC), APP13 (IPTC) and COM comments.
    if (marker === 0xe1 || marker === 0xe2 || marker === 0xed || marker === 0xfe) {
      segments.push(marker === 0xe1 ? normalizeExifOrientation(seg) : seg);
    }
    i += 2 + len;
  }
  return segments;
}

function injectJpegSegments(encodedJpeg: Uint8Array, segments: readonly Uint8Array[]): Uint8Array {
  if (segments.length === 0) return encodedJpeg;
  // Place metadata segments right after SOI (FF D8) and any initial JFIF APP0 segment.
  let insertAt = 2;
  if (encodedJpeg.length >= 6 && encodedJpeg[2] === 0xff && encodedJpeg[3] === 0xe0) {
    const app0Len = (encodedJpeg[4]! << 8) | encodedJpeg[5]!;
    if (2 + 2 + app0Len <= encodedJpeg.length) insertAt = 4 + app0Len;
  }
  return concatArrays([encodedJpeg.slice(0, insertAt), ...segments, encodedJpeg.slice(insertAt)]);
}

const PNG_COPY_CHUNKS = new Set(["eXIf", "iCCP", "tEXt", "zTXt", "iTXt"]);

function extractPngMetadataChunks(png: Uint8Array): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let i = 8;
  while (i + 12 <= png.length) {
    const length = view.getUint32(i);
    const type = asciiAt(png, i + 4, i + 8);
    const total = 12 + length;
    if (i + total > png.length) break;
    if (PNG_COPY_CHUNKS.has(type)) chunks.push(png.slice(i, i + total));
    i += total;
    if (type === "IEND") break;
  }
  return chunks;
}

function injectPngChunks(encodedPng: Uint8Array, metadataChunks: readonly Uint8Array[]): Uint8Array {
  if (metadataChunks.length === 0) return encodedPng;
  const view = new DataView(encodedPng.buffer, encodedPng.byteOffset, encodedPng.byteLength);
  if (encodedPng.length < 33) return encodedPng;
  const ihdrLen = view.getUint32(8);
  const afterIhdr = 8 + 12 + ihdrLen;
  if (afterIhdr > encodedPng.length) return encodedPng;
  return concatArrays([encodedPng.slice(0, afterIhdr), ...metadataChunks, encodedPng.slice(afterIhdr)]);
}

/**
 * Copies photo metadata (EXIF/XMP/IPTC/ICC/text chunks) from `originalBytes` into `encodedBytes`
 * when the original and output formats match (JPEG → JPEG or PNG → PNG).
 */
export function copyImageMetadata(
  originalBytes: Uint8Array,
  encodedBytes: Uint8Array,
  outputMime: string,
): MetadataCopyResult {
  const srcKind = detectImageKind(originalBytes);
  const dstKind = detectImageKind(encodedBytes);

  if (srcKind === "jpeg" && dstKind === "jpeg" && outputMime === "image/jpeg") {
    const segs = extractJpegMetadataSegments(originalBytes);
    if (segs.length === 0) {
      return { data: encodedBytes, preserved: false, note: "Source JPEG contained no metadata segments to copy." };
    }
    return {
      data: injectJpegSegments(encodedBytes, segs),
      preserved: true,
      note: `Copied ${segs.length} JPEG metadata segment${segs.length === 1 ? "" : "s"} (EXIF orientation reset to normal).`,
    };
  }

  if (srcKind === "png" && dstKind === "png" && outputMime === "image/png") {
    const chunks = extractPngMetadataChunks(originalBytes);
    if (chunks.length === 0) {
      return { data: encodedBytes, preserved: false, note: "Source PNG contained no metadata chunks to copy." };
    }
    return {
      data: injectPngChunks(encodedBytes, chunks),
      preserved: true,
      note: `Copied ${chunks.length} PNG metadata chunk${chunks.length === 1 ? "" : "s"}.`,
    };
  }

  return {
    data: encodedBytes,
    preserved: false,
    note: "Metadata can only be preserved when keeping JPEG as JPEG or PNG as PNG; output metadata was stripped.",
  };
}
