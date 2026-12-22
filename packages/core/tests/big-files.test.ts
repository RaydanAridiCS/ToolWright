import { describe, expect, it } from "vitest";
import { EXTRACT_PDF_IMAGES_LIMITS } from "../src/extract-pdf-images";
import {
  checkBatchCount,
  checkFileSize,
  checkImagePixels,
  checkOpenMemory,
  checkOpenSize,
  checkPhoneCanvas,
  FILE_LIMITS,
  formatMegabytes,
  isSmallDevice,
  PDF_PAGE_SIZES,
  PDF_SIZES,
} from "../src/file-limits";
import { isOutOfMemory, OUT_OF_MEMORY_MESSAGE } from "../src/out-of-memory";
import { COMPRESS_LIMITS } from "../src/pdf-compress";
import { PAGE_IMAGE_LIMITS } from "../src/pdf-to-images";
import { TEXT_LIMITS } from "../src/pdf-to-text";

const MB = 1024 * 1024;
const DESKTOP = { memoryGB: 16, coarsePointer: false };

describe("PDF sizes", () => {
  it("are the same in every PDF tool", () => {
    for (const max of [
      FILE_LIMITS.pdf.maxBytes,
      COMPRESS_LIMITS.maxBytes,
      PAGE_IMAGE_LIMITS.maxFileBytes,
      TEXT_LIMITS.maxFileBytes,
      EXTRACT_PDF_IMAGES_LIMITS.maxFileBytes,
    ])
      expect(max).toBe(PDF_SIZES.maxBytes);
    expect(PDF_SIZES).toEqual({
      warnBytes: 100 * MB,
      smallDeviceWarnBytes: 50 * MB,
      maxBytes: 300 * MB,
    });
    expect(COMPRESS_LIMITS.warnBytes).toBe(50 * MB);
  });
});

describe("checkOpenSize", () => {
  it("opens up to 100 MB without a question", () => {
    expect(checkOpenSize("pdf", [1], DESKTOP)).toEqual({});
    expect(checkOpenSize("pdf", [100 * MB], DESKTOP)).toEqual({});
    expect(checkOpenSize("pdf", [], DESKTOP)).toEqual({});
  });

  it("warns above 100 MB, up to and including 300 MB", () => {
    expect(checkOpenSize("pdf", [100 * MB + 1], DESKTOP).warn).toBe(
      "This is a big file (100.1 MB). Your device may slow down, or this tab may crash. Save your other work first.",
    );
    expect(checkOpenSize("pdf", [300 * MB], DESKTOP)).toEqual({
      warn: expect.stringContaining("(300 MB)"),
    });
  });

  it("refuses one file above 300 MB and says what to do instead", () => {
    expect(checkOpenSize("pdf", [300 * MB + 1], DESKTOP)).toEqual({
      refuse:
        "This file is 300.1 MB. A PDF can be up to 300 MB here. Split it or make it smaller with a program on your computer first.",
    });
    expect(checkOpenSize("pdf", [MB, 301 * MB], DESKTOP).refuse).toContain(
      "301 MB",
    );
  });

  it("takes up to 500 MB in the tools that move whole pages, with the same questions", () => {
    expect(PDF_PAGE_SIZES).toEqual({ ...PDF_SIZES, maxBytes: 500 * MB });
    expect(FILE_LIMITS.pdfPages.maxBytes).toBe(500 * MB);
    for (const kind of ["pdfPages", "pdfTogether"] as const) {
      expect(checkOpenSize(kind, [100 * MB], DESKTOP)).toEqual({});
      expect(checkOpenSize(kind, [500 * MB], DESKTOP)).toEqual({ warn: expect.stringContaining("(500 MB)") });
      expect(checkOpenSize(kind, [500 * MB + 1], DESKTOP).refuse).toMatch(/^This file is 500\.1 MB\. A PDF can be up to 500 MB here\./);
    }
  });

  it("refuses more than 1,000 MB together where all files are needed at once", () => {
    const four = Array(4).fill(250 * MB);
    expect(checkOpenSize("pdfTogether", four, DESKTOP)).toEqual({ warn: expect.stringContaining("(1000 MB)") });
    expect(checkOpenSize("pdfTogether", [...four, MB], DESKTOP)).toEqual({ refuse: "Together these files are 1001 MB. Up to 1000 MB can be open here at once." });
    expect(checkOpenSize("pdfTogether", [500 * MB], DESKTOP, 501 * MB).refuse).toMatch(/^Together these files are 1001 MB/);
    expect(checkOpenSize("pdfPages", [...four, MB], DESKTOP).refuse).toBeUndefined();
  });

  it("asks above the size that other tools took before, and names no PDF there", () => {
    for (const [kind, warn, max] of [["zip", 200, 500], ["encrypt", 250, 1050], ["hash", 200, 500]] as const) {
      expect(checkOpenSize(kind, [warn * MB], DESKTOP), kind).toEqual({});
      expect(checkOpenSize(kind, [warn * MB + 1], DESKTOP).warn, kind).toMatch(/^This is a big file/);
      expect(checkOpenSize(kind, [(warn / 2) * MB], { memoryGB: 4 }).warn, kind).toMatch(/^This is a big file/);
      expect(checkOpenSize(kind, [max * MB], DESKTOP).refuse, kind).toBeUndefined();
      expect(checkOpenSize(kind, [(max + 1) * MB], DESKTOP).refuse, kind).toBe(`This file is ${max + 1} MB. A file can be up to ${max} MB here.`);
    }
    expect(checkOpenSize("zip", [150 * MB], DESKTOP, 100 * MB).warn).toMatch(/^Together these files are big \(250 MB\)/);
  });

  it("counts files together for the warning, and never refuses a total", () => {
    expect(checkOpenSize("pdf", [60 * MB, 60 * MB], DESKTOP).warn).toMatch(
      /^Together these files are big \(120 MB\)/,
    );
    expect(checkOpenSize("pdf", [60 * MB], DESKTOP, 60 * MB).warn).toMatch(
      /^Together these files are big \(120 MB\)/,
    );
    expect(checkOpenSize("pdf", [40 * MB, 60 * MB], DESKTOP)).toEqual({});
    expect(checkOpenSize("pdf", Array(10).fill(200 * MB), DESKTOP)).toEqual({
      warn: expect.stringContaining("(2000 MB)"),
    });
  });

  it("warns from 50 MB on a small device, and refuses at the same size as everywhere", () => {
    const phone = { coarsePointer: true };
    expect(checkOpenSize("pdf", [50 * MB - 1], phone)).toEqual({});
    expect(checkOpenSize("pdf", [50 * MB], phone).warn).toContain("(50 MB)");
    expect(checkOpenSize("pdf", [50 * MB], { memoryGB: 4 }).warn).toContain(
      "(50 MB)",
    );
    expect(checkOpenSize("pdf", [300 * MB], phone).refuse).toBeUndefined();
    expect(checkOpenSize("pdf", [50 * MB], {})).toEqual({});
  });
});

describe("checkOpenMemory", () => {
  it("asks above the given size, from half of it on a small device, and never refuses", () => {
    expect(checkOpenMemory(256 * MB, 256 * MB, DESKTOP)).toEqual({});
    expect(checkOpenMemory(300 * MB, 256 * MB, DESKTOP)).toEqual({
      warn: "Opened, this file takes about 300 MB of memory. Your device may slow down, or this tab may crash. Save your other work first.",
    });
    expect(checkOpenMemory(127 * MB, 256 * MB, { memoryGB: 4 })).toEqual({});
    expect(checkOpenMemory(128 * MB, 256 * MB, { memoryGB: 4 }).warn).toContain("about 128 MB");
  });
});

describe("checkBatchCount", () => {
  it("asks above the given number, from half of it on a small device", () => {
    expect(checkBatchCount(50, 50, DESKTOP)).toEqual({});
    expect(checkBatchCount(51, 50, DESKTOP).warn).toMatch(/^These are 51 pictures, and every result stays in memory/);
    expect(checkBatchCount(24, 50, { coarsePointer: true })).toEqual({});
    expect(checkBatchCount(25, 50, { coarsePointer: true }).warn).toContain("25 pictures");
  });
});

describe("checkPhoneCanvas", () => {
  it("speaks up only on a phone or tablet, and only for a picture some of them cannot draw", () => {
    expect(checkPhoneCanvas(48_000_000, DESKTOP)).toEqual({});
    expect(checkPhoneCanvas(16_000_000, { coarsePointer: true })).toEqual({});
    expect(checkPhoneCanvas(48_000_000, { coarsePointer: true }).warn).toBe("This picture has 48 million pixels. Some phones cannot save pictures this large.");
  });
});

describe("large pictures", () => {
  it("are taken by the tools that open one at a time, and by no other", () => {
    const { image, bigImage } = FILE_LIMITS;
    expect(() => checkFileSize("bigImage", 200 * MB)).not.toThrow();
    expect(() => checkFileSize("bigImage", 200 * MB + 1)).toThrow(/200 MB browser limit/);
    expect(() => checkFileSize("image", 100 * MB + 1)).toThrow(/100 MB browser limit/);
    expect(() => checkImagePixels(11_547, 8660, bigImage.maxPixels, bigImage.maxDimension)).not.toThrow();
    expect(() => checkImagePixels(11_600, 8700, bigImage.maxPixels, bigImage.maxDimension)).toThrow(/100\.9 megapixels.*100 megapixel/);
    expect(() => checkImagePixels(16_385, 10, bigImage.maxPixels, bigImage.maxDimension)).toThrow(/per-side/);
    expect(() => checkImagePixels(8000, 6300)).toThrow(/exceeds the 50 megapixel/);
    expect(image.maxDimension).toBe(bigImage.maxDimension);
  });
});

describe("isSmallDevice", () => {
  it.each([
    [{ memoryGB: 0.5 }, true],
    [{ memoryGB: 4 }, true],
    [{ memoryGB: 8 }, false],
    [{ memoryGB: 8, coarsePointer: true }, false], // the memory is known, so the pointer says nothing more
    [{ coarsePointer: true }, true],
    [{ coarsePointer: false }, false],
    [{}, false],
  ])("%j: %s", (hint, small) => {
    expect(isSmallDevice(hint)).toBe(small);
  });
});

describe("formatMegabytes", () => {
  it("never rounds a file that is over a limit down to the limit", () => {
    expect(formatMegabytes(240 * MB)).toBe("240 MB");
    expect(formatMegabytes(300 * MB + 1)).toBe("300.1 MB");
    expect(formatMegabytes(1.25 * MB)).toBe("1.3 MB");
  });
});

describe("isOutOfMemory", () => {
  it.each([
    "Array buffer allocation failed",
    "Invalid typed array length: 4000000000",
    "Invalid array length",
    "invalid array length",
    "Invalid array buffer length",
    "Invalid string length",
    "allocation size overflow",
    "out of memory",
    "Out of memory",
    "length out of range of buffer",
  ])("%s", (message) => {
    expect(isOutOfMemory(new RangeError(message))).toBe(true);
    expect(isOutOfMemory(message)).toBe(true);
  });

  it("leaves the tools' own messages alone, also when they are range errors", () => {
    for (const message of [
      "Width must be between 1 and 200.",
      "This PDF is password-protected.",
      "Choose a smaller file.",
      OUT_OF_MEMORY_MESSAGE,
    ])
      expect(isOutOfMemory(new RangeError(message))).toBe(false);
    for (const value of [null, undefined, 3, {}])
      expect(isOutOfMemory(value)).toBe(false);
  });

  it("matches what this JavaScript engine reports", () => {
    for (const allocate of [
      () => new Array(-1),
      () => "x".repeat(2 ** 30),
      () => new Uint8Array(2 ** 53 - 1),
    ]) {
      let caught: unknown;
      try {
        allocate();
      } catch (error) {
        caught = error;
      }
      expect(isOutOfMemory(caught), String(caught)).toBe(true);
    }
  });
});
