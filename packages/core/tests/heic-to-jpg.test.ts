import { describe, expect, it } from "vitest";
import {
  HEIC_LIMITS,
  HeicFormatError,
  buildHeicOutputName,
  embedExifIntoJpeg,
  embedExifIntoPng,
  extractHeicExifTiff,
  inspectHeicContainer,
  normalizeHeicOptions,
  resetExifOrientationInTiff,
} from "../src/heic-to-jpg";
import { stripImageMetadata } from "../src/image-meta";

/**
 * Generated 468-byte synthetic 64x48 solid-green (#2e7d32) HEVC HEIC image with an embedded
 * synthetic EXIF item (`Make = "Toolwright"`, `Orientation = 6`). Contains no real photo or
 * personal data.
 */
const SYNTHETIC_HEIC_B64 =
  "AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWljAAABZ21ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAADnBpdG0AAAAAAAEAAAAsaWxvYwAAAABEAAACAAEAAAABAAABhwAAABgAAgAAAAEAAAGfAAAANQAAADhpaW5mAAAAAAACAAAAFWluZmUCAAAAAAEAAGh2YzEAAAAAFWluZmUCAAAAAAIAAEV4aWYAAAAAGmlyZWYAAAAAAAAADmNkc2MAAgABAAEAAACuaXBycAAAAJFpcGNvAAAAFGlzcGUAAAAAAAAAQAAAADAAAAB1aHZjQwEBYAAAAJAAAAAAAB7wAPz9+PgAAA8DIAABABhAAQwB//8BYAAAAwCQAAADAAADAB6VmAkhAAEAKUIBAQFgAAADAJAAAAMAAAMAHqAggxZZWa5MrwFoCAAAAwAIAAADAMhAIgABAAZEAcFz0IkAAAAVaXBtYQAAAAAAAAABAAECAYIAAABVbWRhdAAAABQoAa8dgPAOCP/XmPygj4/NOLtKeAAAAABJSSoACAAAAAIADwECAAsAAAAmAAAAEgEDAAEAAAAGAAAAAAAAAFRvb2x3cmlnaHQA";

function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(Buffer.from(b64, "base64"));
}

// Minimal valid 1x1 JPEG (SOI + APP0 + SOS + EOI) sufficient for JPEG APP1 insertion/strip round-trip.
function minimalJpeg(): Uint8Array {
  return Uint8Array.from([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x00, // SOS
    0xff, 0xd9, // EOI
  ]);
}

// Minimal valid PNG structure (signature + IHDR + IDAT + IEND) for eXIf chunk insertion/strip round-trip.
function minimalPng(): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const ihdr = [
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00,
    0x90, 0x77, 0x53, 0xde,
  ];
  const idat = [0x00, 0x00, 0x00, 0x00, 0x49, 0x44, 0x41, 0x54, 0x35, 0xaf, 0x06, 0x1e];
  const iend = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
  return Uint8Array.from([...sig, ...ihdr, ...idat, ...iend]);
}

describe("heic-to-jpg core", () => {
  it("normalizes options with safe defaults and clamped quality", () => {
    expect(normalizeHeicOptions()).toEqual({ format: "jpeg", quality: 0.9, keepMetadata: false });
    expect(normalizeHeicOptions({ format: "png", quality: 5, keepMetadata: true })).toEqual({
      format: "png",
      quality: 1,
      keepMetadata: true,
    });
    expect(normalizeHeicOptions({ format: "jpeg", quality: -1 })).toEqual({
      format: "jpeg",
      quality: 0.1,
      keepMetadata: false,
    });
  });

  it("inspects a valid synthetic HEIC container", () => {
    const heic = fromBase64(SYNTHETIC_HEIC_B64);
    const info = inspectHeicContainer(heic, "sample.heic");
    expect(info.majorBrand).toBe("heic");
    expect(info.compatibleBrands).toContain("mif1");
    expect(info.isSequence).toBe(false);
  });

  it("rejects empty, oversized, truncated and non-HEIC files with clear messages", () => {
    expect(() => inspectHeicContainer(new Uint8Array(0), "empty.heic")).toThrow(/empty/i);
    expect(() => inspectHeicContainer(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "photo.jpg")).toThrow(/already a JPEG/i);
    expect(() => inspectHeicContainer(minimalPng(), "logo.png")).toThrow(/PNG image/i);
    expect(() => inspectHeicContainer(new TextEncoder().encode("%PDF-1.7\n1 0 obj\n"), "doc.pdf")).toThrow(/PDF/i);
    expect(() => inspectHeicContainer(new Uint8Array([0, 0, 0, 12, 0x66, 0x74, 0x79, 0x70]), "tiny.heic")).toThrow(
      /too short/i,
    );

    // AVIF ftyp box gives a helpful redirect to Image Converter
    const avif = new Uint8Array([
      0, 0, 0, 20,
      0x66, 0x74, 0x79, 0x70, // ftyp
      0x61, 0x76, 0x69, 0x66, // avif
      0, 0, 0, 0,
      0x61, 0x76, 0x69, 0x66, // avif
    ]);
    expect(() => inspectHeicContainer(avif, "pic.avif")).toThrow(/AVIF/i);

    // Oversized check (uses a lightweight stub object with length > maxFileBytes via check? Use Uint8Array view check)
    const oversized = { length: HEIC_LIMITS.maxFileBytes + 1 } as unknown as Uint8Array;
    expect(() => inspectHeicContainer(oversized, "huge.heic")).toThrow(HeicFormatError);
  });

  it("extracts EXIF TIFF from a synthetic HEIC, resets Orientation to 1, and embeds into JPEG and PNG", () => {
    const heic = fromBase64(SYNTHETIC_HEIC_B64);
    const tiff = extractHeicExifTiff(heic);
    expect(tiff).not.toBeNull();
    expect(new TextDecoder("ascii").decode(tiff!)).toContain("Toolwright");

    // Verify original orientation tag in our fixture is 6, and reset turns it into 1
    const origView = new DataView(tiff!.buffer, tiff!.byteOffset, tiff!.byteLength);
    expect(origView.getUint16(30, true)).toBe(6);
    const reset = resetExifOrientationInTiff(tiff!);
    const resetView = new DataView(reset.buffer, reset.byteOffset, reset.byteLength);
    expect(resetView.getUint16(30, true)).toBe(1);

    // Embed into JPEG and cross-check with stripImageMetadata
    const jpegWithExif = embedExifIntoJpeg(minimalJpeg(), tiff!);
    expect(jpegWithExif.embedded).toBe(true);
    expect(new TextDecoder("latin1").decode(jpegWithExif.data)).toContain("Toolwright");
    const strippedJpeg = stripImageMetadata(jpegWithExif.data);
    expect(strippedJpeg.removed.some((r) => r.name === "EXIF")).toBe(true);
    expect(new TextDecoder("latin1").decode(strippedJpeg.data)).not.toContain("Toolwright");

    // Embed into PNG and cross-check with stripImageMetadata
    const pngWithExif = embedExifIntoPng(minimalPng(), tiff!);
    expect(pngWithExif.embedded).toBe(true);
    expect(new TextDecoder("latin1").decode(pngWithExif.data)).toContain("Toolwright");
    const strippedPng = stripImageMetadata(pngWithExif.data);
    expect(strippedPng.removed.some((r) => r.name === "eXIf")).toBe(true);
    expect(new TextDecoder("latin1").decode(strippedPng.data)).not.toContain("Toolwright");
  });

  it("handles hostile or overflowing iloc offsets safely without throwing", () => {
    const heic = fromBase64(SYNTHETIC_HEIC_B64);
    // Corrupt the iloc length/offset bytes inside meta to point far past EOF
    const corrupted = new Uint8Array(heic);
    const ilocIdx = Buffer.from(corrupted).indexOf("iloc");
    expect(ilocIdx).toBeGreaterThan(0);
    // Overwrite item 2's offset/length near the end of iloc with 0x7fffffff
    corrupted[ilocIdx + 36] = 0x7f;
    corrupted[ilocIdx + 37] = 0xff;
    expect(extractHeicExifTiff(corrupted)).toBeNull();
  });

  it("refuses to embed EXIF > 64 KB into JPEG cleanly without corrupting output", () => {
    const bigTiff = new Uint8Array(70_000);
    bigTiff.set([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00], 0);
    const jpeg = minimalJpeg();
    const res = embedExifIntoJpeg(jpeg, bigTiff);
    expect(res.embedded).toBe(false);
    expect(res.data).toBe(jpeg);
    expect(res.reason).toMatch(/64 KB/i);
  });

  it("builds clean, deduplicated output filenames", () => {
    const used = new Set<string>();
    expect(buildHeicOutputName("IMG_0123.HEIC", "jpeg", used)).toBe("IMG_0123.jpg");
    expect(buildHeicOutputName("IMG_0123.heic", "jpeg", used)).toBe("IMG_0123-2.jpg");
    expect(buildHeicOutputName("vacation.heif", "png", used)).toBe("vacation.png");
    expect(buildHeicOutputName("../evil/shot.HIF", "jpeg", used)).toBe("shot.jpg");
  });
});
