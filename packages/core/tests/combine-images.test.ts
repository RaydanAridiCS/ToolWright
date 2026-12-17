import { describe, expect, it } from "vitest";
import { COMBINE_LIMITS, findOverlap, fits, planCombined, planWithin, printRows, type CombineOptions, type CombinePlan } from "../src/combine-images";

const base: CombineOptions = { layout: "row", columns: 2, match: true, enlarge: false, gap: 0, align: "center" };
const boxes = (plan: CombinePlan) => plan.items.map((p) => [p.x, p.y, p.width, p.height]);

describe("planCombined", () => {
  const parts = [
    { width: 400, height: 300 },
    { width: 300, height: 600 },
    { width: 800, height: 200 },
  ];

  it("puts pictures side by side at the height of the smallest, so none is enlarged", () => {
    const plan = planCombined(parts, { ...base, gap: 10 });
    expect(boxes(plan)).toEqual([[0, 0, 267, 200], [277, 0, 100, 200], [387, 0, 800, 200]]);
    expect([plan.width, plan.height]).toEqual([1187, 200]);
  });

  it("uses the largest only when enlarging is asked for", () => {
    const plan = planCombined(parts, { ...base, enlarge: true });
    expect(plan.height).toBe(600);
    expect(boxes(plan)).toEqual([[0, 0, 800, 600], [800, 0, 300, 600], [1100, 0, 2400, 600]]);
  });

  it("keeps sizes and lines pictures up at the start, the middle or the end", () => {
    const keep = { ...base, match: false };
    expect(boxes(planCombined(parts, { ...keep, align: "start" })).map((b) => b[1])).toEqual([0, 0, 0]);
    expect(boxes(planCombined(parts, keep)).map((b) => b[1])).toEqual([150, 0, 200]);
    expect(boxes(planCombined(parts, { ...keep, align: "end" })).map((b) => b[1])).toEqual([300, 0, 400]);
    const column = planCombined(parts, { ...keep, layout: "column", gap: 5, align: "end" });
    expect(boxes(column)).toEqual([[400, 0, 400, 300], [500, 305, 300, 600], [0, 910, 800, 200]]);
    expect([column.width, column.height]).toEqual([800, 1110]);
  });

  it("fills a grid line by line, with columns and lines as large as their largest picture", () => {
    const plan = planCombined(parts, { ...base, layout: "grid", match: false, gap: 10, align: "start" });
    expect(boxes(plan)).toEqual([[0, 0, 400, 300], [810, 0, 300, 600], [0, 610, 800, 200]]);
    expect([plan.width, plan.height]).toEqual([1110, 810]);
    const matched = planCombined(parts, { ...base, layout: "grid" });
    expect(new Set(matched.items.map((p) => p.width))).toEqual(new Set([300]));
  });

  it("survives odd values", () => {
    expect(planCombined([], base)).toMatchObject({ width: 0, height: 0 });
    const plan = planCombined(parts, { ...base, layout: "grid", columns: NaN, gap: -5 });
    expect(plan.items.every((p) => p.x === 0)).toBe(true);
    expect(planCombined([{ width: 1, height: 9000 }, { width: 9000, height: 1 }], base).items.every((p) => p.width >= 1 && p.height >= 1)).toBe(true);
  });

  it("leaves out the cut rows and closes the gap there", () => {
    const shots = [{ width: 100, height: 200, cutBottom: 50 }, { width: 100, height: 200, cutTop: 30 }, { width: 100, height: 200 }];
    const plan = planCombined(shots, { ...base, layout: "column", gap: 8 });
    expect(plan.items.map((p) => [p.from, p.rows, p.y])).toEqual([[0, 150, 0], [30, 170, 150], [0, 200, 328]]);
    expect(plan.height).toBe(528);
  });

  it("never overlaps pictures, in any layout", () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ width: 50 + ((i * 37) % 90), height: 40 + ((i * 53) % 110) }));
    for (const layout of ["row", "column", "grid"] as const) {
      for (const match of [true, false]) {
        for (const columns of [1, 3, 4, 20]) {
          const plan = planCombined(many, { ...base, layout, match, columns, gap: 3 });
          plan.items.forEach((a, i) => {
            expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= plan.width && a.y + a.height <= plan.height).toBe(true);
            for (const b of plan.items.slice(i + 1)) expect(a.x + a.width + 3 <= b.x || b.x + b.width + 3 <= a.x || a.y + a.height + 3 <= b.y || b.y + b.height + 3 <= a.y).toBe(true);
          });
        }
      }
    }
  });
});

describe("planWithin", () => {
  const limits = { maxSide: COMBINE_LIMITS.maxSide, maxPixels: COMBINE_LIMITS.maxPixels };

  it("changes nothing that fits", () => {
    expect(planWithin([{ width: 100, height: 100 }], base, limits).scale).toBe(1);
  });

  it("makes a result that is too long or too large smaller, and stays close to the limit", () => {
    const long = Array(12).fill({ width: 1170, height: 2532 });
    const column = planWithin(long, { ...base, layout: "column", gap: 20 }, limits);
    expect(fits(column, limits)).toBe(true);
    expect(column.height).toBeGreaterThan(16_300);
    const grid = planWithin(Array(16).fill({ width: 4032, height: 3024 }), { ...base, layout: "grid", columns: 4 }, limits);
    expect(fits(grid, limits)).toBe(true);
    expect(grid.width * grid.height).toBeGreaterThan(98_000_000);
    expect(grid.width / grid.height).toBeCloseTo(4 / 3, 2);
  });

  it("says so when nothing fits", () => {
    expect(() => planWithin(Array(50).fill({ width: 10, height: 10 }), { ...base, layout: "column" }, { maxSide: 20, maxPixels: 400 })).toThrow(/do not fit/);
  });
});

describe("findOverlap", () => {
  const WIDTH = 96;
  /** A made-up page of text lines: each row is drawn from its own number, with empty space between the lines. */
  const mix = (n: number) => {
    let h = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return (h ^ (h >>> 15)) >>> 0;
  };
  const page = (rows: number, seed = 1, jitter = 0) => {
    const data = new Uint8ClampedArray(WIDTH * rows * 4).fill(250);
    let noise = 7;
    for (let y = 0; y < rows; y++) {
      const line = Math.floor(y / 14);
      for (let x = 0; x < WIDTH; x++) {
        const ink = y % 14 < 8 && mix(seed * 1_000_003 + line * 5_003 + Math.floor(x / 4) * 17 + (y % 14)) % 3 === 0;
        noise = (noise * 48_271) % 2_147_483_647;
        const value = (ink ? 40 : 245) + (jitter ? (noise % (2 * jitter + 1)) - jitter : 0);
        data.fill(value, (y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 3);
      }
    }
    return data;
  };
  const cut = (data: Uint8ClampedArray, from: number, to: number) => data.slice(from * WIDTH * 4, to * WIDTH * 4);
  const join = (...pieces: Uint8ClampedArray[]) => {
    const out = new Uint8ClampedArray(pieces.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of pieces) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  };
  const print = (data: Uint8ClampedArray) => printRows(data, WIDTH, data.length / WIDTH / 4);
  const bar = (rows: number, value: number) => {
    const data = new Uint8ClampedArray(rows * WIDTH * 4).fill(value);
    for (let i = 0; i < data.length; i += 64) data[i] = 90; // an icon here and there
    return data;
  };
  /** The joined picture must be the page itself, without a missing or repeated row. */
  const expectJoined = (first: Uint8ClampedArray, second: Uint8ClampedArray, whole: Uint8ClampedArray) => {
    const found = findOverlap(print(first), print(second))!;
    expect(found).not.toBeNull();
    const rowsA = first.length / WIDTH / 4;
    const joined = join(cut(first, 0, rowsA - found.cutBottom), cut(second, found.cutTop, second.length / WIDTH / 4));
    expect(joined.length).toBe(whole.length);
    expect(joined.every((v, i) => v === whole[i])).toBe(true);
    return found;
  };

  it("joins two parts of a page without a missing or repeated row", () => {
    const all = page(700);
    expect(expectJoined(cut(all, 0, 400), cut(all, 260, 700), all).shared).toBe(140);
    expectJoined(cut(all, 0, 400), cut(all, 3, 700), all);
    expectJoined(cut(all, 0, 400), cut(all, 360, 700), all);
  });

  it("leaves out bars that stay at the top and the bottom of the screen", () => {
    const all = page(900);
    const [top, bottom] = [bar(40, 200), bar(50, 210)];
    const first = join(top, cut(all, 0, 500), bottom);
    const second = join(top, cut(all, 300, 900), bottom);
    expectJoined(first, second, join(top, all, bottom));
  });

  it("accepts the small differences of pictures saved as JPEG", () => {
    const found = findOverlap(print(cut(page(700, 1, 3), 0, 400)), print(cut(page(900, 1, 2), 260, 700)))!;
    expect(400 - found.cutBottom).toBe(260 + found.cutTop);
  });

  it("finds nothing in different pages, in empty ones, or in too small a part", () => {
    expect(findOverlap(print(page(400, 1)), print(page(400, 2)))).toBeNull();
    const empty = new Uint8ClampedArray(WIDTH * 300 * 4).fill(255);
    expect(findOverlap(print(empty), print(empty))).toBeNull();
    const all = page(700);
    expect(findOverlap(print(cut(all, 0, 400)), print(cut(all, 385, 700)))).toBeNull();
    expect(findOverlap(print(page(10)), print(page(10)))).toBeNull();
    expect(findOverlap(printRows(page(50), WIDTH, 50, 8), print(page(50)))).toBeNull();
  });

  it("is quick enough for two long phone screenshots", () => {
    const all = page(6000);
    const [a, b] = [print(cut(all, 0, 3200)), print(cut(all, 2800, 6000))];
    const start = performance.now();
    expect(findOverlap(a, b)).not.toBeNull();
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
