import { describe, expect, it } from "vitest";
import {
  applyLook,
  isUsable,
  MAX_SCAN_PIXELS,
  moveCorner,
  packBits,
  perspective,
  scanSize,
  sheetRatio,
  startCorners,
  straighten,
  suggestCorners,
  turnPage,
  type Point,
  type Quad,
  type Raster,
} from "../src/page-scan";
import { scansToPdf, type ScanPage } from "../src/scan-to-pdf";

type Color = readonly [number, number, number];
const quad = (...n: number[]) => [0, 2, 4, 6].map((i) => ({ x: n[i]!, y: n[i + 1]! })) as unknown as Quad;
const same = (n: number): Color => [n, n, n];

function blank(width: number, height: number, color: (x: number, y: number) => Color): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...color(x, y), 255], (y * width + x) * 4);
  return { width, height, data };
}

/** A pinhole camera looking at a sheet of w x h that is turned and tilted in space. Gives its corners in the photo. */
function photograph(sheet: { w: number; h: number }, photo: { width: number; height: number; focal: number }, tilt: { x: number; y: number; z: number }, far: number): Quad {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(tilt.x), Math.sin(tilt.x), Math.cos(tilt.y), Math.sin(tilt.y), Math.cos(tilt.z), Math.sin(tilt.z)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    let [x, y, z] = [(a! * sheet.w) / 2, (b! * sheet.h) / 2, 0];
    [x, y] = [x * cz - y * sz, x * sz + y * cz];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    return { x: photo.width / 2 + (photo.focal * x) / (z + far), y: photo.height / 2 + (photo.focal * y) / (z + far) };
  }) as unknown as Quad;
}

/** Paints a sheet into a photo: for each pixel, where on the sheet it lies, found by stepping the sheet finely. */
function paint(photo: Raster, corners: Quad, sheet: (u: number, v: number) => Color, steps: number): void {
  const at = perspective(corners);
  for (let j = 0; j < steps; j++) {
    for (let i = 0; i < steps; i++) {
      const p = at((i + 0.5) / steps, (j + 0.5) / steps);
      const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
      if (x >= 0 && y >= 0 && x < photo.width && y < photo.height) photo.data.set([...sheet((i + 0.5) / steps, (j + 0.5) / steps), 255], (y * photo.width + x) * 4);
    }
  }
}

describe("the four corners", () => {
  const start = quad(10, 10, 90, 10, 90, 130, 10, 130);

  it("map the page onto the photo exactly at the corners and the middle", () => {
    const bent = quad(120, 80, 830, 140, 910, 1180, 60, 1090);
    const at = perspective(bent);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      expect(at(u!, v!).x).toBeCloseTo(bent[i]!.x, 6);
      expect(at(u!, v!).y).toBeCloseTo(bent[i]!.y, 6);
    });
    // The diagonals of a flat sheet cross in its middle, also in perspective.
    const m = at(0.5, 0.5);
    const off = (a: Point, b: Point) => Math.abs((b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
    expect(off(bent[0], bent[2])).toBeLessThan(1e-6);
    expect(off(bent[1], bent[3])).toBeLessThan(1e-6);
  });

  it("stay in the picture and never fold the page over", () => {
    expect(moveCorner(start, 0, { x: -50, y: -50 }, { width: 100, height: 140 })[0]).toEqual({ x: 0, y: 0 });
    expect(moveCorner(start, 0, { x: 89, y: 129 }, { width: 100, height: 140 })).toBe(start); // past the diagonal
    expect(moveCorner(start, 2, { x: NaN, y: 5 }, { width: 100, height: 140 })).toBe(start);
    expect(isUsable(quad(0, 0, 10, 10, 10, 0, 0, 10))).toBe(false);
    expect(isUsable(quad(0, 0, 0, 0, 0, 0, 0, 0))).toBe(false);
    expect(isUsable(startCorners({ width: 300, height: 200 }))).toBe(true);
  });

  it("turn the finished page, not the photo", () => {
    expect(turnPage(start)[0]).toEqual({ x: 10, y: 130 });
    expect(turnPage(turnPage(turnPage(turnPage(start))))).toEqual(start);
  });
});

describe("the shape of the sheet", () => {
  const photo = { width: 3000, height: 4000, focal: 3000 };

  it("is found for a sheet photographed at an angle", () => {
    for (const tilt of [{ x: 0.5, y: 0, z: 0 }, { x: 0.5, y: 0.3, z: 0.1 }, { x: -0.4, y: 0.35, z: 0.8 }, { x: 0.02, y: 0.5, z: 0 }, { x: 0, y: 0, z: 0.2 }]) {
      const corners = photograph({ w: 210, h: 297 }, photo, tilt, 420);
      expect(Math.abs(sheetRatio(corners, photo) / (210 / 297) - 1), JSON.stringify(tilt)).toBeLessThan(0.02);
      expect(scanSize(corners, photo, "a4", null).fills, JSON.stringify(tilt)).toBe(true);
    }
  });

  it("makes a full sheet exactly A4 or Letter, upright or lying, and keeps other shapes", () => {
    const a4 = scanSize(photograph({ w: 210, h: 297 }, photo, { x: 0.3, y: 0.1, z: 0 }, 420), photo, "a4", null);
    expect(a4.width / a4.height).toBeCloseTo(210 / 297, 3);
    const lying = scanSize(photograph({ w: 11, h: 8.5 }, photo, { x: 0.2, y: 0, z: 0 }, 16), photo, "letter", null);
    expect(lying.width / lying.height).toBeCloseTo(11 / 8.5, 3);
    const receipt = scanSize(photograph({ w: 80, h: 260 }, photo, { x: 0.2, y: 0, z: 0 }, 400), photo, "a4", null);
    expect(receipt.fills).toBe(false);
    expect(receipt.width / receipt.height).toBeCloseTo(80 / 260, 2);
    expect(scanSize(photograph({ w: 80, h: 260 }, photo, { x: 0, y: 0, z: 0 }, 400), photo, "a4", true).fills).toBe(true);
  });

  it("keeps the detail of the longest sides, up to the limit", () => {
    const size = scanSize(quad(0, 0, 2000, 0, 2000, 2800, 0, 2800), { width: 2000, height: 2800 }, "a4", false);
    expect([size.width, size.height]).toEqual([2000, 2800]);
    const large = scanSize(quad(0, 0, 9000, 0, 9000, 12000, 0, 12000), { width: 9000, height: 12000 }, "a4", null);
    expect(large.width * large.height).toBeLessThanOrEqual(MAX_SCAN_PIXELS);
    expect(large.width * large.height).toBeGreaterThan(MAX_SCAN_PIXELS * 0.99);
  });
});

describe("a page with a known distortion", () => {
  it("is straight again to within two pixels", () => {
    // Black dots at known places of a 600 x 840 page, photographed at an angle.
    const photo = blank(1000, 1300, () => same(90));
    const corners = quad(170, 130, 810, 210, 900, 1190, 70, 1090);
    const dots: Point[] = [];
    for (let x = 60; x < 600; x += 120) for (let y = 60; y < 840; y += 120) dots.push({ x, y });
    paint(photo, corners, (u, v) => same(dots.some((d) => Math.hypot(u * 600 - d.x, v * 840 - d.y) < 9) ? 0 : 240), 2400);
    const page = straighten(photo, corners, { width: 600, height: 840 });
    for (const dot of dots) {
      let [sx, sy, n] = [0, 0, 0];
      for (let y = dot.y - 20; y < dot.y + 20; y++) {
        for (let x = dot.x - 20; x < dot.x + 20; x++) {
          const dark = Math.max(0, 200 - page.data[(y * 600 + x) * 4]!);
          sx += dark * (x + 0.5);
          sy += dark * (y + 0.5);
          n += dark;
        }
      }
      expect(Math.hypot(sx / n - dot.x, sy / n - dot.y), `dot at ${dot.x}, ${dot.y}`).toBeLessThan(2);
    }
    // The edges of the paper are the edges of the page: no strip of the table is left.
    for (const i of [3, 596, 3 + 836 * 600, 596 + 836 * 600, 300 + 3 * 600, 300 + 836 * 600]) expect(page.data[i * 4]).toBeGreaterThan(200);
  });

  it("is left as it is when nothing is distorted", () => {
    const photo = blank(40, 30, (x, y) => [x * 6, y * 8, (x * y) % 256]);
    expect(straighten(photo, quad(0, 0, 40, 0, 40, 30, 0, 30), photo).data).toEqual(photo.data);
    const turned = straighten(photo, turnPage(quad(0, 0, 40, 0, 40, 30, 0, 30)), { width: 30, height: 40 });
    expect([...turned.data.slice(0, 3)]).toEqual([...photo.data.slice(29 * 40 * 4, 29 * 40 * 4 + 3)]);
  });
});

describe("the looks", () => {
  /** Paper with dark bars of "text", lit from the left: 230 on one side, 90 on the other. */
  const shaded = () => {
    const light = (x: number) => 230 - (140 * x) / 600;
    return blank(600, 800, (x, y) => (y % 40 < 8 && x % 60 < 44 && x > 40 && x < 560 && y > 60 ? same(light(x) * 0.25) : [light(x), light(x) * 0.94, light(x) * 0.8]));
  };
  const at = (page: Raster, x: number, y: number) => [...page.data.slice((y * 600 + x) * 4, (y * 600 + x) * 4 + 3)];

  it("even out the light: paper is white and ink is dark on both sides", () => {
    for (const look of ["color", "gray"] as const) {
      const page = shaded();
      applyLook(page, look, true);
      for (const x of [20, 110, 300, 470, 590]) for (const v of at(page, x, 100)) expect(v, `${look} paper at ${x}`).toBeGreaterThan(235);
      for (const x of [80, 260, 500]) for (const v of at(page, x, 124)) expect(v, `${look} ink at ${x}`).toBeLessThan(90);
    }
  });

  it("leave the light alone when asked, and gray has no color", () => {
    const page = shaded();
    applyLook(page, "color", false);
    expect(Buffer.from(page.data).equals(Buffer.from(shaded().data))).toBe(true);
    applyLook(page, "gray", false);
    const [r, g, b] = at(page, 590, 100);
    expect(r === g && g === b && r! < 100).toBe(true);
  });

  it("black and white has only black and white, with every letter where it was", () => {
    const page = shaded();
    applyLook(page, "bw", false);
    let wrong = 0;
    for (let y = 0; y < 800; y++) {
      for (let x = 0; x < 600; x++) {
        const v = page.data[(y * 600 + x) * 4]!;
        if (v !== 0 && v !== 255) throw new Error(`a pixel is ${v}`);
        if ((v === 0) !== (y % 40 < 8 && x % 60 < 44 && x > 40 && x < 560 && y > 60)) wrong++;
      }
    }
    expect(wrong).toBeLessThan(600 * 800 * 0.001);
  });

  it("an empty sheet stays empty, and a dark picture on the page does not become paper", () => {
    const empty = blank(400, 560, (x, y) => same(200 + ((x * 7 + y * 13) % 9)));
    applyLook(empty, "bw", true);
    expect(empty.data.every((v) => v === 255)).toBe(true);
    const portrait = blank(600, 800, (x, y) => same(x > 100 && x < 180 && y > 100 && y < 200 ? 60 : 220));
    applyLook(portrait, "gray", true);
    expect(portrait.data[(150 * 600 + 140) * 4]).toBeLessThan(90);
  });

  it("a stamp near the edge leaves no color on the paper around it", () => {
    for (const [cx, cy] of [[60, 740], [545, 55], [300, 400]] as const) {
      const page = blank(600, 800, (x, y) => (Math.hypot(x - cx, y - cy) < 34 ? [178, 58, 72] : [214, 209, 190]));
      applyLook(page, "color", true);
      for (let y = 0; y < 800; y += 7) {
        for (let x = 0; x < 600; x += 7) {
          if (Math.hypot(x - cx, y - cy) < 40) continue;
          const i = (y * 600 + x) * 4;
          if (Math.min(...page.data.slice(i, i + 3)) < 250) throw new Error(`paper at ${x}, ${y} is ${[...page.data.slice(i, i + 3)]}`);
        }
      }
      const i = (cy * 600 + cx) * 4;
      expect(page.data[i]! - page.data[i + 1]!, "the stamp stays red").toBeGreaterThan(80);
    }
  });

  it("is packed with one bit for each pixel", () => {
    const page = blank(10, 2, (x, y) => same(y === 0 ? (x % 2 ? 255 : 0) : 255));
    expect([...packBits(page)]).toEqual([0b01010101, 0b01000000, 0xff, 0b11000000]);
  });
});

describe("suggested corners", () => {
  const near = (found: Quad | null, real: Quad, within: number) => {
    expect(found).not.toBeNull();
    found!.forEach((p, i) => expect(Math.hypot(p.x - real[i]!.x, p.y - real[i]!.y), `corner ${i}`).toBeLessThan(within));
  };
  const noise = (x: number, y: number) => ((x * 73 + y * 151 + x * y) % 17) - 8;
  const text = (u: number, v: number) => v > 0.1 && v < 0.9 && u > 0.1 && u < 0.85 && (v * 40) % 1 < 0.35 && (u * 30) % 1 < 0.8;

  it("are right for white paper on a table, also with a shadow across it", () => {
    const corners = quad(112, 70, 402, 96, 440, 540, 60, 505);
    const photo = blank(500, 600, (x, y) => [120 + noise(x, y), 84 + noise(x, y), 60 + noise(x, y)]);
    paint(photo, corners, (u, v) => same(text(u, v) ? 60 : 225 - (u + v > 1.1 ? 45 : 0)), 1600);
    near(suggestCorners(photo), corners, 2.5);
  });

  it("are right for a dark card on a white table", () => {
    const corners = quad(90, 200, 420, 180, 435, 395, 80, 410);
    const photo = blank(500, 600, (x, y) => same(232 + noise(x, y) / 2));
    paint(photo, corners, (u, v) => (text(u, v) ? same(210) : [30, 70, 120]), 1400);
    near(suggestCorners(photo), corners, 2.5);
  });

  it("are not made up when there is no clear sheet", () => {
    expect(suggestCorners(blank(400, 300, () => same(180)))).toBeNull();
    expect(suggestCorners(blank(400, 300, (x, y) => same(120 + noise(x, y) * 6)))).toBeNull();
    expect(suggestCorners(blank(400, 300, (x) => same((x * 255) / 400)))).toBeNull();
    expect(suggestCorners(blank(400, 300, (x, y) => same(Math.hypot(x - 200, y - 150) < 110 ? 230 : 70)))).toBeNull(); // a plate
    expect(suggestCorners(blank(10, 10, () => same(0)))).toBeNull();
    const cut = blank(500, 600, () => same(70));
    paint(cut, quad(-60, 60, 400, 60, 400, 660, -60, 660), () => same(230), 1600); // half of the sheet is outside
    expect(suggestCorners(cut)).toBeNull();
  });
});

describe("the PDF", () => {
  it("has the pages in order, at the size of the paper, and a black and white page survives unchanged", async () => {
    const bits = (width: number, height: number, seed: number) => blank(width, height, (x, y) => same((x * 3 + y * 5 + seed) % 7 < 3 ? 0 : 255));
    const pages: (ScanPage & { raster: Raster })[] = [[70, 99, 0], [99, 70, 1], [30, 90, 2], [70, 99, 3]].map(([w, h, seed]) => {
      const raster = bits(w!, h!, seed!);
      return { width: w!, height: h!, fills: w !== 30, kind: "bits", data: packBits(raster), raster };
    });
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: await scansToPdf(pages, "a4"), verbosity: 0, isOffscreenCanvasSupported: false });
    const doc = await task.promise;
    expect(doc.numPages).toBe(4);
    for (let n = 1; n <= 4; n++) {
      const wanted = pages[n - 1]!;
      const page = await doc.getPage(n);
      const [, , width, height] = page.view as number[];
      expect([Math.round(width!), Math.round(height!)]).toEqual(wanted.width > wanted.height ? [842, 595] : [595, 842]);
      const list = await page.getOperatorList();
      const { OPS } = pdfjs;
      const matrix = list.argsArray[list.fnArray.indexOf(OPS.transform)] as number[];
      if (wanted.fills) expect([matrix[0], matrix[3], matrix[4], matrix[5]].map((v) => Math.round(v!))).toEqual([Math.round(width!), Math.round(height!), 0, 0]);
      else {
        expect(matrix[0]! / matrix[3]!).toBeCloseTo(30 / 90, 3);
        expect(matrix[4]! * 2 + matrix[0]!).toBeCloseTo(width!, 1);
        expect(matrix[5]).toBeCloseTo(28, 1);
      }
      const at = list.fnArray.findIndex((fn) => fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject);
      const name = (list.argsArray[at] as unknown[])[0] as string;
      const image = await new Promise<{ width: number; height: number; data: Uint8Array; kind: number }>((resolve) => page.objs.get(name, resolve));
      expect([image.width, image.height]).toEqual([wanted.width, wanted.height]);
      expect(image.kind).toBe(1); // one bit for each pixel
      expect(Buffer.from(image.data).equals(Buffer.from(wanted.data))).toBe(true);
    }
    await task.destroy();
  });

  it("needs at least one page", async () => {
    await expect(scansToPdf([], "letter")).rejects.toThrow(/at least one photo/);
  });
});
