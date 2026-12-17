import { describe, expect, it } from "vitest";
import { CONTENT_CREDENTIALS } from "../src/content-credentials";
import { stripImageMetadata } from "../src/image-meta";
import { app11Segments, jpegWith, plainStore, pngChunk, pngWith, riffChunk, webpWith } from "./fixtures/c2pa";

const text = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join("");
const store = plainStore();
const exif = [0xff, 0xe1, 0x00, 0x0c, ...Array.from("Exif\0\0GPS!", (c) => c.charCodeAt(0))];
// "Exif\0\0GPS!" is 10 bytes, plus the 2 length bytes.

const cases = [
  { kind: "jpeg", file: jpegWith(exif, ...app11Segments(store)), clean: jpegWith(), other: "EXIF", marker: "JP\0" },
  { kind: "png", file: pngWith(pngChunk("caBX", store), pngChunk("tEXt", [65, 0, 66])), clean: pngWith(), other: "tEXt", marker: "caBX" },
  { kind: "webp", file: webpWith(riffChunk("EXIF", [1, 2, 3, 4]), riffChunk("C2PA", store)), clean: webpWith(), other: "EXIF", marker: "C2PA" },
] as const;

describe.each(cases)("Content Credentials in $kind", ({ kind, file, clean, other, marker }) => {
  it("are removed by default and named in the list", () => {
    const result = stripImageMetadata(file);
    expect(result.kind).toBe(kind);
    expect(result.removed.map((r) => r.name).sort()).toEqual([CONTENT_CREDENTIALS, other].sort());
    expect(result.kept).toEqual([]);
    expect(text(result.data)).not.toContain("c2pa");
    expect(text(result.data)).not.toContain(marker);
    // The rest of the file, picture data included, is byte for byte the file without any metadata.
    expect(Array.from(result.data)).toEqual(Array.from(clean));
  });

  it("stay when asked, while the rest still goes", () => {
    const result = stripImageMetadata(file, { keepContentCredentials: true });
    expect(result.removed.map((r) => r.name)).toEqual([other]);
    expect(result.kept.map((r) => r.name)).toEqual([CONTENT_CREDENTIALS]);
    expect(text(result.data)).toContain(text(Uint8Array.from(store)));
    expect(result.data.length).toBe(clean.length + result.kept[0]!.bytes);
  });

  it("are not reported in a file without them", () => {
    const result = stripImageMetadata(clean, { keepContentCredentials: true });
    expect(result.removed).toEqual([]);
    expect(result.kept).toEqual([]);
    expect(Array.from(result.data)).toEqual(Array.from(clean));
  });
});

describe("Content Credentials in JPEG segments", () => {
  it("count as one item when they span several segments", () => {
    const segments = app11Segments(plainStore(150_000));
    expect(segments.length).toBe(3);
    const file = jpegWith(...segments);
    const result = stripImageMetadata(file);
    expect(result.removed).toEqual([{ name: CONTENT_CREDENTIALS, bytes: segments.flat().length }]);
    expect(Array.from(result.data)).toEqual(Array.from(jpegWith()));
    const kept = stripImageMetadata(file, { keepContentCredentials: true });
    expect(Array.from(kept.data)).toEqual(Array.from(file));
  });

  it("are told apart from other data in APP11, which is always removed", () => {
    const other = [0xff, 0xeb, 0x00, 0x1c, 0x4a, 0x50, 0, 2, 0, 0, 0, 1, 0, 0, 0, 18, ...Array.from("jumb", (c) => c.charCodeAt(0)), ...new Array<number>(10).fill(7)];
    const result = stripImageMetadata(jpegWith(other, ...app11Segments(store)), { keepContentCredentials: true });
    expect(result.removed).toEqual([{ name: "APP11", bytes: other.length }]);
    expect(result.kept).toHaveLength(1);
  });

  it("does not trip over a short APP11 segment", () => {
    expect(stripImageMetadata(jpegWith([0xff, 0xeb, 0x00, 0x04, 0x4a, 0x50])).removed).toEqual([{ name: "APP11", bytes: 6 }]);
  });
});
