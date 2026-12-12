import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  FILE_LIMITS,
  FileLimitError,
  checkArchiveSafety,
  checkFileSize,
  checkImagePixels,
  checkPdfPageCount,
  checkSvgSafety,
  checkXmlEntitySafety,
  precheckPdfStructure,
} from "../src/file-limits";
import { stripImageMetadata } from "../src/image-meta";
import { loadPdf } from "../src/pdf";
import { inspectZip } from "../src/zip-files";

const encoder = new TextEncoder();

describe("hostile file fixtures and shared limits", () => {
  it("refuses a deeply nested PDF object tree quickly without stack overflow", async () => {
    const deep = "%PDF-1.7\n1 0 obj\n" + "<< /A ".repeat(300) + "0" + " >>".repeat(300) + "\nendobj\n%%EOF";
    const bytes = encoder.encode(deep);
    const t0 = Date.now();
    await expect(loadPdf(bytes, "Hostile PDF")).rejects.toThrow(/nested too deeply/i);
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it("refuses a crafted PDF claiming a million pages before full expansion", async () => {
    const millionPagesPdf = encoder.encode(
      "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 1000000 >>\nendobj\n%%EOF",
    );
    expect(() => precheckPdfStructure(millionPagesPdf)).toThrow(/1,000,000 pages.*exceeds/i);
    await expect(loadPdf(millionPagesPdf)).rejects.toThrow(/1,000,000 pages.*exceeds/i);
    expect(() => checkPdfPageCount(FILE_LIMITS.pdf.maxPages + 1)).toThrow(FileLimitError);
  });

  it("refuses extreme-ratio ZIP, DOCX and PPTX archive bombs via central directory precheck", () => {
    const zeros = new Uint8Array(512 * 1024);
    const docxBomb = zipSync({ "word/document.xml": zeros }, { level: 9 });
    expect(() => checkArchiveSafety(docxBomb, "docx")).toThrow(/zip bomb|compression ratio/i);

    const pptxBomb = zipSync({ "ppt/slides/slide1.xml": zeros }, { level: 9 });
    expect(() => checkArchiveSafety(pptxBomb, "pptx")).toThrow(/zip bomb|compression ratio/i);

    const zipIndex = checkArchiveSafety(docxBomb, "zip");
    expect(zipIndex.refusedCount).toBe(1);
  });

  it("refuses SVG and XML entity-expansion bombs (billion laughs) before XML parsing", () => {
    const billionLaughs = `<?xml version="1.0"?>
<!DOCTYPE svg [
  <!ENTITY a "aaaaaaaaaa">
  <!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">
  <!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">
]>
<svg xmlns="http://www.w3.org/2000/svg"><text>&c;</text></svg>`;

    expect(() => checkSvgSafety(billionLaughs)).toThrow(/<!ENTITY>/i);
    expect(() => checkXmlEntitySafety(billionLaughs)).toThrow(/<!ENTITY>/i);
    expect(() => checkSvgSafety("")).toThrow(/empty/i);
    expect(() => checkSvgSafety("<svg/>", 3)).toThrow(/limit/i);
  });

  it("refuses oversized image dimensions and pixel counts with plain explanations", () => {
    expect(() => checkImagePixels(20_000, 20_000)).toThrow(/limit/i);
    expect(() => checkImagePixels(10_000, 10_000)).toThrow(/megapixel/i);
    expect(() => checkImagePixels(0, 500)).toThrow(/invalid dimensions/i);
    expect(() => checkImagePixels(4000, 3000)).not.toThrow();
    expect(() => checkFileSize("image", 0)).toThrow(/empty/i);
    expect(() => checkFileSize("qr", FILE_LIMITS.qr.maxBytes + 1)).toThrow(/limit/i);
  });

  it("refuses truncated files of each format with readable errors", async () => {
    // Truncated PDF
    await expect(loadPdf(encoder.encode("%PDF-1.7\n1 0 obj\n<<"))).rejects.toThrow(/could not be read/i);
    // Truncated ZIP
    expect(() => inspectZip(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]))).toThrow(/too short|not a valid ZIP/i);
    // Truncated JPEG (valid SOI + APP1 marker, truncated length/payload)
    expect(() => stripImageMetadata(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x20]))).toThrow(/damaged/i);
    // Truncated PNG (valid signature, missing IEND)
    expect(() => stripImageMetadata(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toThrow(/incomplete/i);
  });

  it("ignores binary stream payloads when checking PDF nesting depth", () => {
    const binaryPayload = "[".repeat(500);
    const pdfWithBinaryStream = encoder.encode(
      `%PDF-1.7\n1 0 obj\n<< /Length ${binaryPayload.length} >>\nstream\n${binaryPayload}\nendstream\nendobj\n%%EOF\n`,
    );
    expect(() => precheckPdfStructure(pdfWithBinaryStream)).not.toThrow();
  });
});
