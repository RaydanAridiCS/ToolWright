/** Canvas drawing for Hide Parts of an Image. Where a cover goes is decided in `@toolwright/core/hide-part-of-image`. */

import { coverPixels, HIDE_LIMITS, pixelate, type Cover } from "@toolwright/core/hide-part-of-image";
import type { LoadedImage } from "./image";

/**
 * Draws the picture with its covers into `canvas`, at most `maxSide` pixels on the longer side. Covered pixels are
 * replaced, not drawn over: a solid cover is filled on whole pixels, so nothing shines through at its edges.
 */
export function drawCovered(canvas: HTMLCanvasElement, image: LoadedImage, covers: readonly Cover[], colour: string, { maxSide = Infinity, background = null }: { maxSide?: number; background?: string | null } = {}): void {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const size = { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) };
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support canvas, which this tool needs.");
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, size.width, size.height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image.source, 0, 0, size.width, size.height);

  // Solid covers go last, so one that lies over a pixelated area is solid all the way through.
  for (const cover of covers.filter((c) => c.style === "pixelate")) {
    const r = coverPixels(cover, size);
    const part = ctx.getImageData(r.x, r.y, r.width, r.height);
    pixelate(part.data, r.width, r.height, HIDE_LIMITS.minSquare * scale);
    ctx.putImageData(part, r.x, r.y);
  }
  ctx.fillStyle = colour;
  for (const cover of covers.filter((c) => c.style === "solid")) {
    const r = coverPixels(cover, size);
    ctx.fillRect(r.x, r.y, r.width, r.height);
  }
}

/** The finished picture at full size. It is drawn new, so the camera, place and time data of the original are not in it. */
export async function renderCovered(image: LoadedImage, covers: readonly Cover[], colour: string, type: "image/png" | "image/jpeg"): Promise<Blob> {
  const canvas = document.createElement("canvas");
  drawCovered(canvas, image, covers, colour, { background: type === "image/jpeg" ? "#ffffff" : null });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  canvas.width = canvas.height = 0; // free memory early
  if (!blob) throw new Error("The picture could not be saved. It may be too large for this browser.");
  return blob;
}
