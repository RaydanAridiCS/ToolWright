/**
 * Logic for Combine Images: where each picture goes, what size the result has, how it fits what a browser can draw, and
 * which part two screenshots of one page have in common.
 * Keep this file free of React, the DOM and the network.
 */
import type { Size } from "./image-crop";

export const COMBINE_LIMITS = {
  maxFiles: 50,
  maxGap: 500,
  maxColumns: 20,
  /** Some browsers draw nothing on a canvas with a longer side. */
  maxSide: 16_384,
  /** WebP files cannot be larger than this on either side. */
  maxSideWebp: 16_383,
  maxPixels: 100_000_000,
} as const;

export type Layout = "row" | "column" | "grid";
export type Align = "start" | "center" | "end";

export interface CombineOptions {
  layout: Layout;
  /** Pictures per row, for the grid. */
  columns: number;
  /** Same height in a row, same width in a column or grid. */
  match: boolean;
  /** Match the largest picture instead of the smallest, which makes the others larger than they are. */
  enlarge: boolean;
  gap: number;
  align: Align;
}

/** A picture, and how many of its own pixels are left out at the top and the bottom. */
export interface Part extends Size {
  cutTop?: number;
  cutBottom?: number;
}

export interface Placed {
  /** Index of the picture in the list. */
  index: number;
  /** The rows of the picture that are used, in its own pixels. */
  from: number;
  rows: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CombinePlan extends Size {
  items: Placed[];
  /** The picture's size relative to the full-size result. 1 unless it had to be smaller. */
  scale: number;
}

const whole = (n: number) => Math.max(1, Math.round(n));
const shift = (align: Align, room: number) => (align === "start" ? 0 : align === "end" ? room : Math.floor(room / 2));
const max = (list: readonly number[]) => list.reduce((a, b) => Math.max(a, b), 0);
const min = (list: readonly number[]) => list.reduce((a, b) => Math.min(a, b), Infinity);

/** Where every picture goes. All numbers are whole pixels; `scale` makes the complete result smaller. */
export function planCombined(parts: readonly Part[], options: CombineOptions, scale = 1): CombinePlan {
  if (parts.length === 0) return { width: 0, height: 0, items: [], scale };
  const gap = Math.round(Math.min(COMBINE_LIMITS.maxGap, Math.max(0, options.gap)) * scale);
  const used = parts.map((part) => {
    const from = Math.min(part.height - 1, Math.max(0, Math.round(part.cutTop ?? 0)));
    const rows = Math.max(1, part.height - from - Math.max(0, Math.round(part.cutBottom ?? 0)));
    return { from, rows, width: part.width };
  });

  const sides = used.map((u) => (options.layout === "row" ? u.rows : u.width));
  const target = whole((options.enlarge ? max(sides) : min(sides)) * scale);
  const sizes = used.map((u, i) => {
    const factor = options.match ? target / sides[i]! : scale;
    const size = { width: whole(u.width * factor), height: whole(u.rows * factor) };
    // Rounding must not leave one picture a pixel short of the others.
    if (options.match) size[options.layout === "row" ? "height" : "width"] = target;
    return size;
  });

  const items: Placed[] = [];
  const put = (index: number, x: number, y: number) => items.push({ index, from: used[index]!.from, rows: used[index]!.rows, x, y, ...sizes[index]! });

  if (options.layout === "grid") {
    const columns = Math.min(parts.length, Math.max(1, Math.min(COMBINE_LIMITS.maxColumns, Math.round(options.columns) || 1)));
    const lines = Math.ceil(parts.length / columns);
    const widths = Array.from({ length: columns }, (_, c) => max(sizes.filter((_, i) => i % columns === c).map((s) => s.width)));
    const heights = Array.from({ length: lines }, (_, r) => max(sizes.slice(r * columns, (r + 1) * columns).map((s) => s.height)));
    sizes.forEach((size, i) => {
      const c = i % columns;
      const r = Math.floor(i / columns);
      const x = widths.slice(0, c).reduce((a, w) => a + w + gap, 0);
      const y = heights.slice(0, r).reduce((a, h) => a + h + gap, 0);
      put(i, x + shift(options.align, widths[c]! - size.width), y + shift(options.align, heights[r]! - size.height));
    });
    return { width: widths.reduce((a, b) => a + b, gap * (columns - 1)), height: heights.reduce((a, b) => a + b, gap * (lines - 1)), items, scale };
  }

  const across = options.layout === "row";
  const thickness = max(sizes.map((s) => (across ? s.height : s.width)));
  let at = 0;
  sizes.forEach((size, i) => {
    // Two pictures with their common part removed belong together, so there is no space between them.
    if (i > 0 && !(options.layout === "column" && parts[i]!.cutTop && parts[i - 1]!.cutBottom !== undefined)) at += gap;
    const beside = shift(options.align, thickness - (across ? size.height : size.width));
    put(i, across ? at : beside, across ? beside : at);
    at += across ? size.width : size.height;
  });
  return { width: across ? at : thickness, height: across ? thickness : at, items, scale };
}

export interface DrawLimits {
  maxSide: number;
  maxPixels: number;
}

export const fits = (size: Size, limits: DrawLimits) => size.width <= limits.maxSide && size.height <= limits.maxSide && size.width * size.height <= limits.maxPixels;

/** The largest version of the result that fits the limits, with everything made smaller by the same factor. */
export function planWithin(parts: readonly Part[], options: CombineOptions, limits: DrawLimits): CombinePlan {
  const full = planCombined(parts, options);
  if (parts.length === 0 || fits(full, limits)) return full;
  let scale = Math.min(1, limits.maxSide / full.width, limits.maxSide / full.height, Math.sqrt(limits.maxPixels / (full.width * full.height)));
  let plan = planCombined(parts, options, scale);
  // Rounding every picture can add a few pixels in total.
  for (let i = 0; i < 200 && !fits(plan, limits); i++) {
    scale *= 0.998;
    plan = planCombined(parts, options, scale);
  }
  if (!fits(plan, limits)) throw new Error("These pictures do not fit into one picture, however small. Use fewer, or another layout.");
  return plan;
}

/* ----------------------------------------------------------------------------------------------- */
/* The part two screenshots have in common                                                           */
/* ----------------------------------------------------------------------------------------------- */

/** Every row of a picture as the average brightness of a few blocks, from left to right. */
export interface RowPrint {
  rows: number;
  blocks: number;
  values: Uint8Array;
}

const BLOCKS = 48;

/** `data` holds RGBA rows. Call it once per strip to keep memory low, with `into` from the call before. */
export function printRows(data: Uint8ClampedArray, width: number, rows: number, blocks = Math.min(BLOCKS, width)): RowPrint {
  const values = new Uint8Array(rows * blocks);
  for (let y = 0; y < rows; y++) {
    for (let b = 0; b < blocks; b++) {
      const from = Math.floor((b * width) / blocks);
      const to = Math.floor(((b + 1) * width) / blocks);
      let sum = 0;
      for (let x = from, i = (y * width + from) * 4; x < to; x++, i += 4) sum += data[i]! * 0.299 + data[i + 1]! * 0.587 + data[i + 2]! * 0.114;
      values[y * blocks + b] = Math.round(sum / (to - from));
    }
  }
  return { rows, blocks, values };
}

export interface Overlap {
  /** Rows to leave out at the bottom of the first picture and at the top of the second. */
  cutBottom: number;
  cutTop: number;
  /** How many rows both pictures show. */
  shared: number;
}

const RULES = {
  /** Largest difference of a block that still counts as the same, for pictures saved as JPEG. */
  tolerance: 5,
  minShared: 24,
  /** Rows with something in them. Empty background looks the same everywhere and proves nothing. */
  minDetail: 10,
  /** A bar that stays at the top or the bottom of the screen may take this share of the picture. */
  maxBar: 0.35,
};

/**
 * Finds where the second screenshot continues the first one, when the visitor scrolled in between. Bars that stay in
 * place at the top and the bottom are left out too. Null when there is no clear common part.
 */
export function findOverlap(first: RowPrint, second: RowPrint): Overlap | null {
  if (first.blocks !== second.blocks) return null;
  const { blocks } = first;
  const a = first.values;
  const b = second.values;
  const detail = new Uint8Array(second.rows);
  for (let y = 0; y < second.rows; y++) {
    let low = 255;
    let high = 0;
    for (let i = y * blocks; i < (y + 1) * blocks; i++) {
      if (b[i]! < low) low = b[i]!;
      if (b[i]! > high) high = b[i]!;
    }
    detail[y] = high - low > 12 ? 1 : 0;
  }
  const same = (rowA: number, rowB: number) => {
    for (let i = 0, p = rowA * blocks, q = rowB * blocks; i < blocks; i++) {
      const d = a[p + i]! - b[q + i]!;
      if (d > RULES.tolerance || d < -RULES.tolerance) return false;
    }
    return true;
  };

  let best: { from: number; to: number; move: number; detail: number } | null = null;
  for (let move = 1; move <= first.rows - RULES.minShared; move++) {
    const last = Math.min(second.rows, first.rows - move);
    // The common part starts below the bar of the second picture and ends above the bar of the first.
    const latestStart = second.rows * RULES.maxBar;
    const earliestEnd = first.rows * (1 - RULES.maxBar) - move;
    let from = 0;
    let seen = 0;
    for (let y = 0; y <= last; y++) {
      if (y < last && same(y + move, y)) {
        seen += detail[y]!;
        continue;
      }
      if (y - from >= RULES.minShared && seen >= RULES.minDetail && from <= latestStart && y >= earliestEnd && (!best || seen > best.detail)) best = { from, to: y, move, detail: seen };
      from = y + 1;
      seen = 0;
      if (from > latestStart) break;
    }
  }
  if (!best) return null;
  // The cut is made in the middle of the common part, away from the shadows that bars throw on it.
  const cutTop = Math.floor((best.from + best.to) / 2);
  return { cutTop, cutBottom: first.rows - (cutTop + best.move), shared: best.to - best.from };
}
