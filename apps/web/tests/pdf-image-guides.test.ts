// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getPdfInfo, imagesToPdf, setPdfMetadata } from "@toolwright/core/pdf";
import { displaySize, pagesFromSpec, readPageGeometry, signPdf } from "@toolwright/core/pdf-sign";
import { encryptPdf, readPdfSecurity } from "@toolwright/core/pdf-crypto";
import { DPI_CHOICES, PAGE_IMAGE_FORMATS, PAGE_IMAGE_LIMITS, planPageImage } from "@toolwright/core/pdf-to-images";
import { BOX_PADDING, QUALITIES, REDACT_LIMITS, assembleRedacted, boxPixelRects, clampBoxes, pagesToRasterise, searchPattern } from "@toolwright/core/redact-pdf";
import { stripImageMetadata } from "@toolwright/core/image-meta";
import { getGuide, type Guide, type GuideBlock } from "../src/content/guides";

function guideOrThrow(slug: string): Guide {
  const guide = getGuide(slug);
  if (!guide) throw new Error(`Missing guide: ${slug}`);
  return guide;
}

function guideText(guide: Guide): string {
  const parts: string[] = [guide.seoTitle, guide.h1, guide.seoDescription, guide.answer];
  for (const section of guide.sections) {
    parts.push(section.heading);
    for (const block of section.blocks) {
      if (block.type === "p" || block.type === "tool") parts.push(block.text);
      else if (block.type === "ul" || block.type === "ol") parts.push(...block.items);
      else if (block.type === "table") {
        parts.push(block.caption, ...block.head, ...block.rows.flat());
      }
    }
  }
  for (const f of guide.faq) parts.push(f.question, f.answer);
  return parts.join("\n");
}

function guideTableByCaption(guide: Guide, caption: string): Extract<GuideBlock, { type: "table" }> {
  for (const section of guide.sections) {
    for (const block of section.blocks) {
      if (block.type === "table" && block.caption === caption) return block;
    }
  }
  throw new Error(`Missing table "${caption}" in guide ${guide.slug}`);
}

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
    const guide = guideOrThrow("sign-pdf-without-uploading");
    const text = guideText(guide);

    expect(pagesFromSpec("1, 3-4", 5)).toEqual([0, 2, 3]);
    expect(text).toContain("1, 3-4");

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
    expect(text).toContain(sec.method!);
  });

  it("verifies Guide 2 (PDF to JPG DPI table): exact A4 pixel sizes and limits", () => {
    const guide = guideOrThrow("pdf-to-jpg-which-dpi-to-pick");
    const text = guideText(guide);
    const table = guideTableByCaption(guide, "Exact A4 pixel sizes for each DPI setting in PDF to Images");

    expect([...DPI_CHOICES]).toEqual([72, 96, 150, 200, 300]);
    expect(text).toContain("72, 96, 150, 200 and 300 DPI");
    expect(PAGE_IMAGE_FORMATS.map((f) => f.id)).toEqual(["png", "jpeg", "webp"]);
    expect(text).toContain("PNG");
    expect(text).toContain("JPG");
    expect(text).toContain("WebP");
    expect(PAGE_IMAGE_LIMITS).toMatchObject({
      maxFileBytes: 300 * 1024 * 1024,
      maxPages: 1000,
      maxPagePixels: 16_000_000,
      maxTotalBytes: 800 * 1024 * 1024,
    });
    expect(text).toContain(`${PAGE_IMAGE_LIMITS.maxFileBytes / (1024 * 1024)} MB input`);
    expect(text).toContain(`${PAGE_IMAGE_LIMITS.maxPages.toLocaleString("en-US")} pages per run`);
    expect(text).toContain(`${PAGE_IMAGE_LIMITS.maxPagePixels / 1_000_000} million pixels`);
    expect(text).toContain(`${PAGE_IMAGE_LIMITS.maxTotalBytes / (1024 * 1024)} MB total output`);

    const a4: [number, number, number, number] = [0, 0, 595.28, 841.89];
    expect(text).toContain("595.28 by 841.89 points");
    const expected: Record<number, [number, number]> = {
      72: [595, 842],
      96: [794, 1123],
      150: [1240, 1754],
      200: [1654, 2339],
      300: [2480, 3508],
    };
    expect(table.rows).toHaveLength(DPI_CHOICES.length);
    for (const [index, dpi] of DPI_CHOICES.entries()) {
      const plan = planPageImage(a4, 0, dpi);
      expect([plan.pixelWidth, plan.pixelHeight], `${dpi} DPI`).toEqual(expected[dpi]);
      expect(plan.capped, `${dpi} DPI not capped on A4`).toBe(false);
      const row = table.rows[index]!;
      expect(row[0], `${dpi} DPI label`).toContain(`${dpi} DPI`);
      expect(row[1], `${dpi} DPI pixels`).toBe(
        `${plan.pixelWidth.toLocaleString("en-US")} × ${plan.pixelHeight.toLocaleString("en-US")} px`,
      );
      const megapixels = ((plan.pixelWidth * plan.pixelHeight) / 1_000_000).toFixed(2);
      expect(row[2], `${dpi} DPI megapixels`).toBe(`${megapixels} MP`);
    }

    // A1 poster at 300 DPI hits the 16M pixel cap and scales down automatically.
    const a1Poster = planPageImage([0, 0, 1683.78, 2383.94], 0, 300);
    expect(a1Poster.capped).toBe(true);
    expect(a1Poster.pixelWidth * a1Poster.pixelHeight).toBeLessThanOrEqual(PAGE_IMAGE_LIMITS.maxPagePixels + 10_000);
    expect(text).toContain("A1 poster at 300 DPI");
  });

  it("verifies Guide 3 (Redact PDF): presets, limits, pixel rounding and rebuilt page metadata stripping", async () => {
    const guide = guideOrThrow("how-to-redact-a-pdf-properly");
    const text = guideText(guide);
    const table = guideTableByCaption(guide, "Quality presets and limits verified in Redact PDF");

    expect(QUALITIES.smaller).toMatchObject({ dpi: 150, format: "jpeg", jpeg: 0.85 });
    expect(QUALITIES.balanced).toMatchObject({ dpi: 200, format: "jpeg", jpeg: 0.92 });
    expect(QUALITIES.sharpest).toMatchObject({ dpi: 300, format: "png" });
    expect(table.rows[0]?.slice(0, 2)).toEqual([
      "Smaller file",
      `${QUALITIES.smaller.dpi} DPI JPEG (quality ${QUALITIES.smaller.jpeg})`,
    ]);
    expect(table.rows[1]?.slice(0, 2)).toEqual([
      "Balanced",
      `${QUALITIES.balanced.dpi} DPI JPEG (quality ${QUALITIES.balanced.jpeg})`,
    ]);
    expect(table.rows[2]?.slice(0, 2)).toEqual([
      "Sharpest",
      `${QUALITIES.sharpest.dpi} DPI PNG (lossless)`,
    ]);

    expect(REDACT_LIMITS).toMatchObject({ maxBoxes: 2000, maxRasterPages: 300 });
    expect(BOX_PADDING).toBe(1);
    expect(text).toContain(`${REDACT_LIMITS.maxRasterPages} rasterised pages`);
    expect(text).toContain(`${REDACT_LIMITS.maxBoxes.toLocaleString("en-US")} boxes`);
    expect(text).toContain(`expanded by ${BOX_PADDING} point on each side`);

    const clamped = clampBoxes([{ page: 0, left: 10, top: 20, width: 100, height: 18 }], [{ width: 595, height: 842 }]);
    expect(clamped).toHaveLength(1);
    const px = boxPixelRects(clamped, { width: 595, height: 842 }, 1190, 1684);
    expect(px[0]).toEqual({ x: 18, y: 38, width: 204, height: 40 });
    expect(pagesToRasterise(clamped, 3, false)).toEqual([0]);
    expect(pagesToRasterise(clamped, 3, true)).toEqual([0, 1, 2]);
    expect(text).toContain("Turn every page into a picture");
    expect("Contact ada@example.com".match(searchPattern({ kind: "email", term: "", matchCase: false })!)).toEqual(["ada@example.com"]);
    expect(text).toContain("email addresses");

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
    expect(text).toContain("title, author");
  });

  it("verifies Guide 4 (Remove location data): lossless EXIF stripping with optional ICC profile retention", () => {
    const guide = guideOrThrow("remove-location-data-from-photos");
    const text = guideText(guide);
    const table = guideTableByCaption(guide, "What EXIF & Metadata Remover strips per format without re-encoding pixels");

    const sample = makeJpegWithExifAndIcc();

    const keepIcc = stripImageMetadata(sample, { keepColorProfile: true });
    expect(keepIcc.kind).toBe("jpeg");
    expect(keepIcc.removed.map((r) => r.name)).toEqual(["EXIF"]);
    expect(new TextDecoder("latin1").decode(keepIcc.data)).not.toContain("GPS-DATA");
    expect(new TextDecoder("latin1").decode(keepIcc.data)).toContain("ICC_PROFILE");

    const dropIcc = stripImageMetadata(sample, { keepColorProfile: false });
    expect(dropIcc.removed.map((r) => r.name)).toEqual(["EXIF", "ICC profile"]);
    expect(new TextDecoder("latin1").decode(dropIcc.data)).not.toContain("ICC_PROFILE");

    expect(text).toContain("Keep the embedded color profile");
    expect(table.rows[0]?.[0]).toBe("JPEG");
    expect(table.rows[0]?.[1]).toContain("EXIF");
    expect(table.rows[0]?.[2]).toContain("ICC profile (APP2)");
  });
});
