/** Canvas work for the Passport Photo Maker. Sizes and places are decided in `@toolwright/core/passport-photo`. */

import { cropMatrix, turnMatrix, type Rect, type Size, type Turn } from "@toolwright/core/image-crop";
import { setResolution } from "@toolwright/core/image-resolution";
import { searchImageUnderTarget } from "@toolwright/core/image-target-size";
import { mmToPixels, type SheetLayout } from "@toolwright/core/passport-photo";
import { blobToBytes, checkCanvas, type LoadedImage } from "./image";

export type PhotoFormat = "image/jpeg" | "image/png";
const QUALITY = 0.95;

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support canvas, which this tool needs.");
  checkCanvas(canvas, ctx);
  ctx.fillStyle = "#ffffff"; // for photos with transparent parts
  ctx.fillRect(0, 0, width, height);
  return [canvas, ctx];
}

/** The part inside the frame at print size. Only cropped, turned and scaled: nothing else touches the pixels. */
function drawPhoto(image: LoadedImage, turn: Turn, frame: Rect, photo: Size, dpi: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(mmToPixels(photo.width, dpi), mmToPixels(photo.height, dpi));
  const m = cropMatrix(turnMatrix({ width: image.width, height: image.height }, turn), frame);
  ctx.imageSmoothingQuality = "high";
  ctx.scale(canvas.width / frame.width, canvas.height / frame.height);
  ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
  ctx.drawImage(image.source, 0, 0);
  return canvas;
}

async function encode(canvas: HTMLCanvasElement, type: PhotoFormat, quality: number, dpi: number): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob) throw new Error("The photo could not be saved. Try 300 dpi.");
  return setResolution(await blobToBytes(blob), dpi);
}

export interface SavedPhoto extends Size {
  data: Uint8Array;
}

/** One photo. With `maxBytes` (JPEG only) the quality goes down until the file fits; the number of pixels stays. */
export async function savePhoto(image: LoadedImage, turn: Turn, frame: Rect, photo: Size, dpi: number, type: PhotoFormat, maxBytes: number | null): Promise<SavedPhoto> {
  const canvas = drawPhoto(image, turn, frame, photo, dpi);
  const size = { width: canvas.width, height: canvas.height };
  try {
    if (type !== "image/jpeg" || maxBytes === null) return { data: await encode(canvas, type, QUALITY, dpi), ...size };
    const found = await searchImageUnderTarget(
      maxBytes,
      size,
      async (_width, _height, quality) => {
        const data = await encode(canvas, type, quality, dpi);
        return { size: data.length };
      },
      { maxRounds: 0 },
    );
    if (!found.hit || !found.best) throw new Error(`At ${size.width} × ${size.height} px the smallest file is ${Math.ceil((found.best?.size ?? 0) / 1000)} kB. Allow a larger file, or save at 300 dpi.`);
    return { data: await encode(canvas, type, found.best.quality, dpi), ...size };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

/** The whole sheet as one JPEG, with the resolution in the file so that it prints at its real size. */
export async function saveSheetJpeg(image: LoadedImage, turn: Turn, frame: Rect, photo: Size, layout: SheetLayout, dpi: number): Promise<SavedPhoto> {
  const one = drawPhoto(image, turn, frame, photo, dpi);
  const [sheet, ctx] = makeCanvas(mmToPixels(layout.width, dpi), mmToPixels(layout.height, dpi));
  const px = (mm: number) => Math.round((mm / 25.4) * dpi);
  try {
    for (const { x, y } of layout.photos) ctx.drawImage(one, px(x), px(y));
    const thick = Math.max(1, Math.round(dpi / 200));
    ctx.fillStyle = "#000000";
    for (const { x1, y1, x2, y2 } of layout.marks) {
      const upright = x1 === x2;
      ctx.fillRect(px(x1) - (upright ? Math.floor(thick / 2) : 0), px(y1) - (upright ? 0 : Math.floor(thick / 2)), upright ? thick : px(x2) - px(x1), upright ? px(y2) - px(y1) : thick);
    }
    return { data: await encode(sheet, "image/jpeg", QUALITY, dpi), width: sheet.width, height: sheet.height };
  } finally {
    one.width = one.height = sheet.width = sheet.height = 0;
  }
}
