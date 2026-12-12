// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { documentToPdf } from "@toolwright/core/markdown-to-pdf";
import { getPdfInfo } from "@toolwright/core/pdf";
import { extractPdfImages } from "@toolwright/core/extract-pdf-images";
import { parseWordHtmlToBlocks, WORD_PDF_MARGINS } from "@toolwright/core/word-to-pdf";
import { readDocxForPdf } from "../src/shared/docx-markdown";

// Under Node, Mammoth uses its Node unzip, which takes a Buffer; the browser build takes an ArrayBuffer.
vi.mock("mammoth", async () => {
  const real = (await vi.importActual<{ default: typeof import("mammoth") }>("mammoth")).default;
  return {
    default: {
      ...real,
      convertToHtml: (input: { arrayBuffer: ArrayBuffer }, options?: Parameters<typeof real.convertToHtml>[1]) =>
        real.convertToHtml({ buffer: Buffer.from(input.arrayBuffer) }, options),
    },
  };
});

import { sampleDocxReport, simpleDocx } from "./fixtures/docx";

describe("readDocxForPdf -> documentToPdf pipeline", () => {
  it("extracts headings, list, table, link, two embedded PNG images and manual page break from a real .docx", async () => {
    const bytes = sampleDocxReport();
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const source = await readDocxForPdf("report.docx", buf);

    expect(source.images.size).toBe(2);
    expect(source.skippedImages).toBe(0);

    const parsed = parseWordHtmlToBlocks(source.html, source.images);
    expect(parsed.imageCount).toBe(2);
    expect(parsed.pageBreaks).toBe(1);

    const pdf = await documentToPdf(parsed.blocks, {
      pageSize: "a4",
      margin: WORD_PDF_MARGINS.normal,
      keepPageBreaks: true,
      sourceLabel: "The Word document",
    });

    expect(pdf.pages).toBe(2);
    expect(pdf.skippedImages).toBe(0);

    const info = await getPdfInfo(pdf.data);
    expect(info.pageCount).toBe(2);
    expect(info.title).toBe("Quarterly Operations Report");

    const extracted = await extractPdfImages(pdf.data);
    expect(extracted.images).toHaveLength(2);
  });

  it("refuses old .doc files and unsupported scripts clearly", async () => {
    const oldDoc = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(readDocxForPdf("legacy.doc", oldDoc.buffer)).rejects.toThrow(/old \.doc file/i);

    const arabic = simpleDocx("تقرير", "مرحبا بالعالم");
    const arabicBuf = arabic.buffer.slice(arabic.byteOffset, arabic.byteOffset + arabic.byteLength) as ArrayBuffer;
    const source = await readDocxForPdf("arabic.docx", arabicBuf);
    const parsed = parseWordHtmlToBlocks(source.html, source.images);
    await expect(documentToPdf(parsed.blocks, { sourceLabel: "The Word document" })).rejects.toThrow(/cannot print yet/i);
  });
});
