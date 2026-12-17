/**
 * Logic for Hide Parts of an Image: where the covers go and what replaces the pixels under them.
 *
 * A cover is stored as shares of the picture (0 to 1), so the same covers fit several pictures. It becomes whole pixels
 * only when it is drawn, and always rounds outward: a cover may be a pixel larger than asked for, never smaller.
 * Keep this file free of React, the DOM and the network.
 */
import { clampRect, type Rect, type Size } from "./image-crop";
import type { OcrLine } from "./ocr-layout";

export const HIDE_LIMITS = {
  maxFiles: 30,
  maxCovers: 200,
  /** A pixelated cover has at most this many squares along its longer side, so little of what was there is left. */
  squares: 8,
  /** A square is at least this many pixels wide and high, so a small cover does not keep its own pixels. */
  minSquare: 8,
  /** A drag shorter than this many picture pixels is a click and adds nothing. */
  minDraw: 4,
} as const;

export type CoverStyle = "solid" | "pixelate";

/** All four numbers are shares of the picture's width or height. */
export interface Cover extends Rect {
  style: CoverStyle;
}

/** Whole pixels that hold all of the cover, inside a picture of this size. */
export function coverPixels(cover: Rect, size: Size): Rect {
  // Typed pixel positions come back from their share with a tiny error, which must not add a pixel.
  const noise = 1e-6;
  const left = Math.max(0, Math.floor(cover.x * size.width + noise));
  const top = Math.max(0, Math.floor(cover.y * size.height + noise));
  const right = Math.min(size.width, Math.ceil((cover.x + cover.width) * size.width - noise));
  const bottom = Math.min(size.height, Math.ceil((cover.y + cover.height) * size.height - noise));
  return clampRect({ x: left, y: top, width: right - left, height: bottom - top }, size);
}

/** The share of the picture that a box in pixels takes. The box is first kept inside the picture. */
export function coverShare(box: Rect, size: Size): Rect {
  const r = clampRect(box, size);
  return { x: r.x / size.width, y: r.y / size.height, width: r.width / size.width, height: r.height / size.height };
}

/** The box between two points of a drag, in pixels, or null when it was only a click. */
export function drawnBox(from: { x: number; y: number }, to: { x: number; y: number }, size: Size): Rect | null {
  const inside = (n: number, max: number) => Math.min(max, Math.max(0, n));
  const x0 = inside(Math.min(from.x, to.x), size.width);
  const y0 = inside(Math.min(from.y, to.y), size.height);
  const width = inside(Math.max(from.x, to.x), size.width) - x0;
  const height = inside(Math.max(from.y, to.y), size.height) - y0;
  if (!(width >= HIDE_LIMITS.minDraw && height >= HIDE_LIMITS.minDraw)) return null;
  return clampRect({ x: x0, y: y0, width, height }, size);
}

/**
 * Replaces RGBA pixels with large squares of their average colour, in place. `data` is only the covered part of the
 * picture. Every pixel of a square gets the same four values, so differences inside a square are gone. A smaller copy
 * for the screen passes a smaller `minSquare`, so that it shows the same squares as the saved picture.
 */
export function pixelate(data: Uint8ClampedArray, width: number, height: number, minSquare: number = HIDE_LIMITS.minSquare): void {
  const side = Math.max(1, Math.round(minSquare), Math.ceil(Math.max(width, height) / HIDE_LIMITS.squares));
  for (let top = 0; top < height; top += side) {
    for (let left = 0; left < width; left += side) {
      const bottom = Math.min(height, top + side);
      const right = Math.min(width, left + side);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let y = top; y < bottom; y++) {
        for (let i = (y * width + left) * 4, end = (y * width + right) * 4; i < end; i += 4) {
          const alpha = data[i + 3]!;
          r += data[i]! * alpha;
          g += data[i + 1]! * alpha;
          b += data[i + 2]! * alpha;
          a += alpha;
        }
      }
      const count = (bottom - top) * (right - left);
      const colour = a === 0 ? [0, 0, 0, 0] : [r / a, g / a, b / a, a / count];
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) data.set(colour, (y * width + x) * 4);
      }
    }
  }
}

export interface TextLine {
  text: string;
  /** Where the line is, as shares of the picture, with a margin for tall letters and accents. */
  box: Rect;
}

/** Lines found by text recognition, from top to bottom. `size` is the size of the picture that was read. */
export function linesToCover(lines: readonly OcrLine[], size: Size): TextLine[] {
  return lines
    .map((line) => {
      const words = line.words.filter((word) => word.text.trim() !== "");
      const x0 = Math.min(...words.map((w) => w.bbox.x0));
      const y0 = Math.min(...words.map((w) => w.bbox.y0));
      const x1 = Math.max(...words.map((w) => w.bbox.x1));
      const y1 = Math.max(...words.map((w) => w.bbox.y1));
      return { text: words.map((w) => w.text.trim()).join(" "), x0, y0, x1, y1 };
    })
    .filter((line) => line.text !== "" && line.x1 > line.x0 && line.y1 > line.y0)
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
    .map(({ text, x0, y0, x1, y1 }) => {
      const margin = Math.max(2, (y1 - y0) * 0.2);
      return { text, box: coverShare(coverPixelsOf(x0 - margin, y0 - margin, x1 + margin, y1 + margin, size), size) };
    });
}

/** Cut off at the edges of the picture. `clampRect` would move the box back inside instead. */
function coverPixelsOf(x0: number, y0: number, x1: number, y1: number, size: Size): Rect {
  const left = Math.max(0, Math.floor(x0));
  const top = Math.max(0, Math.floor(y0));
  return { x: left, y: top, width: Math.min(size.width, Math.ceil(x1)) - left, height: Math.min(size.height, Math.ceil(y1)) - top };
}

/** The names of the pictures whose size differs from the one the covers were drawn on. */
export function otherSizes<T extends Size>(pictures: readonly T[], drawnOn: Size): T[] {
  return pictures.filter((p) => p.width !== drawnOn.width || p.height !== drawnOn.height);
}
