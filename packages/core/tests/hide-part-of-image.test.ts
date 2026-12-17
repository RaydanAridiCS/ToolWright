import { describe, expect, it } from "vitest";
import { coverPixels, coverShare, drawnBox, linesToCover, otherSizes, pixelate } from "../src/hide-part-of-image";
import type { OcrLine } from "../src/ocr-layout";

describe("coverPixels and coverShare", () => {
  it("brings typed pixels back unchanged, for awkward sizes too", () => {
    for (const size of [{ width: 997, height: 1013 }, { width: 3024, height: 4032 }, { width: 7, height: 3 }]) {
      for (let i = 0; i < 200; i++) {
        const x = (i * 37) % size.width;
        const y = (i * 53) % size.height;
        const box = { x, y, width: 1 + ((i * 11) % (size.width - x)), height: 1 + ((i * 7) % (size.height - y)) };
        expect(coverPixels(coverShare(box, size), size)).toEqual(box);
      }
    }
  });

  it("rounds outward on a picture of another size", () => {
    const share = coverShare({ x: 10, y: 10, width: 5, height: 5 }, { width: 100, height: 100 });
    expect(coverPixels(share, { width: 33, height: 33 })).toEqual({ x: 3, y: 3, width: 2, height: 2 }); // 3.3 to 4.95
  });

  it("stays inside the picture, and never disappears", () => {
    expect(coverPixels({ x: 0.9, y: 0.9, width: 0.5, height: 0.5 }, { width: 10, height: 10 })).toEqual({ x: 9, y: 9, width: 1, height: 1 });
    expect(coverPixels({ x: 0.5, y: 0.5, width: 1e-9, height: 1e-9 }, { width: 10, height: 10 })).toMatchObject({ width: 1, height: 1 });
    expect(coverShare({ x: -5, y: 2, width: 4, height: 4 }, { width: 10, height: 10 })).toEqual({ x: 0, y: 0.2, width: 0.4, height: 0.4 });
  });
});

describe("drawnBox", () => {
  const size = { width: 100, height: 50 };
  it("works in every direction and stops at the edges", () => {
    expect(drawnBox({ x: 60, y: 40 }, { x: 20, y: 10 }, size)).toEqual({ x: 20, y: 10, width: 40, height: 30 });
    expect(drawnBox({ x: 90, y: 40 }, { x: 400, y: 400 }, size)).toEqual({ x: 90, y: 40, width: 10, height: 10 });
  });
  it("takes a click for a click", () => {
    expect(drawnBox({ x: 10, y: 10 }, { x: 12, y: 30 }, size)).toBeNull();
    expect(drawnBox({ x: 10, y: 10 }, { x: NaN, y: 30 }, size)).toBeNull();
  });
});

describe("pixelate", () => {
  /** A picture in which every pixel is different. */
  const noise = (width: number, height: number) => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) data.set([(i * 73) % 256, (i * 151) % 256, (i * 199) % 256, 255], i * 4);
    return data;
  };
  const colours = (data: Uint8ClampedArray) => {
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) seen.add(data.slice(i, i + 4).join());
    return seen.size;
  };

  it("leaves at most 8 squares along the longer side, whatever the size", () => {
    for (const [w, h] of [[64, 64], [61, 17], [5, 3], [1, 1], [300, 40]] as const) {
      const data = noise(w, h);
      pixelate(data, w, h);
      const side = Math.max(8, Math.ceil(Math.max(w, h) / 8));
      expect(colours(data), `${w} x ${h}`).toBeLessThanOrEqual(Math.ceil(w / side) * Math.ceil(h / side));
      expect(colours(data)).toBeLessThanOrEqual(64);
    }
  });

  it("leaves one color of a cover that is only a few pixels large", () => {
    const data = noise(8, 5);
    pixelate(data, 8, 5);
    expect(colours(data)).toBe(1);
  });

  it("gives a square the average of its pixels", () => {
    const data = new Uint8ClampedArray([0, 0, 0, 255, 100, 200, 50, 255, 100, 0, 50, 255, 200, 200, 100, 255]);
    pixelate(data, 2, 2);
    expect([...data]).toEqual(Array(4).fill([100, 100, 50, 255]).flat());
  });

  it("does not let invisible pixels change the colour", () => {
    const data = new Uint8ClampedArray([200, 10, 10, 255, 0, 255, 0, 0]);
    pixelate(data, 2, 1);
    expect([...data.slice(0, 3)]).toEqual([200, 10, 10]);
    expect(data[3]).toBe(128);
    const clear = new Uint8ClampedArray(16);
    pixelate(clear, 2, 2);
    expect([...clear]).toEqual(Array(16).fill(0));
  });
});

describe("linesToCover", () => {
  const word = (text: string, x0: number, y0: number, x1: number, y1: number) => ({ text, confidence: 90, bbox: { x0, y0, x1, y1 } });
  const line = (...words: ReturnType<typeof word>[]): OcrLine => ({ words, baseline: { x0: 0, y0: 0, x1: 0, y1: 0 }, rowHeight: 0, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } });
  const size = { width: 400, height: 200 };

  it("lists lines from top to bottom, each with a margin around its words", () => {
    const found = linesToCover([line(word("second", 10, 100, 90, 120)), line(word("Made-up", 20, 40, 100, 60), word(" ", 0, 0, 400, 200), word("name", 110, 42, 160, 58))], size);
    expect(found.map((l) => l.text)).toEqual(["Made-up name", "second"]);
    expect(coverPixels(found[0]!.box, size)).toEqual({ x: 16, y: 36, width: 148, height: 28 });
  });

  it("cuts a line off at the edge of the picture", () => {
    expect(coverPixels(linesToCover([line(word("x", 0, 190, 400, 200))], size)[0]!.box, size)).toEqual({ x: 0, y: 188, width: 400, height: 12 });
  });

  it("skips lines without words or without a place", () => {
    expect(linesToCover([line(), line(word("  ", 1, 1, 9, 9)), line(word("x", 5, 5, 5, 9))], size)).toEqual([]);
  });
});

describe("otherSizes", () => {
  it("finds the pictures to check", () => {
    const pictures = [{ name: "a", width: 10, height: 10 }, { name: "b", width: 10, height: 11 }];
    expect(otherSizes(pictures, { width: 10, height: 10 }).map((p) => p.name)).toEqual(["b"]);
  });
});
