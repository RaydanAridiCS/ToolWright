/** Canvas rendering for Watermark & Add Text to Image. Geometry lives in @toolwright/core/watermark-image. */

import {
  WATERMARK_FONTS,
  computeTilePositions,
  copyImageMetadata,
  resolveAnchorPosition,
  resolveLogoSize,
  resolveOutputMime,
  resolveTextBoxLayout,
  type OutputFormatChoice,
  type TextBox,
  type WatermarkFontId,
  type WatermarkMode,
  type WatermarkSettings,
} from "@toolwright/core/watermark-image";
import { blobToBytes, type LoadedImage } from "./image";

/** Resolves a self-hosted site font CSS variable or local stack for canvas ctx.font. */
export function resolveCanvasFontFamily(fontId: WatermarkFontId): string {
  const def = WATERMARK_FONTS.find((f) => f.id === fontId) ?? WATERMARK_FONTS[0]!;
  if (def.cssVar && typeof window !== "undefined") {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(def.cssVar).trim();
    if (raw) return `${raw}, ${def.fallback}`;
  }
  return def.fallback;
}

export interface DrawOverlayOptions {
  mode: WatermarkMode;
  textBoxes: readonly TextBox[];
  watermark: WatermarkSettings;
  logo: LoadedImage | null;
}

function drawTextLines(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  lineHeightPx: number,
  align: CanvasTextAlign,
  fillColor: string,
  outlineColor: string,
  outlineWidthPx: number,
): void {
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  const startY = -((lines.length - 1) * lineHeightPx) / 2;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line) continue;
    const y = startY + i * lineHeightPx;
    if (outlineWidthPx > 0) {
      ctx.lineJoin = "round";
      ctx.lineWidth = outlineWidthPx;
      ctx.strokeStyle = outlineColor;
      ctx.strokeText(line, 0, y);
    }
    ctx.fillStyle = fillColor;
    ctx.fillText(line, 0, y);
  }
}

/**
 * Draws the source image and the active text boxes or watermark onto `canvas`
 * at `(targetWidth, targetHeight)`. Because every measurement is relative to the
 * canvas dimensions, preview and full-resolution export match proportionally.
 */
export function drawWatermarkedCanvas(
  canvas: HTMLCanvasElement,
  image: LoadedImage,
  targetWidth: number,
  targetHeight: number,
  options: DrawOverlayOptions,
  background?: string | null,
): void {
  const w = Math.max(1, Math.round(targetWidth));
  const h = Math.max(1, Math.round(targetHeight));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support canvas, which this tool needs.");

  ctx.clearRect(0, 0, w, h);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image.source, 0, 0, w, h);

  if (options.mode === "text") {
    for (const box of options.textBoxes) {
      if (!box.text.trim()) continue;
      const layout = resolveTextBoxLayout(box, w, h);
      const family = resolveCanvasFontFamily(box.font);
      ctx.save();
      ctx.globalAlpha = box.opacity;
      ctx.translate(layout.cx, layout.cy);
      ctx.rotate(layout.rotationRad);
      ctx.font = `600 ${layout.fontSizePx}px ${family}`;
      drawTextLines(ctx, layout.lines, layout.lineHeightPx, box.align, box.color, box.outlineColor, layout.outlineWidthPx);
      ctx.restore();
    }
    return;
  }

  const wm = options.watermark;
  const shortSide = Math.min(w, h);
  const rad = (wm.rotation * Math.PI) / 180;

  if (wm.source === "logo") {
    if (!options.logo) return;
    const size = resolveLogoSize(options.logo.width, options.logo.height, w, h, wm.scalePct);
    const points =
      wm.placement === "tiled"
        ? computeTilePositions(w, h, size.width, size.height, wm.tileSpacingPct, wm.rotation, wm.tileStagger)
        : [resolveAnchorPosition(wm.anchor, w, h, size.width, size.height, wm.marginPct)];

    for (const pt of points) {
      ctx.save();
      ctx.globalAlpha = wm.opacity;
      ctx.translate(pt.cx, pt.cy);
      ctx.rotate(rad);
      ctx.drawImage(options.logo.source, -size.width / 2, -size.height / 2, size.width, size.height);
      ctx.restore();
    }
    return;
  }

  const wmText = wm.text.trim();
  if (!wmText) return;
  const lines = wmText.replace(/\r\n?/g, "\n").split("\n");
  const fontSizePx = Math.max(8, (shortSide * wm.scalePct) / 100);
  const lineHeightPx = fontSizePx * 1.2;
  const outlineWidthPx = wm.outline ? Math.max(1, fontSizePx * 0.08) : 0;
  const family = resolveCanvasFontFamily(wm.font);

  ctx.save();
  ctx.font = `600 ${fontSizePx}px ${family}`;
  let markWidth = fontSizePx;
  for (const line of lines) {
    const measured = ctx.measureText(line).width;
    if (measured > markWidth) markWidth = measured;
  }
  ctx.restore();
  const markHeight = Math.max(fontSizePx, lines.length * lineHeightPx);

  const points =
    wm.placement === "tiled"
      ? computeTilePositions(w, h, markWidth, markHeight, wm.tileSpacingPct, wm.rotation, wm.tileStagger)
      : [resolveAnchorPosition(wm.anchor, w, h, markWidth, markHeight, wm.marginPct)];

  for (const pt of points) {
    ctx.save();
    ctx.globalAlpha = wm.opacity;
    ctx.translate(pt.cx, pt.cy);
    ctx.rotate(rad);
    ctx.font = `600 ${fontSizePx}px ${family}`;
    drawTextLines(ctx, lines, lineHeightPx, "center", wm.color, wm.outlineColor, outlineWidthPx);
    ctx.restore();
  }
}

export interface RenderedWatermarkedFile {
  blob: Blob;
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
  metadataNote: string;
}

/**
 * Renders one image at its full natural resolution with overlays, encodes it in the chosen format,
 * and optionally copies JPEG/PNG metadata segments from the original file bytes.
 */
export async function renderWatermarkedFullRes(
  image: LoadedImage,
  originalBytes: Uint8Array,
  originalMime: string,
  overlay: DrawOverlayOptions,
  formatChoice: OutputFormatChoice,
  quality: number,
  keepMetadata: boolean,
): Promise<RenderedWatermarkedFile> {
  const mime = resolveOutputMime(originalMime, formatChoice);
  const canvas = document.createElement("canvas");
  const background = mime === "image/jpeg" ? "#ffffff" : null;
  drawWatermarkedCanvas(canvas, image, image.width, image.height, overlay, background);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("The image could not be encoded. It may be too large for this browser.");

  const encodedBytes = await blobToBytes(blob);
  if (keepMetadata) {
    const meta = copyImageMetadata(originalBytes, encodedBytes, mime);
    const finalBlob = meta.preserved ? new Blob([meta.data as BlobPart], { type: mime }) : blob;
    return {
      blob: finalBlob,
      bytes: meta.data,
      mime,
      width: image.width,
      height: image.height,
      metadataNote: meta.note,
    };
  }

  return {
    blob,
    bytes: encodedBytes,
    mime,
    width: image.width,
    height: image.height,
    metadataNote: "Photo metadata (EXIF, GPS and camera tags) was stripped.",
  };
}
