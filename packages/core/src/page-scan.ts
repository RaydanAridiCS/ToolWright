/**
 * Straightens a photographed sheet of paper: four corners in, an upright page out. Pure pixel work, so it runs in a
 * worker and in tests. A flat sheet only: four corners cannot describe a curved book page.
 */
import type { Size } from "./image-crop";

export interface Point {
  x: number;
  y: number;
}

/** The corners of the page as it should be read: top left, top right, bottom right, bottom left. */
export type Quad = readonly [Point, Point, Point, Point];

/** RGBA pixels, as a canvas gives them. */
export interface Raster extends Size {
  data: Uint8ClampedArray;
}

export type Look = "color" | "gray" | "bw";
export type Paper = "a4" | "letter";

/** One page is saved with at most this many pixels. A4 at 400 dpi has 15.5 million. */
export const MAX_SCAN_PIXELS = 16_000_000;

/** Width divided by height, upright. */
const PAPER_RATIO: Record<Paper, number> = { a4: 210 / 297, letter: 8.5 / 11 };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);

export function quadArea(quad: readonly Point[]): number {
  let sum = 0;
  quad.forEach((p, i) => {
    const q = quad[(i + 1) % quad.length]!;
    sum += p.x * q.y - q.x * p.y;
  });
  return Math.abs(sum) / 2;
}

/** Four corners in order, none of them bent inwards, around an area worth saving. */
export function isUsable(quad: Quad): boolean {
  if (!quad.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) return false;
  const least = Math.min(...quad.map((p, i) => distance(p, quad[(i + 1) % 4]!)));
  return least >= 4 && quad.every((p, i) => cross(p, quad[(i + 1) % 4]!, quad[(i + 2) % 4]!) > least);
}

/** Moves one corner inside the picture. A move that would fold the page over itself changes nothing. */
export function moveCorner(quad: Quad, index: number, to: Point, picture: Size): Quad {
  const point = { x: Math.min(picture.width, Math.max(0, to.x)), y: Math.min(picture.height, Math.max(0, to.y)) };
  const next = quad.map((p, i) => (i === index ? point : p)) as unknown as Quad;
  return isUsable(next) ? next : quad;
}

/** Turns the finished page a quarter clockwise: its bottom left corner becomes the top left one. */
export const turnPage = (quad: Quad): Quad => [quad[3], quad[0], quad[1], quad[2]];

/** Where the corners start when none are suggested. */
export function startCorners({ width, height }: Size): Quad {
  const [x, y] = [width * 0.1, height * 0.1];
  return [{ x, y }, { x: width - x, y }, { x: width - x, y: height - y }, { x, y: height - y }];
}

/** The perspective that puts the unit square onto four corners: `at(0, 0)` is the first corner, `at(1, 1)` the third. */
export function perspective(quad: Quad): (u: number, v: number) => Point {
  const [p0, p1, p2, p3] = quad;
  const [dx1, dx2, sx] = [p1.x - p2.x, p3.x - p2.x, p0.x - p1.x + p2.x - p3.x];
  const [dy1, dy2, sy] = [p1.y - p2.y, p3.y - p2.y, p0.y - p1.y + p2.y - p3.y];
  const k = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / k;
  const h = (dx1 * sy - sx * dy1) / k;
  const [a, b] = [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x];
  const [d, e] = [p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y];
  return (u, v) => {
    const w = g * u + h * v + 1;
    return { x: (a * u + b * v + p0.x) / w, y: (d * u + e * v + p0.y) / w };
  };
}

/**
 * Width divided by height of the real sheet. A sheet seen at an angle looks shorter than it is; how much follows from
 * where its sides would meet, if the middle of the photo is where the camera pointed (Zhang and He, 2007). That also
 * tells how wide the lens was, but only when both pairs of sides clearly run together. Otherwise the lens of a usual
 * phone is assumed.
 */
export function sheetRatio(quad: Quad, photo: Size): number {
  const [tl, tr, br, bl] = quad.map((p) => [p.x - photo.width / 2, p.y - photo.height / 2, 1] as const) as [V, V, V, V];
  const flat = (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) / (distance(quad[0], quad[3]) + distance(quad[1], quad[2]));
  const k2 = dot(times(tl, br), bl) / dot(times(tr, br), bl);
  const k3 = dot(times(tl, br), tr) / dot(times(bl, br), tr);
  const across = [k2 * tr[0] - tl[0], k2 * tr[1] - tl[1], k2 - 1] as const;
  const down = [k3 * bl[0] - tl[0], k3 * bl[1] - tl[1], k3 - 1] as const;
  const longSide = Math.max(photo.width, photo.height);
  let focal2 = -(across[0] * down[0] + across[1] * down[1]) / (across[2] * down[2]);
  const clear = Math.abs(across[2]) > 0.03 && Math.abs(down[2]) > 0.03;
  // Outside this range it is no lens of a phone or camera, but rounding in the corners.
  if (!clear || !(focal2 > (0.5 * longSide) ** 2 && focal2 < (3 * longSide) ** 2)) focal2 = (0.75 * longSide) ** 2;
  const length = (v: V) => Math.sqrt((v[0] ** 2 + v[1] ** 2) / focal2 + v[2] ** 2);
  const ratio = length(across) / length(down);
  return Number.isFinite(ratio) && ratio > flat / 2.5 && ratio < flat * 2.5 ? ratio : flat;
}

type V = readonly [number, number, number];
const times = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface ScanSize extends Size {
  /** The page gets the exact shape of the paper, so it fills it without a margin. */
  fills: boolean;
}

/**
 * Pixels of the straightened page. The longest side of each direction decides, so no part of the photo loses detail,
 * up to `maxPixels`. With `fill` null, a sheet that has nearly the shape of the paper gets exactly that shape.
 */
export function scanSize(quad: Quad, photo: Size, paper: Paper, fill: boolean | null, maxPixels = MAX_SCAN_PIXELS): ScanSize {
  const seen = sheetRatio(quad, photo);
  const sheet = seen > 1 ? 1 / PAPER_RATIO[paper] : PAPER_RATIO[paper];
  const fills = fill ?? Math.abs(Math.log(seen / sheet)) < 0.08;
  const ratio = fills ? sheet : seen;
  const across = Math.max(distance(quad[0], quad[1]), distance(quad[3], quad[2]));
  const down = Math.max(distance(quad[0], quad[3]), distance(quad[1], quad[2]));
  const width = Math.max(across, down * ratio);
  const scale = Math.min(1, Math.sqrt(maxPixels / ((width * width) / ratio)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor((width * scale) / ratio)), fills };
}

/** Reads the page between four corners of `source` into an upright picture. */
export function straighten(source: Raster, quad: Quad, size: Size): Raster {
  const { width, height } = size;
  const { data: from, width: sw, height: sh } = source;
  const out = new Uint8ClampedArray(width * height * 4);
  const at = perspective(quad);
  // The mapping is a fraction of two straight lines in u and v, so one row needs only its start and its step.
  const row = (v: number) => {
    const w = (u: number) => 1 / weight(quad, u, v);
    const [a, b] = [at(0, v), at(1, v)];
    const [wa, wb] = [1 / w(0), 1 / w(1)];
    return { x: a.x * wa, y: a.y * wa, w: wa, dx: b.x * wb - a.x * wa, dy: b.y * wb - a.y * wa, dw: wb - wa };
  };
  let o = 0;
  for (let y = 0; y < height; y++) {
    const line = row((y + 0.5) / height);
    for (let x = 0; x < width; x++, o += 4) {
      const u = (x + 0.5) / width;
      const w = line.w + u * line.dw;
      // Half a pixel back: the colour of a pixel belongs to its middle.
      const px = Math.min(sw - 1, Math.max(0, (line.x + u * line.dx) / w - 0.5));
      const py = Math.min(sh - 1, Math.max(0, (line.y + u * line.dy) / w - 0.5));
      const x0 = px | 0;
      const y0 = py | 0;
      const fx = px - x0;
      const fy = py - y0;
      const i = (y0 * sw + x0) * 4;
      const right = x0 + 1 < sw ? 4 : 0;
      const below = y0 + 1 < sh ? sw * 4 : 0;
      const [a, b, c, d] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
      for (let ch = 0; ch < 3; ch++) out[o + ch] = from[i + ch]! * a + from[i + right + ch]! * b + from[i + below + ch]! * c + from[i + right + below + ch]! * d;
      out[o + 3] = 255;
    }
  }
  return { width, height, data: out };
}

/** The divisor of {@link perspective} at one spot. */
function weight(quad: Quad, u: number, v: number): number {
  const [p0, p1, p2, p3] = quad;
  const [dx1, dx2, sx] = [p1.x - p2.x, p3.x - p2.x, p0.x - p1.x + p2.x - p3.x];
  const [dy1, dy2, sy] = [p1.y - p2.y, p3.y - p2.y, p0.y - p1.y + p2.y - p3.y];
  const k = dx1 * dy2 - dx2 * dy1;
  return ((sx * dy2 - dx2 * sy) / k) * u + ((dx1 * sy - sx * dy1) / k) * v + 1;
}

/* ----------------------------------------------------------------------------------------------- */
/* Looks                                                                                            */
/* ----------------------------------------------------------------------------------------------- */

const brightness = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Cells added around the grid, so the light is also right at the edges of the page. */
const PAD = 3;
/** Dark areas of up to twice this many cells and one more are filled from around. */
const FILL = 3;

/** The brightness of the bare paper across the page, for each color, on a coarse grid with {@link PAD} extra cells. */
interface PaperLight {
  columns: number;
  cell: number;
  levels: [Float32Array, Float32Array, Float32Array];
}

/** Cells are about 1/40 of the page, so each one shows some paper between the letters. */
function paperLight({ width, height, data }: Raster): PaperLight {
  const cell = Math.max(4, Math.ceil(Math.max(width, height) / 40));
  const inner = { columns: Math.ceil(width / cell), rows: Math.ceil(height / cell) };
  const [columns, rows] = [inner.columns + 2 * PAD, inner.rows + 2 * PAD];
  const step = Math.max(1, Math.floor(cell / 24));
  const levels = [0, 1, 2].map(() => new Float32Array(columns * rows)) as PaperLight["levels"];
  const counts = new Uint32Array(256);
  for (let channel = 0; channel < 3; channel++) {
    const level = levels[channel]!;
    const seen = new Float32Array(inner.columns * inner.rows);
    for (let cy = 0; cy < inner.rows; cy++) {
      for (let cx = 0; cx < inner.columns; cx++) {
        counts.fill(0);
        let total = 0;
        for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y += step) {
          for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += step, total++) counts[data[(y * width + x) * 4 + channel]!]!++;
        }
        let left = total * 0.15; // paper is the bright part; the very brightest pixels are noise
        let value = 255;
        while (value > 0 && (left -= counts[value]!) > 0) value--;
        seen[cy * inner.columns + cx] = value;
      }
    }
    // Dark areas up to about seven cells, such as a portrait or a stamp, are not a shadow: fill them from around.
    const closed = spread(spread(seen, inner.columns, inner.rows, FILL, Math.max), inner.columns, inner.rows, FILL, Math.min);
    const white = Math.max(1, [...closed].sort((a, b) => a - b)[Math.floor(closed.length * 0.9)]!);
    for (let y = 0; y < inner.rows; y++) {
      for (let x = 0; x < inner.columns; x++) {
        const i = y * inner.columns + x;
        // At the edge there is nothing to fill from on one side, which hides a shadow there. What was seen is better, unless it is dark.
        const atEdge = x < FILL || y < FILL || x >= inner.columns - FILL || y >= inner.rows - FILL;
        if (atEdge && seen[i]! >= closed[i]! * 0.8) closed[i] = seen[i]!;
        closed[i] = Math.max(closed[i]!, white * 0.35, 1);
      }
    }
    // Outside the page the light goes on as it changes inside.
    const get = (x: number, y: number) => closed[y * inner.columns + x]!;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const [a, b] = [onward(x - PAD, inner.columns), onward(y - PAD, inner.rows)];
        const value = a.far && b.far ? get(a.edge, b.edge) * 3 - get(a.mirror, b.edge) - get(a.edge, b.mirror) : (a.far || b.far) ? 2 * get(a.edge, b.edge) - get(a.mirror, b.mirror) : get(a.edge, b.edge);
        level[y * columns + x] = Math.min(255, Math.max(1, value));
      }
    }
    level.set(smooth(smooth(level, columns, rows), columns, rows));
  }
  return { columns, cell, levels };
}

/** For a cell outside 0..size-1: the last cell inside, and the cell as far inside as this one is outside. */
function onward(i: number, size: number): { far: boolean; edge: number; mirror: number } {
  const edge = Math.min(size - 1, Math.max(0, i));
  return { far: edge !== i, edge, mirror: Math.min(size - 1, Math.max(0, 2 * edge - i)) };
}

function spread(from: Float32Array, columns: number, rows: number, reach: number, pick: (a: number, b: number) => number): Float32Array {
  const pass = (source: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(source.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        let best = source[y * columns + x]!;
        for (let d = -reach; d <= reach; d++) {
          const [nx, ny] = [x + d * dx, y + d * dy];
          if (nx >= 0 && ny >= 0 && nx < columns && ny < rows) best = pick(best, source[ny * columns + nx]!);
        }
        out[y * columns + x] = best;
      }
    }
    return out;
  };
  return pass(pass(from, 1, 0), 0, 1);
}

function smooth(from: Float32Array, columns: number, rows: number): Float32Array {
  const out = new Float32Array(from.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      let sum = 0;
      let n = 0;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(rows - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(columns - 1, x + 1); nx++, n++) sum += from[ny * columns + nx]!;
      out[y * columns + x] = sum / n;
    }
  }
  return out;
}

/** Divides by the light on the paper, so paper becomes white and a shadow goes away. Changes the pixels in place. */
function evenLight(page: Raster): void {
  const { width, height, data } = page;
  const { columns, cell, levels } = paperLight(page);
  for (let y = 0; y < height; y++) {
    const gy = (y + 0.5) / cell - 0.5 + PAD;
    const y0 = Math.floor(gy);
    const y1 = y0 + 1;
    const fy = gy - y0;
    for (let x = 0; x < width; x++) {
      const gx = (x + 0.5) / cell - 0.5 + PAD;
      const x0 = Math.floor(gx);
      const x1 = x0 + 1;
      const fx = gx - x0;
      const i = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const level = levels[channel]!;
        const top = level[y0 * columns + x0]! * (1 - fx) + level[y0 * columns + x1]! * fx;
        const bottom = level[y1 * columns + x0]! * (1 - fx) + level[y1 * columns + x1]! * fx;
        data[i + channel] = (data[i + channel]! * 265) / (top * (1 - fy) + bottom * fy);
      }
    }
  }
}

/** Between ink and paper, a little nearer to the paper because thin strokes are paler than thick ones. */
function inkLevel(counts: Uint32Array, total: number): number {
  let all = 0;
  for (let i = 0; i < 256; i++) all += i * counts[i]!;
  let [below, sum, best] = [0, 0, -1];
  let [ink, paper] = [0, 255];
  for (let t = 0; t < 255; t++) {
    below += counts[t]!;
    sum += t * counts[t]!;
    if (below === 0 || below === total) continue;
    const [low, high] = [sum / below, (all - sum) / (total - below)];
    const between = below * (total - below) * (high - low) ** 2;
    if (between > best) [best, ink, paper] = [between, low, high];
  }
  return Math.min(205, Math.max(110, ink + 0.62 * (paper - ink)));
}

/** Applies a look in place. Black and white always evens out the light first, because it cannot work without. */
export function applyLook(page: Raster, look: Look, even: boolean): void {
  const { data } = page;
  if (even || look === "bw") evenLight(page);
  if (look === "color") return;
  const counts = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const value = Math.round(brightness(data[i]!, data[i + 1]!, data[i + 2]!));
    counts[value]!++;
    data[i] = data[i + 1] = data[i + 2] = value;
  }
  if (look === "gray") return;
  const level = inkLevel(counts, data.length / 4);
  for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = data[i]! > level ? 255 : 0;
}

/** One bit for each pixel, 1 for white, every row starting at a new byte: how a PDF stores a black and white picture. */
export function packBits({ width, height, data }: Raster): Uint8Array {
  const bytes = Math.ceil(width / 8);
  const out = new Uint8Array(bytes * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (data[(y * width + x) * 4]! > 127) out[y * bytes + (x >> 3)]! |= 0x80 >> (x & 7);
  }
  return out;
}

/* ----------------------------------------------------------------------------------------------- */
/* Suggesting the corners                                                                           */
/* ----------------------------------------------------------------------------------------------- */

/** The picture given to {@link suggestCorners} should have about this many pixels on its long side. */
export const SUGGEST_SIDE = 600;

/**
 * Looks for one large four-sided sheet that stands out from what is around it, and returns null when nothing does so
 * clearly. A suggestion only: the visitor moves the corners.
 */
export function suggestCorners(picture: Raster): Quad | null {
  const { width, height, data } = picture;
  if (width < 40 || height < 40) return null;
  const whiteness = new Float32Array(width * height);
  const darkness = new Float32Array(width * height);
  for (let i = 0; i < whiteness.length; i++) {
    const [r, g, b] = [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!];
    whiteness[i] = Math.min(r, g, b); // white paper differs most from wood, skin and cloth in its weakest color
    darkness[i] = 255 - brightness(r, g, b);
  }
  let best: { quad: Quad; score: number; map: Float32Array } | null = null;
  for (const raw of [whiteness, darkness]) {
    const map = smooth(raw, width, height);
    const sorted = Float32Array.from({ length: 2000 }, (_, i) => map[Math.floor((i * map.length) / 2000)]!).sort();
    const [low, high] = [sorted[60]!, sorted[1940]!];
    if (high - low < 20) continue;
    for (let step = 1; step < 14; step++) {
      for (const hull of largeShapes(map, width, height, low + ((high - low) * step) / 14)) {
        const quad = fourSides(hull);
        if (!quad) continue;
        const score = judge(map, width, height, hull, quad);
        if (score > 0 && (!best || score > best.score)) best = { quad, score, map };
      }
    }
  }
  if (!best) return null;
  const quad = inset(sharpen(best.map, width, height, best.quad), 0.75).map((p) => ({ x: Math.min(width, Math.max(0, p.x)), y: Math.min(height, Math.max(0, p.y)) })) as unknown as Quad;
  return isUsable(quad) ? quad : null;
}

/** Moves the corners inwards by a hair, so no line of the table stays at the edge of the page. */
function inset(quad: Quad, by: number): Quad {
  return quad.map((p, i) => {
    const [before, after] = [quad[(i + 3) % 4]!, quad[(i + 1) % 4]!];
    const [a, b] = [by / distance(p, before), by / distance(p, after)];
    return { x: p.x + (before.x - p.x) * a + (after.x - p.x) * b, y: p.y + (before.y - p.y) * a + (after.y - p.y) * b };
  }) as unknown as Quad;
}

/** Outlines of the connected areas above a level that cover a good part of the picture and are not cut off by its edge. */
function largeShapes(map: Float32Array, width: number, height: number, level: number): Point[][] {
  const seen = new Uint8Array(map.length);
  const stack = new Int32Array(map.length);
  const shapes: Point[][] = [];
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start]! <= level) continue;
    let [size, count, edge] = [0, 1, 0];
    const left = new Int32Array(height).fill(width);
    const right = new Int32Array(height).fill(-1);
    stack[0] = start;
    seen[start] = 1;
    while (count > 0) {
      const i = stack[--count]!;
      const x = i % width;
      const y = (i - x) / width;
      size++;
      if (x < left[y]!) left[y] = x;
      if (x > right[y]!) right[y] = x;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge++;
      const visit = (next: number) => {
        if (seen[next] || map[next]! <= level) return;
        seen[next] = 1;
        stack[count++] = next;
      };
      if (x > 0) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (y > 0) visit(i - width);
      if (y < height - 1) visit(i + width);
    }
    if (size < map.length * 0.08 || edge > (width + height) * 0.04) continue;
    const points: Point[] = [];
    for (let y = 0; y < height; y++) {
      if (right[y]! < 0) continue;
      points.push({ x: left[y]!, y }, { x: right[y]! + 1, y }, { x: left[y]!, y: y + 1 }, { x: right[y]! + 1, y: y + 1 });
    }
    const hull = outline(points);
    // Text and pictures leave holes in the paper, but most of it must be there.
    if (size >= quadArea(hull) * 0.55) shapes.push(hull);
  }
  return shapes;
}

/** Convex outline, clockwise on the screen. */
function outline(points: Point[]): Point[] {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(points), ...half([...points].reverse())];
}

/** Takes away the side whose removal adds the least area until four are left, so round corners do not matter. */
function fourSides(hull: Point[]): Quad | null {
  const shape = [...hull];
  while (shape.length > 4) {
    let best: { i: number; area: number; point: Point } | null = null;
    for (let i = 0; i < shape.length; i++) {
      const [a, b, c, d] = [0, 1, 2, 3].map((n) => shape[(i + n) % shape.length]!) as [Point, Point, Point, Point];
      const point = meet(a, b, d, c);
      // The neighbours must meet beyond the side that goes.
      if (!point || cross(a, b, point) < -1e-9 || (point.x - b.x) * (b.x - a.x) + (point.y - b.y) * (b.y - a.y) < 0) continue;
      const area = quadArea([b, point, c]);
      if (!best || area < best.area) best = { i, area, point };
    }
    if (!best) return null;
    const [second, third] = [(best.i + 1) % shape.length, (best.i + 2) % shape.length];
    shape[second] = best.point;
    shape.splice(third, 1);
  }
  if (shape.length < 4) return null;
  const first = shape.reduce((m, p, i) => (p.x + p.y < shape[m]!.x + shape[m]!.y ? i : m), 0);
  return [0, 1, 2, 3].map((n) => shape[(first + n) % 4]!) as unknown as Quad;
}

/** Where the line through a and b crosses the line through c and d. */
function meet(a: Point, b: Point, c: Point, d: Point): Point | null {
  const [rx, ry, sx, sy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y];
  const k = rx * sy - ry * sx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / k;
  return { x: a.x + rx * t, y: a.y + ry * t };
}

/** 0 when the shape is not clearly a sheet, otherwise larger for a larger sheet with stronger edges. */
function judge(map: Float32Array, width: number, height: number, hull: Point[], quad: Quad): number {
  const area = quadArea(quad);
  const full = quadArea(hull) / area;
  if (!isUsable(quad) || full < 0.94 || area > width * height * 0.98) return 0;
  const slack = Math.max(width, height) * 0.03;
  if (quad.some((p) => p.x < -slack || p.y < -slack || p.x > width + slack || p.y > height + slack)) return 0;
  let weakest = Infinity;
  for (let side = 0; side < 4; side++) {
    const [a, b] = [quad[side]!, quad[(side + 1) % 4]!];
    const length = distance(a, b);
    if (length < Math.min(width, height) * 0.12) return 0;
    const [nx, ny] = [-(b.y - a.y) / length, (b.x - a.x) / length]; // points into the sheet
    const steps: number[] = [];
    for (let i = 1; i < 24; i++) {
      const [x, y] = [a.x + ((b.x - a.x) * i) / 24, a.y + ((b.y - a.y) * i) / 24];
      steps.push(sample(map, width, height, x + nx * 4, y + ny * 4) - sample(map, width, height, x - nx * 4, y - ny * 4));
    }
    // A quarter of the side may be unclear, for example where a finger holds the sheet.
    weakest = Math.min(weakest, steps.sort((p, q) => p - q)[Math.floor(steps.length / 4)]!);
  }
  return weakest < 12 ? 0 : Math.min(weakest, 60) * full * Math.sqrt(area / (width * height));
}

function sample(map: Float32Array, width: number, height: number, x: number, y: number): number {
  const px = Math.min(width - 1, Math.max(0, x - 0.5));
  const py = Math.min(height - 1, Math.max(0, y - 0.5));
  const [x0, y0] = [Math.floor(px), Math.floor(py)];
  const [x1, y1] = [Math.min(width - 1, x0 + 1), Math.min(height - 1, y0 + 1)];
  const [fx, fy] = [px - x0, py - y0];
  return (map[y0 * width + x0]! * (1 - fx) + map[y0 * width + x1]! * fx) * (1 - fy) + (map[y1 * width + x0]! * (1 - fx) + map[y1 * width + x1]! * fx) * fy;
}

/** Lays a straight line along the strongest change of brightness near every side and returns where the lines cross. */
function sharpen(map: Float32Array, width: number, height: number, quad: Quad): Quad {
  const reach = 7;
  const lines = quad.map((a, side) => {
    const b = quad[(side + 1) % 4]!;
    const length = distance(a, b);
    const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length];
    let found: { along: number; off: number }[] = [];
    for (let i = 4; i <= 60; i++) {
      const along = (length * i) / 64;
      const [x, y] = [a.x + dx * along, a.y + dy * along];
      const rise: number[] = [];
      for (let off = -reach; off <= reach; off++) {
        const value = (n: number) => sample(map, width, height, x - dy * n, y + dx * n);
        rise.push(Math.max(0, value(off + 0.5) - value(off - 0.5)));
      }
      const peak = rise.indexOf(Math.max(...rise));
      if (rise[peak]! < 3) continue;
      let [sum, total] = [0, 0];
      for (let n = Math.max(0, peak - 2); n <= Math.min(rise.length - 1, peak + 2); n++) {
        sum += rise[n]! * (n - reach);
        total += rise[n]!;
      }
      found.push({ along, off: sum / total });
    }
    let line = { slope: 0, start: 0 };
    for (let round = 0; round < 4 && found.length >= 12; round++) {
      line = fitLine(found);
      const errors = found.map((p) => Math.abs(p.off - line.start - line.slope * p.along));
      const limit = Math.max(0.35, [...errors].sort((p, q) => p - q)[Math.floor(errors.length / 2)]! * 2.5);
      const kept = found.filter((_, i) => errors[i]! <= limit);
      if (kept.length === found.length || kept.length < 12) break;
      found = kept;
    }
    const at = (along: number) => {
      const off = line.start + line.slope * along;
      return { x: a.x + dx * along - dy * off, y: a.y + dy * along + dx * off };
    };
    return [at(0), at(length)] as const;
  });
  return quad.map((corner, i) => {
    const [before, after] = [lines[(i + 3) % 4]!, lines[i]!];
    const point = meet(before[0], before[1], after[0], after[1]);
    return point && distance(point, corner) < reach * 2 ? point : corner;
  }) as unknown as Quad;
}

function fitLine(points: { along: number; off: number }[]): { slope: number; start: number } {
  const n = points.length;
  const [mx, my] = [points.reduce((s, p) => s + p.along, 0) / n, points.reduce((s, p) => s + p.off, 0) / n];
  let [xy, xx] = [0, 0];
  for (const p of points) {
    xy += (p.along - mx) * (p.off - my);
    xx += (p.along - mx) ** 2;
  }
  const slope = xx === 0 ? 0 : xy / xx;
  return { slope, start: my - slope * mx };
}
