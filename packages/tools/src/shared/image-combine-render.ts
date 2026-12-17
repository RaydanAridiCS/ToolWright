/** Canvas work for Combine Images. Where every picture goes is decided in `@toolwright/core/combine-images`. */

import { printRows, type CombinePlan, type Placed, type RowPrint } from "@toolwright/core/combine-images";
import { loadImage, type OutputFormat } from "./image";

/** A small copy for the screen. Only these stay in memory: ten decoded phone photos would take half a gigabyte. */
export interface OpenedPicture {
  width: number;
  height: number;
  thumb: HTMLCanvasElement;
}

const THUMB_PIXELS = 1_000_000;

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support canvas, which this tool needs.");
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

export async function openPicture(file: Blob): Promise<OpenedPicture> {
  const image = await loadImage(file);
  try {
    const scale = Math.min(1, Math.sqrt(THUMB_PIXELS / (image.width * image.height)));
    const thumb = document.createElement("canvas");
    thumb.width = Math.max(1, Math.round(image.width * scale));
    thumb.height = Math.max(1, Math.round(image.height * scale));
    context(thumb).drawImage(image.source, 0, 0, thumb.width, thumb.height);
    return { width: image.width, height: image.height, thumb };
  } finally {
    image.dispose();
  }
}

/** `scale` is the size of the source relative to the picture: 1 for the picture itself, less for its small copy. */
function place(ctx: CanvasRenderingContext2D, item: Placed, source: CanvasImageSource, width: number, scale: { x: number; y: number }) {
  ctx.drawImage(source, 0, item.from * scale.y, width * scale.x, item.rows * scale.y, item.x, item.y, item.width, item.height);
}

/** Draws the result from the small copies, at most `max` pixels wide and about 4 million pixels in all. */
export function drawPreview(canvas: HTMLCanvasElement, plan: CombinePlan, pictures: readonly OpenedPicture[], background: string | null, max = 1000): void {
  const factor = Math.min(1, max / plan.width, 8000 / plan.height, Math.sqrt(4_000_000 / (plan.width * plan.height)));
  canvas.width = Math.max(1, Math.round(plan.width * factor));
  canvas.height = Math.max(1, Math.round(plan.height * factor));
  const ctx = context(canvas);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.scale(canvas.width / plan.width, canvas.height / plan.height);
  for (const item of plan.items) {
    const picture = pictures[item.index]!;
    place(ctx, item, picture.thumb, picture.width, { x: picture.thumb.width / picture.width, y: picture.thumb.height / picture.height });
  }
}

/** The place where two pictures meet once their common part is gone: `rows` of the first above `rows` of the second. */
export function drawSeam(canvas: HTMLCanvasElement, above: OpenedPicture, cutBottom: number, below: OpenedPicture, cutTop: number, rows: number): void {
  const scale = Math.min(1, 480 / above.width);
  canvas.width = Math.max(1, Math.round(above.width * scale));
  canvas.height = Math.max(2, Math.round(2 * rows * scale));
  const ctx = context(canvas);
  const half = canvas.height / 2;
  const piece = (picture: OpenedPicture, from: number, y: number) => {
    const k = picture.thumb.height / picture.height;
    ctx.drawImage(picture.thumb, 0, Math.max(0, from) * k, picture.thumb.width, rows * k, 0, y, canvas.width, half);
  };
  piece(above, above.height - cutBottom - rows, 0);
  piece(below, cutTop, half);
}

/** This device cannot draw a picture of this size. Nothing was saved. */
export class CanvasTooLargeError extends Error {
  constructor(width: number, height: number) {
    super(`This device could not draw a picture of ${width.toLocaleString("en-US")} × ${height.toLocaleString("en-US")} px.`);
    this.name = "CanvasTooLargeError";
  }
}

/** The finished picture. The files are opened one after the other, so only one is decoded at a time. */
export async function renderCombined(files: readonly Blob[], plan: CombinePlan, background: string | null, type: OutputFormat, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = plan.width;
  canvas.height = plan.height;
  try {
    const ctx = context(canvas);
    // A canvas that is too large stays empty, without an error. A pixel in the last corner shows it.
    const [x, y] = [plan.width - 1, plan.height - 1];
    ctx.fillRect(x, y, 1, 1);
    let drawn = false;
    try {
      drawn = ctx.getImageData(x, y, 1, 1).data[3] === 255;
    } catch {
      // Some browsers refuse to read instead.
    }
    if (!drawn) throw new CanvasTooLargeError(plan.width, plan.height);
    ctx.clearRect(x, y, 1, 1);
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, plan.width, plan.height);
    }
    for (const item of plan.items) {
      const image = await loadImage(files[item.index]!);
      try {
        place(ctx, item, image.source, image.width, { x: 1, y: 1 });
      } finally {
        image.dispose();
      }
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob) throw new CanvasTooLargeError(plan.width, plan.height);
    if (blob.type !== type) throw new Error("This browser cannot save WebP pictures. Choose PNG or JPEG.");
    return blob;
  } finally {
    canvas.width = canvas.height = 0; // free memory early
  }
}

/** What the rows of a picture look like, read in strips so that the pixels are never all in memory twice. */
export async function readRows(file: Blob): Promise<RowPrint> {
  const image = await loadImage(file);
  const strip = document.createElement("canvas");
  try {
    strip.width = image.width;
    strip.height = Math.min(512, image.height);
    const ctx = strip.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Your browser does not support canvas, which this tool needs.");
    ctx.fillStyle = "#ffffff";
    let print: RowPrint | null = null;
    for (let y = 0; y < image.height; y += strip.height) {
      const rows = Math.min(strip.height, image.height - y);
      ctx.fillRect(0, 0, strip.width, strip.height);
      ctx.drawImage(image.source, 0, -y);
      const part = printRows(ctx.getImageData(0, 0, strip.width, rows).data, strip.width, rows);
      print ??= { rows: image.height, blocks: part.blocks, values: new Uint8Array(image.height * part.blocks) };
      print.values.set(part.values, y * part.blocks);
    }
    return print!;
  } finally {
    strip.width = strip.height = 0;
    image.dispose();
  }
}
