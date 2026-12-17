import { describe, expect, it } from "vitest";
import { crc32 } from "../src/hash";
import { readResolution, setResolution } from "../src/image-resolution";

const bytes = (...list: number[]) => new Uint8Array(list);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

function chunk(type: string, data: number[]): number[] {
  const body = new Uint8Array([...ascii(type), ...data]);
  const out = new Uint8Array(body.length + 8);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(body, 4);
  new DataView(out.buffer).setUint32(out.length - 4, crc32(body));
  return [...out];
}
const png = (...extra: number[][]) => bytes(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]), ...extra.flat(), ...chunk("IDAT", [1, 2, 3]), ...chunk("IEND", []));
/** As a browser writes it: no resolution, only the shape of a pixel. */
const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16, ...ascii("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xdb, 0, 3, 7, 0xff, 0xd9);

describe("the resolution of a picture file", () => {
  it("is written into a JPEG without moving anything else", () => {
    expect(readResolution(jpeg)).toBeNull();
    const out = setResolution(jpeg, 300);
    expect(readResolution(out)).toBe(300);
    expect(out.length).toBe(jpeg.length);
    expect([...out].map((b, i) => (b === jpeg[i] ? -1 : i)).filter((i) => i >= 0).every((i) => i >= 13 && i <= 17)).toBe(true);
  });

  it("is added to a JPEG that has no JFIF part", () => {
    const bare = bytes(0xff, 0xd8, 0xff, 0xdb, 0, 3, 7, 0xff, 0xd9);
    const out = setResolution(bare, 600);
    expect(readResolution(out)).toBe(600);
    expect([...out.slice(20)]).toEqual([...bare.slice(2)]);
  });

  it("is written into a PNG once, right after the header, with a valid checksum", () => {
    const old = chunk("pHYs", [0, 0, 0, 1, 0, 0, 0, 1, 1]);
    const out = setResolution(png(old), 300);
    expect(readResolution(out)).toBe(300);
    expect(String.fromCharCode(...out).split("pHYs")).toHaveLength(2);
    expect(String.fromCharCode(...out.slice(37, 41))).toBe("pHYs");
    expect(new DataView(out.buffer).getUint32(41)).toBe(11_811); // pixels per metre
    expect(new DataView(out.buffer).getUint32(50)).toBe(crc32(out.slice(37, 50)));
    expect(setResolution(png(), 600).length).toBe(png().length + 21);
    expect(readResolution(png())).toBeNull();
  });

  it("refuses other files and impossible numbers, and survives a file that is cut off", () => {
    expect(() => setResolution(bytes(1, 2, 3), 300)).toThrow(/PNG or JPEG/);
    for (const dpi of [0, -1, NaN, 70_000]) expect(() => setResolution(jpeg, dpi)).toThrow(RangeError);
    expect(readResolution(bytes())).toBeNull();
    for (let i = 0; i < 60; i++) {
      expect(() => readResolution(png().slice(0, i))).not.toThrow();
      expect(() => readResolution(jpeg.slice(0, i))).not.toThrow();
    }
  });
});
