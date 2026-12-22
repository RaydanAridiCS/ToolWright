import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pictureSize } from "../src/picture-size";

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
/** A header with these parts at these places, and zeros between them. */
const header = (length: number, parts: Record<number, number[]>) => {
  const bytes = new Uint8Array(length);
  for (const [at, part] of Object.entries(parts)) bytes.set(part, Number(at));
  return bytes;
};
const le16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
const le24 = (n: number) => [...le16(n), (n >> 16) & 0xff];
const le32 = (n: number) => [...le24(n), (n >>> 24) & 0xff];
const be16 = (n: number) => le16(n).reverse();
const be32 = (n: number) => le32(n).reverse();

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const webp = (kind: string, parts: Record<number, number[]>) => header(30, { 0: ascii("RIFF"), 8: ascii("WEBP"), 12: ascii(kind), ...parts });
const jpeg = (before: number, width: number, height: number) =>
  new Uint8Array([0xff, 0xd8, 0xff, 0xe2, ...be16(before + 2), ...new Array<number>(before).fill(0x55), 0xff, 0xc0, ...be16(17), 8, ...be16(height), ...be16(width), 3, 1, 0x22, 0]);

describe("pictureSize", () => {
  it("reads PNG, GIF and BMP headers", () => {
    expect(pictureSize(header(24, { 0: PNG, 12: ascii("IHDR"), 16: be32(70_000), 20: be32(3) }))).toEqual({ width: 70_000, height: 3 });
    expect(pictureSize(header(13, { 0: ascii("GIF89a"), 6: le16(640), 8: le16(480) }))).toEqual({ width: 640, height: 480 });
    expect(pictureSize(header(54, { 0: ascii("BM"), 14: le32(40), 18: le32(1200), 22: le32(800) }))).toEqual({ width: 1200, height: 800 });
    // Rows from top to bottom are written as a negative height.
    expect(pictureSize(header(54, { 0: ascii("BM"), 14: le32(40), 18: le32(1200), 22: le32(-800) }))).toEqual({ width: 1200, height: 800 });
    expect(pictureSize(header(26, { 0: ascii("BM"), 14: le32(12), 18: le16(300), 20: le16(200) }))).toEqual({ width: 300, height: 200 });
  });

  it("reads the three kinds of WebP", () => {
    expect(pictureSize(webp("VP8X", { 24: le24(15_999), 27: le24(8_999) }))).toEqual({ width: 16_000, height: 9_000 });
    expect(pictureSize(webp("VP8 ", { 23: [0x9d, 0x01, 0x2a], 26: le16(1920), 28: le16(1080) }))).toEqual({ width: 1920, height: 1080 });
    expect(pictureSize(webp("VP8L", { 20: [0x2f], 21: le32((4999 | (3999 << 14)) >>> 0) }))).toEqual({ width: 5000, height: 4000 });
  });

  it("finds the size of a JPEG behind other segments, or says that it needs more of the file", () => {
    const file = jpeg(60_000, 8000, 6000);
    expect(pictureSize(file)).toEqual({ width: 8000, height: 6000 });
    expect(pictureSize(file.subarray(0, 50_000))).toBeNull();
  });

  it("agrees with a real animated GIF", () => {
    expect(pictureSize(new Uint8Array(readFileSync(join(import.meta.dirname, "fixtures", "gif", "solid-3.gif"))))).toEqual({ width: 40, height: 30 });
  });

  it("gives null for other formats, for short files and for a size of zero", () => {
    expect(pictureSize(new Uint8Array())).toBeNull();
    expect(pictureSize(new Uint8Array(ascii("<svg width='10' height='10'/>")))).toBeNull();
    expect(pictureSize(header(24, { 0: PNG, 12: ascii("IHDR") }))).toBeNull();
    for (const whole of [header(24, { 0: PNG, 12: ascii("IHDR"), 16: be32(5), 20: be32(5) }), webp("VP8X", { 24: le24(9), 27: le24(9) }), header(26, { 0: ascii("BM"), 14: le32(40), 18: le32(9), 22: le32(9) })]) {
      expect(pictureSize(whole)).not.toBeNull();
      for (let n = 0; n < whole.length; n++) expect(pictureSize(whole.subarray(0, n))).toBeNull();
    }
  });
});
