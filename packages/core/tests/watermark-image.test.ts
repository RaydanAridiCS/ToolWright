import { describe, expect, it } from "vitest";
import {
  WATERMARK_LIMITS,
  computeTilePositions,
  copyImageMetadata,
  createDefaultTextBox,
  nudgeTextBox,
  resolveAnchorPosition,
  resolveLogoSize,
  resolveOutputMime,
  resolveTextBoxLayout,
  validateBatchCount,
  validateImageDimensions,
  validateImageSizeBytes,
  validateLogoSizeBytes,
} from "../src/watermark-image";

/** Builds a minimal valid JPEG with optional APP1 EXIF segment (orientation = 6). */
function makeMinimalJpeg(withExif = false): Uint8Array {
  const soi = [0xff, 0xd8];
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  // Minimal little-endian TIFF with 1 IFD entry: tag 0x0112 (Orientation), type 3 (SHORT), count 1, value 6.
  const exifPayload = [
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // II 42 offset=8
    0x01, 0x00, // 1 entry
    0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, // Orientation = 6
    0x00, 0x00, 0x00, 0x00, // next IFD = 0
  ];
  const app1Len = exifPayload.length + 2;
  const app1 = [0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff, ...exifPayload];
  const sos = [0xff, 0xda, 0x00, 0x02, 0x00, 0xff, 0xd9];
  return Uint8Array.from(withExif ? [...soi, ...app0, ...app1, ...sos] : [...soi, ...app0, ...sos]);
}

/** Builds a minimal valid PNG with optional tEXt metadata chunk. */
function makeMinimalPng(withText = false): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const ihdr = [
    0x00, 0x00, 0x00, 0x0d, // length 13
    0x49, 0x48, 0x44, 0x52, // IHDR
    0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0,
    0, 0, 0, 0, // dummy CRC
  ];
  const textBytes = Array.from(new TextEncoder().encode("Author\0Toolwright"));
  const textChunk = [
    0, 0, 0, textBytes.length,
    0x74, 0x45, 0x58, 0x74, // tEXt
    ...textBytes,
    0, 0, 0, 0,
  ];
  const iend = [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
  return Uint8Array.from(withText ? [...sig, ...ihdr, ...textChunk, ...iend] : [...sig, ...ihdr, ...iend]);
}

describe("watermark-image geometry and batch consistency", () => {
  it("places a watermark in the same relative corner across 20 images of different sizes", () => {
    const sizes: [number, number][] = [
      [320, 240],
      [640, 480],
      [800, 600],
      [1024, 768],
      [1200, 900],
      [1920, 1080],
      [2560, 1440],
      [3840, 2160],
      [1080, 1920],
      [1000, 1000],
      [500, 500],
      [2048, 1536],
      [1600, 1200],
      [900, 1600],
      [720, 1280],
      [4000, 3000],
      [1440, 1080],
      [2000, 1000],
      [1000, 2000],
      [450, 800],
    ];

    expect(sizes).toHaveLength(20);
    const marginPct = 5;
    const scalePct = 10;

    for (const [w, h] of sizes) {
      const shortSide = Math.min(w, h);
      const logo = resolveLogoSize(200, 100, w, h, scalePct);
      expect(logo.width).toBeCloseTo(shortSide * 0.1, 4);
      expect(logo.height).toBeCloseTo(shortSide * 0.05, 4);

      const pos = resolveAnchorPosition("bottom-right", w, h, logo.width, logo.height, marginPct);
      const rightGap = w - (pos.x + logo.width);
      const bottomGap = h - (pos.y + logo.height);
      expect(rightGap / shortSide).toBeCloseTo(0.05, 5);
      expect(bottomGap / shortSide).toBeCloseTo(0.05, 5);

      const topLeft = resolveAnchorPosition("top-left", w, h, logo.width, logo.height, marginPct);
      expect(topLeft.x / shortSide).toBeCloseTo(0.05, 5);
      expect(topLeft.y / shortSide).toBeCloseTo(0.05, 5);

      const center = resolveAnchorPosition("center", w, h, logo.width, logo.height, marginPct);
      expect(center.relX).toBeCloseTo(0.5, 5);
      expect(center.relY).toBeCloseTo(0.5, 5);
    }
  });

  it("scales text boxes proportionally between preview and full resolution", () => {
    const box = createDefaultTextBox("t1", "Line 1\nLine 2");
    box.x = 0.25;
    box.y = 0.75;
    box.sizePct = 8;
    box.rotation = -30;

    const preview = resolveTextBoxLayout(box, 800, 600);
    const full = resolveTextBoxLayout(box, 3200, 2400);

    expect(full.cx / preview.cx).toBeCloseTo(4, 5);
    expect(full.cy / preview.cy).toBeCloseTo(4, 5);
    expect(full.fontSizePx / preview.fontSizePx).toBeCloseTo(4, 5);
    expect(full.outlineWidthPx / preview.outlineWidthPx).toBeCloseTo(4, 5);
    expect(full.lines).toEqual(["Line 1", "Line 2"]);
    expect(full.rotationRad).toBeCloseTo((-30 * Math.PI) / 180, 5);
  });

  it("nudges text boxes via keyboard and clamps within [0, 1]", () => {
    const box = createDefaultTextBox("t1", "Hello");
    const moved = nudgeTextBox(box, 0.05, -0.1);
    expect(moved.x).toBe(0.55);
    expect(moved.y).toBe(0.4);

    const clamped = nudgeTextBox(box, 2, -2);
    expect(clamped.x).toBe(1);
    expect(clamped.y).toBe(0);
  });

  it("computes repeating tiled positions covering the canvas and respects maxTiles", () => {
    const tiles = computeTilePositions(1200, 800, 160, 40, 30, -35, true);
    expect(tiles.length).toBeGreaterThan(4);
    expect(tiles.length).toBeLessThanOrEqual(WATERMARK_LIMITS.maxTiles);

    // Even with extreme density (tiny mark, minimum spacing), tile count is capped.
    const dense = computeTilePositions(4000, 4000, 10, 10, 10, 0, false);
    expect(dense.length).toBeLessThanOrEqual(WATERMARK_LIMITS.maxTiles);
  });

  it("keeps original format by default and falls back to PNG for non-web-encodable inputs", () => {
    expect(resolveOutputMime("image/jpeg", "original")).toBe("image/jpeg");
    expect(resolveOutputMime("image/webp", "original")).toBe("image/webp");
    expect(resolveOutputMime("image/png", "original")).toBe("image/png");
    expect(resolveOutputMime("image/bmp", "original")).toBe("image/png");
    expect(resolveOutputMime("image/jpeg", "image/webp")).toBe("image/webp");
  });

  it("rejects empty, invalid and oversized inputs with clear messages", () => {
    expect(() => validateImageSizeBytes(0)).toThrow(/empty/i);
    expect(() => validateImageSizeBytes(WATERMARK_LIMITS.maxFileBytes + 1)).toThrow(/limit/i);
    expect(() => validateLogoSizeBytes(0)).toThrow(/empty/i);
    expect(() => validateLogoSizeBytes(WATERMARK_LIMITS.maxLogoBytes + 1)).toThrow(/limit/i);
    expect(() => validateImageDimensions(0, 100)).toThrow(/positive/i);
    expect(() => validateImageDimensions(10_000, 10_000)).toThrow(/megapixel/i);
    expect(() => validateBatchCount(0)).toThrow(/at least one/i);
    expect(() => validateBatchCount(WATERMARK_LIMITS.maxBatchFiles + 1)).toThrow(/batch/i);
  });
});

describe("copyImageMetadata", () => {
  it("copies JPEG EXIF segment and resets orientation tag to 1", () => {
    const original = makeMinimalJpeg(true);
    const encoded = makeMinimalJpeg(false);
    const res = copyImageMetadata(original, encoded, "image/jpeg");

    expect(res.preserved).toBe(true);
    expect(res.data.length).toBeGreaterThan(encoded.length);
    // Find "Exif\0\0" in output and verify orientation value (byte offset +24 from "Exif") is now 1.
    const text = String.fromCharCode(...res.data);
    const idx = text.indexOf("Exif\0\0");
    expect(idx).toBeGreaterThan(0);
    // TIFF starts at idx + 6; IFD starts at +14; entry 0 starts at +16; value is at +24.
    expect(res.data[idx + 24]).toBe(1);
  });

  it("copies PNG tEXt metadata chunks when keeping PNG format", () => {
    const original = makeMinimalPng(true);
    const encoded = makeMinimalPng(false);
    const res = copyImageMetadata(original, encoded, "image/png");

    expect(res.preserved).toBe(true);
    expect(new TextDecoder().decode(res.data)).toContain("Author\0Toolwright");
  });

  it("reports honestly when converting formats or when source has no metadata", () => {
    const jpg = makeMinimalJpeg(true);
    const png = makeMinimalPng(false);
    const mismatch = copyImageMetadata(jpg, png, "image/png");
    expect(mismatch.preserved).toBe(false);
    expect(mismatch.note).toMatch(/stripped/i);

    const noMeta = copyImageMetadata(makeMinimalJpeg(false), makeMinimalJpeg(false), "image/jpeg");
    expect(noMeta.preserved).toBe(false);
  });
});
