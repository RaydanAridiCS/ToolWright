// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getPdfInfo, imagesToPdf, setPdfMetadata } from "@toolwright/core/pdf";
import { displaySize, pagesFromSpec, readPageGeometry, signPdf } from "@toolwright/core/pdf-sign";
import { encryptPdf, readPdfSecurity } from "@toolwright/core/pdf-crypto";
import { DPI_CHOICES, PAGE_IMAGE_FORMATS, PAGE_IMAGE_LIMITS, planPageImage } from "@toolwright/core/pdf-to-images";
import { BOX_PADDING, QUALITIES, REDACT_LIMITS, assembleRedacted, boxPixelRects, clampBoxes, pagesToRasterise, searchPattern } from "@toolwright/core/redact-pdf";
import { stripImageMetadata } from "@toolwright/core/image-meta";

/** Valid 1x1 black PNG (68 bytes). */
const TINY_PNG = Uint8Array.from(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
);

/** Synthetic minimal JPEG carrying an APP1 EXIF segment and an APP2 ICC_PROFILE segment. */
function makeJpegWithExifAndIcc(): Uint8Array {
  const soi = [0xff, 0xd8];
  const exifPayload = Array.from(new TextEncoder().encode("Exif\0\0MM\0*\0\0\0\x08GPS-DATA"));
  const app1 = [0xff, 0xe1, 0x00, exifPayload.length + 2, ...exifPayload];
  const iccPayload = Array.from(new TextEncoder().encode("ICC_PROFILE\0\x01\x01TEST"));
  const app2 = [0xff, 0xe2, 0x00, iccPayload.length + 2, ...iccPayload];
  const sosAndEnd = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9];
  return new Uint8Array([...soi, ...app1, ...app2, ...sosAndEnd]);
}

describe("PDF and image guide worked examples", () => {
  it("verifies Guide 1 (Sign PDF): page spec, signature embedding and AES-256 protection", async () => {
    expect(pagesFromSpec("1, 3-4", 5)).toEqual([0, 2, 3]);

    const basePdf = await imagesToPdf([{ data: TINY_PNG, type: "png" }], { pageSize: "a4" });
    const [geom] = await readPageGeometry(basePdf);
    expect(displaySize(geom!)).toEqual({ width: 595.28, height: 841.89 });
    const signedBytes = await signPdf(basePdf, {
      image: TINY_PNG,
      caption: "2026-12-11",
      placements: [{ page: 0, left: 320, top: 680, width: 140 }],
    });
    expect(signedBytes.length).toBeGreaterThan(0);

    const encrypted = await encryptPdf(signedBytes, { userPassword: "example-password" });
    const sec = await readPdfSecurity(encrypted.data);
    expect(sec).toMatchObject({ method: "AES-256", needsPassword: true });
  });

  it("verifies Guide 2 (PDF to JPG DPI table): exact A4 pixel sizes and limits", () => {
    expect([...DPI_CHOICES]).toEqual([72, 96, 150, 200, 300]);
    expect(PAGE_IMAGE_FORMATS.map((f) => f.id)).toEqual(["png", "jpeg", "webp"]);
    expect(PAGE_IMAGE_LIMITS).toMatchObject({
      maxFileBytes: 200 * 1024 * 1024,
      maxPages: 500,
      maxPagePixels: 16_000_000,
      maxTotalBytes: 400 * 1024 * 1024,
    });

    const a4: [number, number, number, number] = [0, 0, 595.28, 841.89];
    const expected: Record<number, [number, number]> = {
      72: [595, 842],
      96: [794, 1123],
      150: [1240, 1754],
      200: [1654, 2339],
      300: [2480, 3508],
    };
    for (const dpi of DPI_CHOICES) {
      const plan = planPageImage(a4, 0, dpi);
      expect([plan.pixelWidth, plan.pixelHeight], `${dpi} DPI`).toEqual(expected[dpi]);
      expect(plan.capped, `${dpi} DPI not capped on A4`).toBe(false);
    }

    // A1 poster at 300 DPI hits the 16M pixel cap and scales down automatically.
    const a1Poster = planPageImage([0, 0, 1683.78, 2383.94], 0, 300);
    expect(a1Poster.capped).toBe(true);
    expect(a1Poster.pixelWidth * a1Poster.pixelHeight).toBeLessThanOrEqual(PAGE_IMAGE_LIMITS.maxPagePixels + 10_000);
  });

  it("verifies Guide 3 (Redact PDF): presets, limits, pixel rounding and rebuilt page metadata stripping", async () => {
    expect(QUALITIES.smaller).toMatchObject({ dpi: 150, format: "jpeg", jpeg: 0.85 });
    expect(QUALITIES.balanced).toMatchObject({ dpi: 200, format: "jpeg", jpeg: 0.92 });
    expect(QUALITIES.sharpest).toMatchObject({ dpi: 300, format: "png" });
    expect(REDACT_LIMITS).toMatchObject({ maxBoxes: 2000, maxRasterPages: 300 });
    expect(BOX_PADDING).toBe(1);

    const clamped = clampBoxes([{ page: 0, left: 10, top: 20, width: 100, height: 18 }], [{ width: 595, height: 842 }]);
    expect(clamped).toHaveLength(1);
    const px = boxPixelRects(clamped, { width: 595, height: 842 }, 1190, 1684);
    expect(px[0]).toEqual({ x: 18, y: 38, width: 204, height: 40 });
    expect(pagesToRasterise(clamped, 3, false)).toEqual([0]);
    expect(pagesToRasterise(clamped, 3, true)).toEqual([0, 1, 2]);
    expect("Contact ada@example.com".match(searchPattern({ kind: "email", term: "", matchCase: false })!)).toEqual(["ada@example.com"]);

    const twoPage = await imagesToPdf(
      [
        { data: TINY_PNG, type: "png" },
        { data: TINY_PNG, type: "png" },
      ],
      { pageSize: "a4" },
    );
    const withMeta = await setPdfMetadata(twoPage, { title: "Confidential Title", author: "Secret Author" });

    const rasters = new Map([[0, { image: TINY_PNG, kind: "png" as const, widthPt: 595.28, heightPt: 841.89 }]]);
    const redacted = await assembleRedacted(withMeta, rasters);
    const info = await getPdfInfo(redacted);
    expect(info.pageCount).toBe(2);
    expect(info.title).toBeUndefined();
    expect(info.author).toBeUndefined();
  });

  it("verifies Guide 4 (Remove location data): lossless EXIF stripping with optional ICC profile retention", () => {
    const sample = makeJpegWithExifAndIcc();

    const keepIcc = stripImageMetadata(sample, { keepColorProfile: true });
    expect(keepIcc.kind).toBe("jpeg");
    expect(keepIcc.removed.map((r) => r.name)).toEqual(["EXIF"]);
    expect(new TextDecoder("latin1").decode(keepIcc.data)).not.toContain("GPS-DATA");
    expect(new TextDecoder("latin1").decode(keepIcc.data)).toContain("ICC_PROFILE");

    const dropIcc = stripImageMetadata(sample, { keepColorProfile: false });
    expect(dropIcc.removed.map((r) => r.name)).toEqual(["EXIF", "ICC profile"]);
    expect(new TextDecoder("latin1").decode(dropIcc.data)).not.toContain("ICC_PROFILE");
  });
});
