import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFRawStream, PDFRef } from "pdf-lib";
import {
  COMPRESS_LIMITS,
  COMPRESS_PRESETS,
  CompressCancelled,
  TARGET_PRESETS,
  analyzePdf,
  assessPhotographic,
  checkFileSize,
  checkPageCount,
  compressPdfImages,
  createImagePdfBuilder,
  effectiveMaxImageDpi,
  matchPreset,
  pickSmaller,
  planImage,
  planRaster,
  readJpegInfo,
  scanContent,
  searchPdfUnderTarget,
  stripJpegExif,
  summarizeSkips,
  validateSettings,
  validateTargetBytes,
  type ImageJob,
  type PdfImage,
  type Recompress,
} from "../src/pdf-compress";

const fixture = (name: string) => new Uint8Array(readFileSync(join(import.meta.dirname, "fixtures", "pdf", name)));
const SMALL_RGB = fixture("recompressed-rgb.jpg");
const SMALL_GRAY = fixture("recompressed-gray.jpg");
const BALANCED = COMPRESS_PRESETS.balanced;

/** Stands in for the browser: returns a small, real JPEG of the right colour kind and records the jobs it was given. */
function fakeCodec() {
  const jobs: ImageJob[] = [];
  const recompress: Recompress = async (job) => {
    jobs.push(job);
    return job.components === 1 ? { data: SMALL_GRAY, width: 250, height: 188, components: 1 } : { data: SMALL_RGB, width: 250, height: 188, components: 3 };
  };
  return { jobs, recompress };
}

describe("readJpegInfo", () => {
  it("reads size and colour channels", () => {
    expect(readJpegInfo(SMALL_RGB)).toEqual({ width: 250, height: 188, components: 3, progressive: false });
    expect(readJpegInfo(SMALL_GRAY)?.components).toBe(1);
  });

  it("returns null for anything that is not a JPEG with a frame header", () => {
    expect(readJpegInfo(new Uint8Array([1, 2, 3, 4, 5]))).toBeNull();
    expect(readJpegInfo(SMALL_RGB.subarray(0, 8))).toBeNull();
    expect(readJpegInfo(new Uint8Array())).toBeNull();
  });
});

describe("stripJpegExif", () => {
  /** Inserts an APP1 segment holding an EXIF orientation of 6 right after the start-of-image marker. */
  function withExif(jpeg: Uint8Array): Uint8Array {
    const body = new Uint8Array([...new TextEncoder().encode("Exif\0\0"), 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
    return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body, ...jpeg.subarray(2)]);
  }

  it("removes the EXIF segment and leaves a valid, identical picture", () => {
    const tagged = withExif(SMALL_RGB);
    expect(tagged.length).toBeGreaterThan(SMALL_RGB.length);
    const stripped = stripJpegExif(tagged);
    expect(Array.from(stripped)).toEqual(Array.from(SMALL_RGB));
    expect(readJpegInfo(stripped)).toEqual(readJpegInfo(SMALL_RGB));
  });

  it("returns the same bytes when there is no EXIF, and ignores data that is not a JPEG", () => {
    expect(stripJpegExif(SMALL_RGB)).toBe(SMALL_RGB);
    const text = new Uint8Array([1, 2, 3, 4, 5]);
    expect(stripJpegExif(text)).toBe(text);
  });

  it("does not trust a segment length that runs past the end", () => {
    const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2, 3]);
    expect(stripJpegExif(broken)).toBe(broken);
  });
});

describe("scanContent", () => {
  const seen = (text: string) => {
    const calls: { name: string; ctm: number[] }[] = [];
    const complete = scanContent(text, [1, 0, 0, 1, 0, 0], { onDo: (name, ctm) => calls.push({ name, ctm: [...ctm] }) });
    return { calls, complete };
  };

  it("applies cm inside q/Q and restores afterwards", () => {
    const { calls } = seen("q 200 0 0 100 10 20 cm /Im1 Do Q /Im2 Do");
    expect(calls).toEqual([
      { name: "Im1", ctm: [200, 0, 0, 100, 10, 20] },
      { name: "Im2", ctm: [1, 0, 0, 1, 0, 0] },
    ]);
  });

  it("multiplies nested matrices in PDF order", () => {
    const { calls } = seen("q 2 0 0 2 0 0 cm 100 0 0 50 5 5 cm /Im Do Q");
    expect(calls[0]?.ctm).toEqual([200, 0, 0, 100, 10, 10]);
  });

  it("is not fooled by strings, comments, dictionaries and text operators", () => {
    const { calls, complete } = seen("BT (a Do b) Tj /F1 12 Tf [(x) -20 (/Fake Do)] TJ ET % /Hidden Do\n<< /K (Do) >> BDC /Real Do");
    expect(complete).toBe(true);
    expect(calls.map((c) => c.name)).toEqual(["Real"]);
  });

  it("skips inline image data, even when it looks like operators", () => {
    const { calls, complete } = seen("q 10 0 0 10 0 0 cm BI /W 1 /H 1 /BPC 8 /CS /G ID q Q /Fake Do\nEI Q /After Do");
    expect(complete).toBe(true);
    expect(calls.map((c) => c.name)).toEqual(["After"]);
  });

  it("reports an inline image that never ends", () => {
    expect(seen("BI /W 1 ID abc").complete).toBe(false);
  });
});

describe("analyzePdf", () => {
  it("finds the photos and how large each is drawn", async () => {
    const analysis = await analyzePdf(fixture("photo-heavy.pdf"));
    expect(analysis.pageCount).toBe(3);
    expect(analysis.images).toHaveLength(2);
    expect(analysis.images.every((i) => i.kind === "jpeg" && i.recompress && i.components === 3 && i.width === 1000 && i.height === 750)).toBe(true);
    // One photo is drawn at 432 x 324 pt and, smaller, again on page 2: the larger placement wins.
    // The other is drawn at 432 x 243 pt and 540 x 405 pt.
    const widths = analysis.images.map((i) => Math.round(i.placed?.widthPt ?? 0)).sort();
    expect(widths).toEqual([432, 540]);
    expect(analysis.recompressibleBytes).toBe(analysis.imageBytes);
    expect(analysis.imageBytes / analysis.fileSize).toBeGreaterThan(0.9);
    expect(analysis.signed).toBe(false);
    expect(analysis.hasForms).toBe(false);
  });

  it("sorts mixed images into what can and cannot be recompressed", async () => {
    const { images } = await analyzePdf(fixture("mixed.pdf"));
    expect(images).toHaveLength(5);
    const byReason = (reason: string) => images.filter((i) => i.skipReason === reason);
    expect(images.filter((i) => i.recompress).map((i) => i.components).sort()).toEqual([1, 3]);
    expect(byReason("CMYK or a special colour space")).toHaveLength(1);
    expect(byReason("stored without loss (Flate or LZW)")).toHaveLength(1);
    expect(byReason("transparency mask")).toHaveLength(1);
    expect(images.find((i) => i.kind === "lossless")?.hasSoftMask).toBe(true);
  });

  it("summarizes what was skipped, biggest first", async () => {
    const skips = summarizeSkips(await analyzePdf(fixture("mixed.pdf")));
    expect(skips.map((s) => s.count)).toEqual(expect.arrayContaining([1, 1, 1]));
    expect([...skips].sort((a, b) => b.bytes - a.bytes)).toEqual(skips);
  });

  it("finds nothing to recompress in lossless-only and text-only files", async () => {
    const flate = await analyzePdf(fixture("flate-images.pdf"));
    expect(flate.images).toHaveLength(1);
    expect(flate.recompressibleBytes).toBe(0);
    const text = await analyzePdf(fixture("text-only.pdf"));
    expect(text.images).toEqual([]);
    expect(text.imageBytes).toBe(0);
  });

  it("measures a rotated placement by the length of its sides", async () => {
    const analysis = await analyzePdf(fixture("rotated-photo.pdf"));
    const placed = analysis.images[0]?.placed;
    expect(placed?.widthPt).toBeCloseTo(360, 3);
    expect(placed?.heightPt).toBeCloseTo(240, 3);
  });

  it("follows pictures drawn through a form XObject, with its scale", async () => {
    const doc = await PDFDocument.create();
    const [embedded] = await doc.embedPdf(fixture("photo-heavy.pdf"), [0]);
    const page = doc.addPage([612, 792]);
    page.drawPage(embedded as NonNullable<typeof embedded>, { x: 0, y: 0, xScale: 0.5, yScale: 0.5 });
    const analysis = await analyzePdf(await doc.save());
    const placed = analysis.images[0]?.placed;
    expect(placed?.widthPt).toBeCloseTo(216, 1);
    expect(placed?.heightPt).toBeCloseTo(162, 1);
  });

  it("flags pictures that sit under a digital signature", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    const field = doc.context.obj({ FT: "Sig", T: "Signature1", V: doc.context.obj({ Type: "Sig", Filter: "Adobe.PPKLite" }) });
    doc.context.register(field);
    expect((await analyzePdf(await doc.save())).signed).toBe(true);
  });

  it("tells the user a password is needed", async () => {
    await expect(analyzePdf(fixture("encrypted.pdf"))).rejects.toThrow(/password-protected/);
  });

  it("explains a damaged or non-PDF file", async () => {
    await expect(analyzePdf(fixture("corrupt.pdf"))).rejects.toThrow(/could not be read/);
    await expect(analyzePdf(new Uint8Array([1, 2, 3, 4, 5, 6]))).rejects.toThrow(/could not be read/);
  });
});

describe("planImage", () => {
  const image = (placed?: PdfImage["placed"]): PdfImage => ({ key: "1 0", width: 1000, height: 750, bytes: 1, kind: "jpeg", recompress: true, components: 3, hasSoftMask: false, placed });

  it("scales an image down to the maximum resolution for its placed size", () => {
    // 1000 px over 6 inches is 166.7 dpi.
    expect(planImage(image({ widthPt: 432, heightPt: 324 }), { quality: 70, maxDpi: 100 })).toEqual({ targetWidth: 600, targetHeight: 450, quality: 0.7 });
    expect(planImage(image({ widthPt: 432, heightPt: 324 }), { quality: 70, maxDpi: 150 })).toMatchObject({ targetWidth: 900, targetHeight: 675 });
  });

  it("never enlarges, and ignores a trivial reduction", () => {
    expect(planImage(image({ widthPt: 432, heightPt: 324 }), { quality: 70, maxDpi: 300 })).toMatchObject({ targetWidth: 1000, targetHeight: 750 });
    expect(planImage(image({ widthPt: 432, heightPt: 324 }), { quality: 70, maxDpi: 165 })).toMatchObject({ targetWidth: 1000 });
  });

  it("only changes quality when the placement is unknown", () => {
    expect(planImage(image(), { quality: 60, maxDpi: 50 })).toEqual({ targetWidth: 1000, targetHeight: 750, quality: 0.6 });
  });
});

describe("compressPdfImages", () => {
  it("replaces the photos, keeps everything else and returns a smaller file", async () => {
    const original = fixture("photo-heavy.pdf");
    const codec = fakeCodec();
    const result = await compressPdfImages(original, BALANCED, codec.recompress);
    expect(result.data).not.toBeNull();
    expect(result.data!.length).toBeLessThan(original.length / 4);
    expect(result.outcome).toMatchObject({ smaller: true, before: original.length, after: result.data!.length });
    expect(result.report).toMatchObject({ images: 2, recompressed: 2, keptOriginal: 0, unreadable: 0, skipped: 0 });
    expect(result.report.imageBytesAfter).toBeLessThan(result.report.imageBytesBefore);

    const doc = await PDFDocument.load(result.data!);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getTitle()).toBe("Photo heavy fixture");
    expect(doc.getAuthor()).toBe("Toolwright tests");
    const after = await analyzePdf(result.data!);
    expect(after.images.map((i) => [i.width, i.height, i.kind, i.components])).toEqual([
      [250, 188, "jpeg", 3],
      [250, 188, "jpeg", 3],
    ]);
  });

  it("asks for each picture at the size the settings allow", async () => {
    const codec = fakeCodec();
    await compressPdfImages(fixture("photo-heavy.pdf"), { quality: 60, maxDpi: 100 }, codec.recompress);
    const targets = codec.jobs.map((j) => [j.targetWidth, j.targetHeight, j.quality]).sort();
    // 1000 px at 7.5 in is 133 dpi, at 6 in is 167 dpi.
    expect(targets).toEqual([
      [600, 450, 0.6],
      [750, 563, 0.6],
    ]);
  });

  it("keeps gray photos gray and records the new colour space", async () => {
    const result = await compressPdfImages(fixture("mixed.pdf"), BALANCED, fakeCodec().recompress);
    const after = await analyzePdf(result.data ?? fixture("mixed.pdf"));
    expect(after.images.filter((i) => i.recompress).map((i) => [i.width, i.components]).sort()).toEqual([
      [250, 1],
      [250, 3],
    ]);
    expect(result.report).toMatchObject({ recompressed: 2, skipped: 3 });
  });

  it("keeps a photo's soft mask attached", async () => {
    const doc = await PDFDocument.create();
    const photo = await doc.embedJpg(SMALL_RGB);
    doc.addPage([300, 300]).drawImage(photo, { x: 10, y: 10, width: 100, height: 75 });
    const reloaded = await PDFDocument.load(await doc.save());
    const jpegStream = reloaded.context.enumerateIndirectObjects().map(([, o]) => o).find((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of("Filter")) === PDFName.of("DCTDecode"))!;
    const mask = reloaded.context.stream(new Uint8Array(40 * 30).fill(128), { Type: "XObject", Subtype: "Image", Width: 40, Height: 30, ColorSpace: "DeviceGray", BitsPerComponent: 8 });
    jpegStream.dict.set(PDFName.of("SMask"), reloaded.context.register(mask));
    const withMask = await reloaded.save();

    // 250 px drawn 100 pt wide is 180 dpi, above the 100 dpi limit, so the picture is replaced and the mask must stay attached.
    const result = await compressPdfImages(withMask, { quality: 40, maxDpi: 100 }, async () => ({ data: SMALL_GRAY, width: 120, height: 90, components: 1 }));
    expect(result.report.recompressed).toBe(1);
    const bytes = result.data ?? withMask;
    const after = await PDFDocument.load(bytes);
    const photoAfter = after.context.enumerateIndirectObjects().map(([, o]) => o).find((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of("Filter")) === PDFName.of("DCTDecode"))!;
    expect(photoAfter.dict.get(PDFName.of("SMask"))).toBeInstanceOf(PDFRef);
    expect(photoAfter.dict.get(PDFName.of("ColorSpace"))).toBe(PDFName.of("DeviceGray"));
    const analysis = await analyzePdf(bytes);
    expect(photoAfter.dict.get(PDFName.of("Width"))?.toString()).toBe("120");
    expect(analysis.images.find((i) => i.hasSoftMask)?.recompress).toBe(true);
    expect(analysis.images.find((i) => i.kind === "mask")?.recompress).toBe(false);
  });

  it("leaves a rotated page rotated", async () => {
    const result = await compressPdfImages(fixture("rotated-photo.pdf"), BALANCED, fakeCodec().recompress);
    const doc = await PDFDocument.load(result.data!);
    expect(doc.getPage(0).getRotation().angle).toBe(90);
  });

  it("keeps the original image when the new one is not at least 10% smaller", async () => {
    const original = fixture("photo-heavy.pdf");
    // Hand back the very same bytes: no saving at all.
    const result = await compressPdfImages(original, BALANCED, async (job) => ({ data: job.data, width: job.width, height: job.height, components: job.components }));
    expect(result.report).toMatchObject({ recompressed: 0, keptOriginal: 2 });
    expect((await analyzePdf(result.data ?? original)).images.map((i) => i.width)).toEqual([1000, 1000]);
  });

  it("counts images the browser could not read and keeps them", async () => {
    let calls = 0;
    const result = await compressPdfImages(fixture("photo-heavy.pdf"), BALANCED, async (job) => {
      if (++calls === 1) throw new Error("decode failed");
      return { data: SMALL_RGB, width: 250, height: 188, components: job.components };
    });
    expect(result.report).toMatchObject({ recompressed: 1, unreadable: 1 });
    const second = await compressPdfImages(fixture("photo-heavy.pdf"), BALANCED, async () => null);
    expect(second.report).toMatchObject({ recompressed: 0, unreadable: 2 });
  });

  it("never returns a file that is not smaller", async () => {
    const text = fixture("text-only.pdf");
    const result = await compressPdfImages(text, BALANCED, fakeCodec().recompress);
    expect(result.report).toMatchObject({ images: 0, recompressed: 0 });
    if (result.data) expect(result.data.length).toBeLessThan(text.length);
    else expect(result.outcome.smaller).toBe(false);
    expect(result.outcome.before).toBe(text.length);
  });

  it("returns null when nothing could be saved", async () => {
    const original = fixture("photo-heavy.pdf");
    const result = await compressPdfImages(original, BALANCED, async () => null);
    expect(result.data === null || result.data.length < original.length).toBe(true);
    if (result.data === null) expect(result.outcome).toMatchObject({ smaller: false, savedBytes: expect.any(Number) });
  });

  it("reports progress and can be cancelled", async () => {
    const progress: number[] = [];
    await compressPdfImages(fixture("photo-heavy.pdf"), BALANCED, fakeCodec().recompress, { onProgress: (p) => progress.push(p.done) });
    expect(progress).toEqual([0, 1, 2]);

    const controller = new AbortController();
    controller.abort();
    await expect(compressPdfImages(fixture("photo-heavy.pdf"), BALANCED, fakeCodec().recompress, { signal: controller.signal })).rejects.toBeInstanceOf(CompressCancelled);
  });

  it("refuses settings outside the allowed range", async () => {
    await expect(compressPdfImages(fixture("photo-heavy.pdf"), { quality: 10, maxDpi: 150 }, fakeCodec().recompress)).rejects.toThrow(/quality/);
    await expect(compressPdfImages(fixture("photo-heavy.pdf"), { quality: 70, maxDpi: 5000 }, fakeCodec().recompress)).rejects.toThrow(/resolution/);
  });

  it("explains encrypted and damaged files", async () => {
    await expect(compressPdfImages(fixture("encrypted.pdf"), BALANCED, fakeCodec().recompress)).rejects.toThrow(/password-protected/);
    await expect(compressPdfImages(fixture("corrupt.pdf"), BALANCED, fakeCodec().recompress)).rejects.toThrow(/could not be read/);
  });
});

describe("settings and limits", () => {
  it("knows the presets", () => {
    expect(matchPreset(COMPRESS_PRESETS.balanced)).toBe("balanced");
    expect(matchPreset({ quality: 73, maxDpi: 150 })).toBeNull();
    expect(validateSettings({ quality: 70.4, maxDpi: 149.6 })).toEqual({ quality: 70, maxDpi: 150 });
    expect(() => validateSettings({ quality: Number.NaN, maxDpi: 150 })).toThrow();
  });

  it("refuses files that are too large before reading them, and warns on big ones", () => {
    expect(checkFileSize(10 * 1024 * 1024)).toEqual({});
    expect(checkFileSize(COMPRESS_LIMITS.warnBytes).warn).toMatch(/Keep this tab open/);
    expect(checkFileSize(COMPRESS_LIMITS.maxBytes + 1).refuse).toMatch(/up to 200 MB.*Split PDF/);
  });

  it("limits the number of pages drawn by Smallest file only", () => {
    expect(checkPageCount(1001, "smallest").refuse).toMatch(/limited to 1000/);
    expect(checkPageCount(1001, "keep-text").refuse).toBeUndefined();
    expect(checkPageCount(250, "keep-text").warn).toMatch(/250 pages/);
    expect(checkPageCount(20, "smallest")).toEqual({});
  });

  it("only offers a result that is really smaller", () => {
    expect(pickSmaller(1000, 900)).toMatchObject({ smaller: true, savedBytes: 100, savedFraction: 0.1 });
    expect(pickSmaller(1000, 1000).smaller).toBe(false);
    expect(pickSmaller(1000, 1100)).toMatchObject({ smaller: false, savedBytes: -100 });
    expect(pickSmaller(1000, 950, 0.1).smaller).toBe(false);
    expect(pickSmaller(1000, 900, 0.1).smaller).toBe(true);
    expect(pickSmaller(0, 0).smaller).toBe(false);
  });
});

describe("Smallest file helpers", () => {
  it("sizes a page and swaps width and height for sideways pages", () => {
    const upright = planRaster([0, 0, 612, 792], 0, 144, COMPRESS_LIMITS.maxPagePixels);
    expect(upright).toMatchObject({ widthPt: 612, heightPt: 792, scale: 2, pixelWidth: 1224, pixelHeight: 1584, capped: false });
    expect(planRaster([0, 0, 612, 792], 90, 144)).toMatchObject({ widthPt: 792, heightPt: 612, pixelWidth: 1584, pixelHeight: 1224 });
    expect(planRaster([0, 0, 612, 792], 270, 72)).toMatchObject({ widthPt: 792, heightPt: 612 });
    expect(planRaster([0, 0, 612, 792], -90, 72)).toMatchObject({ widthPt: 792 });
    expect(planRaster([0, 0, 612, 792], 180, 72)).toMatchObject({ widthPt: 612 });
  });

  it("handles a view box that does not start at the origin", () => {
    expect(planRaster([100, 200, 400, 500], 0, 72)).toMatchObject({ widthPt: 300, heightPt: 300 });
  });

  it("lowers the resolution for a huge page and says so", () => {
    const poster = planRaster([0, 0, 3370, 4768], 0, 300); // A0 at 300 dpi would be about 280 megapixels
    expect(poster.capped).toBe(true);
    expect(poster.pixelWidth * poster.pixelHeight).toBeLessThanOrEqual(COMPRESS_LIMITS.maxPagePixels * 1.001);
    expect(poster.scale).toBeLessThan(300 / 72);
  });

  it("rejects a page without size", () => {
    expect(() => planRaster([0, 0, 0, 100], 0, 72)).toThrow(/no size/);
  });

  it("builds a PDF of full-page pictures", async () => {
    const builder = await createImagePdfBuilder();
    await builder.addPage(SMALL_RGB, 612, 792);
    await builder.addPage(SMALL_RGB, 792, 612);
    const bytes = await builder.finish({ title: "Scan", author: "Me" });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPages().map((p) => [p.getWidth(), p.getHeight(), p.getRotation().angle])).toEqual([
      [612, 792, 0],
      [792, 612, 0],
    ]);
    expect(doc.getTitle()).toBe("Scan");
    expect((await analyzePdf(bytes)).images).toHaveLength(2);
  });

  it("will not build an empty file or take a picture it cannot read", async () => {
    await expect((await createImagePdfBuilder()).finish()).rejects.toThrow(/no pages/);
    await expect((await createImagePdfBuilder()).addPage(new Uint8Array([1, 2, 3]), 10, 10)).rejects.toThrow(/could not be saved/);
  });
});

describe("assessPhotographic", () => {
  it("identifies uniform/solid color buffers as non-photographic", () => {
    const pixels = new Uint8ClampedArray(100 * 100 * 4);
    // Fill white
    pixels.fill(255);
    const result = assessPhotographic(pixels, 100, 100);
    expect(result.isPhoto).toBe(false);
    expect(result.entropy).toBe(0);
    expect(result.flatTransitionRatio).toBe(1);
  });

  it("identifies high-contrast line art / text document as non-photographic", () => {
    const pixels = new Uint8ClampedArray(100 * 100 * 4);
    // Fill white background with occasional black lines (10% black)
    pixels.fill(255);
    for (let i = 0; i < pixels.length; i += 40) {
      pixels[i] = 0;
      pixels[i + 1] = 0;
      pixels[i + 2] = 0;
      pixels[i + 3] = 255;
    }
    const result = assessPhotographic(pixels, 100, 100);
    expect(result.isPhoto).toBe(false);
    expect(result.entropy).toBeLessThan(3.0);
  });

  it("identifies noisy/diverse photograph-like content as photographic", () => {
    const width = 100;
    const height = 100;
    const pixels = new Uint8ClampedArray(width * height * 4);
    // Simulated natural photo gradient with high local color variance and texture
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const noise = ((x * 37 + y * 59) % 50) - 25;
        pixels[idx] = Math.min(255, Math.max(0, x * 2 + noise)); // R
        pixels[idx + 1] = Math.min(255, Math.max(0, y * 2 + noise)); // G
        pixels[idx + 2] = Math.min(255, Math.max(0, ((x + y) * 1.5) + noise)); // B
        pixels[idx + 3] = 255;
      }
    }
    const result = assessPhotographic(pixels, width, height);
    expect(result.isPhoto).toBe(true);
    expect(result.entropy).toBeGreaterThan(5.0);
    expect(result.uniqueColorRatio).toBeGreaterThan(0.1);
  });
});

describe("validateTargetBytes and TARGET_PRESETS", () => {
  it("exposes standard presets and converts KB and MB cleanly", () => {
    expect(TARGET_PRESETS.map((p) => p.label)).toEqual(["200 KB", "500 KB", "1 MB", "2 MB"]);
    expect(validateTargetBytes(500, "KB")).toBe(500 * 1024);
    expect(validateTargetBytes(1.5, "MB")).toBe(Math.round(1.5 * 1024 * 1024));
  });

  it("rejects empty, zero, negative, too-small and oversized targets", () => {
    expect(() => validateTargetBytes(NaN, "KB")).toThrow(/at least 1 KB/);
    expect(() => validateTargetBytes(0, "KB")).toThrow(/at least 1 KB/);
    expect(() => validateTargetBytes(-10, "KB")).toThrow(/at least 1 KB/);
    expect(() => validateTargetBytes(0.5, "KB")).toThrow(/at least 1 KB/);
    expect(() => validateTargetBytes(250, "MB")).toThrow(/up to 200 MB/);
  });
});

describe("searchPdfUnderTarget", () => {
  it("bisects JPEG quality at the starting resolution and picks the highest quality that fits", async () => {
    const target = 500 * 1024;
    const seen: { quality: number; maxDpi: number }[] = [];
    // Size scales linearly with quality: q=75 -> 495 KB (fits), q=80 -> 520 KB (over)
    const result = await searchPdfUnderTarget(target, async (settings) => {
      seen.push(settings);
      const size = Math.round(120_000 + settings.quality * 5_000 * (settings.maxDpi / 300));
      return { size, tag: `${settings.quality}@${settings.maxDpi}` };
    });

    expect(result.hit).toBe(true);
    expect(result.rounds).toBe(0);
    expect(result.best).not.toBeNull();
    expect(result.best!.size).toBeLessThanOrEqual(target);
    expect(result.best!.settings.maxDpi).toBe(300);
    expect(result.best!.settings.quality).toBeGreaterThanOrEqual(74);
    expect(result.best!.settings.quality).toBeLessThanOrEqual(78);
    expect(result.attempts).toBe(seen.length);
  });

  it("steps resolution down when no quality fits at the starting DPI", async () => {
    const target = 300 * 1024;
    const dpis: number[] = [];
    // Size scales with pixel area (maxDpi^2) and quality; at 300 DPI even q=30 is > 700 KB
    const result = await searchPdfUnderTarget(target, async (settings) => {
      dpis.push(settings.maxDpi);
      const area = (settings.maxDpi / 300) ** 2;
      const size = Math.round(50_000 + area * (400_000 + settings.quality * 12_000));
      return { size };
    });

    expect(result.hit).toBe(true);
    expect(result.rounds).toBeGreaterThanOrEqual(1);
    expect(result.best).not.toBeNull();
    expect(result.best!.size).toBeLessThanOrEqual(target);
    expect(result.best!.settings.maxDpi).toBeLessThan(300);
    expect(new Set(dpis).size).toBeGreaterThanOrEqual(2);
  });

  it("reports an impossible target honestly with the smallest candidate found and caps rounds", async () => {
    const target = 100 * 1024;
    // Fixed overhead of 400 KB (fonts/text) exceeds target at every quality and DPI
    const result = await searchPdfUnderTarget(target, async (settings) => {
      const size = 400_000 + Math.round(settings.quality * settings.maxDpi);
      return { size };
    }, { maxRounds: 3, maxAttempts: 12 });

    expect(result.hit).toBe(false);
    expect(result.best).not.toBeNull();
    expect(result.best!.size).toBeGreaterThan(target);
    expect(result.attempts).toBeLessThanOrEqual(12);
    expect(result.rounds).toBeLessThanOrEqual(3);
  });

  it("cancels before starting and mid-search when the AbortSignal fires", async () => {
    const preAborted = new AbortController();
    preAborted.abort();
    await expect(
      searchPdfUnderTarget(500 * 1024, async () => ({ size: 100_000 }), { signal: preAborted.signal }),
    ).rejects.toThrow(CompressCancelled);

    const mid = new AbortController();
    let calls = 0;
    await expect(
      searchPdfUnderTarget(
        500 * 1024,
        async () => {
          calls++;
          if (calls === 2) mid.abort();
          return { size: 900_000 };
        },
        { signal: mid.signal },
      ),
    ).rejects.toThrow(CompressCancelled);
    expect(calls).toBe(2);
  });

  it("rejects invalid target sizes", async () => {
    await expect(searchPdfUnderTarget(0, async () => ({ size: 1000 }))).rejects.toThrow(/at least 1 KB/);
    await expect(searchPdfUnderTarget(500, async () => ({ size: 1000 }))).rejects.toThrow(/at least 1 KB/);
  });

  it("caps starting DPI to the actual placed resolution of recompressible images", () => {
    const dpi = effectiveMaxImageDpi({
      fileSize: 2_000_000,
      pageCount: 2,
      imageBytes: 1_900_000,
      recompressibleBytes: 1_900_000,
      signed: false,
      hasForms: false,
      images: [
        { key: "1 0", width: 900, height: 1200, bytes: 950_000, kind: "jpeg", recompress: true, hasSoftMask: false, placed: { widthPt: 595, heightPt: 842 } },
      ],
    });
    expect(dpi).toBe(109);
  });
});
