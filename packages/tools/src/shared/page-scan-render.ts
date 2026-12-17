/** Canvas work for Photo to Scanned PDF. The pixels are changed in a worker, see `page-scan.worker.ts`. */

import type { Size } from "@toolwright/core/image-crop";
import { MAX_SCAN_PIXELS, SUGGEST_SIDE, type Point, type Quad, type Raster } from "@toolwright/core/page-scan";
import { blobToBytes, checkCanvas, loadImage } from "./image";

/** A smaller copy for the screen. Only these stay in memory, not the photos themselves. */
export interface OpenedPhoto extends Size {
  view: HTMLCanvasElement;
}

const VIEW_PIXELS = 2_000_000;

function draw(source: CanvasImageSource, from: { x: number; y: number } & Size, width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Your browser does not support canvas, which this tool needs.");
  checkCanvas(canvas, ctx);
  ctx.fillStyle = "#ffffff"; // for pictures with transparent parts
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, from.x, from.y, from.width, from.height, 0, 0, canvas.width, canvas.height);
  return [canvas, ctx];
}

export async function openPhoto(file: Blob): Promise<OpenedPhoto> {
  const image = await loadImage(file);
  try {
    const { width, height } = image;
    const scale = Math.min(1, Math.sqrt(VIEW_PIXELS / (width * height)));
    return { width, height, view: draw(image.source, { x: 0, y: 0, width, height }, width * scale, height * scale)[0] };
  } finally {
    image.dispose();
  }
}

/** The small picture in which the corners are looked for. `scale` brings its corners back to the photo. */
export function suggestionPicture(photo: OpenedPhoto): { picture: Raster; scale: Point } {
  const { view } = photo;
  const factor = Math.min(1, SUGGEST_SIDE / Math.max(view.width, view.height));
  const [canvas, ctx] = draw(view, { x: 0, y: 0, width: view.width, height: view.height }, view.width * factor, view.height * factor);
  const { width, height } = canvas;
  return { picture: { width, height, data: ctx.getImageData(0, 0, width, height).data }, scale: { x: photo.width / width, y: photo.height / height } };
}

/** Only the part of the photo around the page, with at most `maxPixels`, and the corners inside that part. */
function around(source: CanvasImageSource, sourceSize: Size, photo: Size, quad: Quad, maxPixels: number): { picture: Raster; quad: Quad } {
  const k = { x: sourceSize.width / photo.width, y: sourceSize.height / photo.height };
  const corners = quad.map((p) => ({ x: p.x * k.x, y: p.y * k.y }));
  const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)];
  const [left, top] = [Math.max(0, Math.floor(Math.min(...xs)) - 1), Math.max(0, Math.floor(Math.min(...ys)) - 1)];
  const part = { x: left, y: top, width: Math.min(sourceSize.width, Math.ceil(Math.max(...xs)) + 1) - left, height: Math.min(sourceSize.height, Math.ceil(Math.max(...ys)) + 1) - top };
  const scale = Math.min(1, Math.sqrt(maxPixels / (part.width * part.height)));
  const [canvas, ctx] = draw(source, part, part.width * scale, part.height * scale);
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  canvas.width = canvas.height = 0; // gives the memory back now, not at the next clean-up
  return { picture: { width, height, data }, quad: corners.map((p) => ({ x: ((p.x - left) * width) / part.width, y: ((p.y - top) * height) / part.height })) as unknown as Quad };
}

export const previewPart = (photo: OpenedPhoto, quad: Quad) => around(photo.view, photo.view, photo, quad, VIEW_PIXELS);

export async function fullPart(file: Blob, quad: Quad): Promise<{ picture: Raster; quad: Quad }> {
  const image = await loadImage(file);
  try {
    return around(image.source, image, image, quad, MAX_SCAN_PIXELS);
  } finally {
    image.dispose();
  }
}

export function showPage(canvas: HTMLCanvasElement, page: Raster): void {
  canvas.width = page.width;
  canvas.height = page.height;
  canvas.getContext("2d")!.putImageData(new ImageData(page.data as Uint8ClampedArray<ArrayBuffer>, page.width, page.height), 0, 0);
}

export async function pageToJpeg(page: Raster): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  showPage(canvas, page);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("A page could not be saved. Close other tabs and try again.");
  return blobToBytes(blob);
}

/** The surroundings of one corner, `zoom` times as large as on the page, with the two sides that meet there. */
export function drawMagnified(canvas: HTMLCanvasElement, source: CanvasImageSource, sourceSize: Size, photo: Size, quad: Quad, corner: number, perCssPixel: number, side: number, colors: { line: string; outline: string; empty: string }): void {
  const dense = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(side * dense);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const at = quad[corner]!;
  const k = sourceSize.width / photo.width;
  const scale = canvas.width / (side * perCssPixel); // canvas pixels for one pixel of the photo
  const middle = canvas.width / 2;
  ctx.fillStyle = colors.empty;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.imageSmoothingEnabled = scale / k < 3;
  ctx.translate(middle - at.x * scale, middle - at.y * scale);
  ctx.scale(scale / k, scale / k);
  ctx.drawImage(source, 0, 0);
  ctx.restore();
  for (const [color, thickness] of [[colors.outline, 4], [colors.line, 2]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness * dense;
    ctx.beginPath();
    for (const other of [quad[(corner + 1) % 4]!, quad[(corner + 3) % 4]!]) {
      ctx.moveTo(middle, middle);
      ctx.lineTo(middle + (other.x - at.x) * scale, middle + (other.y - at.y) * scale);
    }
    ctx.stroke();
  }
}
