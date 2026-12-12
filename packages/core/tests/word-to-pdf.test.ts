import { describe, expect, it } from "vitest";
import { zlibSync } from "fflate";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { documentToPdf } from "../src/markdown-to-pdf";
import { readOutline } from "../src/pdf-outline";
import {
  parseWordHtmlToBlocks,
  WORD_PDF_MARGINS,
  WORD_PDF_MAX_DEPTH,
  WORD_PDF_MAX_HTML_CHARS,
  WORD_PDF_PAGE_BREAK_CLASS,
  wordPdfFilename,
  type WordImageData,
} from "../src/word-to-pdf";
import { fontsFromDisk, readBack, readItems } from "./pdf-read-back";

/** Builds a valid solid-colour PNG purely in memory so tests need no external fixture files. */
function makeSolidPng(width: number, height: number, rgb: [number, number, number]): Uint8Array {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (bytes: Uint8Array): number => {
    let c = 0xffffffff;
    for (const b of bytes) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width);
  ihdrView.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = new Uint8Array((1 + width * 3) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      raw[rowStart + 1 + x * 3] = rgb[0];
      raw[rowStart + 2 + x * 3] = rgb[1];
      raw[rowStart + 3 + x * 3] = rgb[2];
    }
  }
  const idat = zlibSync(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const png = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    png.set(p, offset);
    offset += p.length;
  }
  return png;
}

function countPdfImages(doc: PDFDocument): number {
  let total = 0;
  for (const page of doc.getPages()) {
    const resources = page.node.Resources();
    const xobjects = resources?.lookup(PDFName.of("XObject"));
    if (xobjects instanceof PDFDict) {
      for (const [, ref] of xobjects.entries()) {
        const obj = doc.context.lookup(ref);
        if (obj && "dict" in obj) {
          const subtype = (obj as { dict: PDFDict }).dict.lookup(PDFName.of("Subtype"));
          if (subtype === PDFName.of("Image")) total++;
        }
      }
    }
  }
  return total;
}

describe("wordPdfFilename", () => {
  it("replaces .docx and .doc extensions and sanitizes paths", () => {
    expect(wordPdfFilename("Quarterly Report.docx")).toBe("Quarterly Report.pdf");
    expect(wordPdfFilename("NOTES.DOCX")).toBe("NOTES.pdf");
    expect(wordPdfFilename("folder/sub/memo.doc")).toBe("memo.pdf");
    expect(wordPdfFilename("   ")).toBe("document.pdf");
  });
});

describe("parseWordHtmlToBlocks and documentToPdf", () => {
  it("lays out headings, bold/italic, links, lists, tables, two images and manual page breaks", async () => {
    const imgA = makeSolidPng(120, 60, [20, 90, 160]);
    const imgB = makeSolidPng(80, 80, [40, 140, 80]);
    const images = new Map<string, WordImageData>([
      ["tw-img://0", { data: imgA, mime: "image/png", alt: "Blue chart" }],
      ["tw-img://1", { data: imgB, mime: "image/png", alt: "Green diagram" }],
    ]);

    const html = [
      "<h1>Annual Operations Report</h1>",
      "<p>Revenue grew in <strong>every region</strong> with <em>steady margins</em>. Read <a href=\"https://example.com/report\">the full note</a>.</p>",
      "<h2>Key milestones</h2>",
      "<ul><li>Faster start-up</li><li>Smaller downloads</li></ul>",
      "<table><thead><tr><th>Region</th><th>Growth</th></tr></thead><tbody><tr><td>North</td><td>14%</td></tr><tr><td>South</td><td>19%</td></tr></tbody></table>",
      "<p>First chart:<img src=\"tw-img://0\" alt=\"Blue chart\" />and second diagram:<img src=\"tw-img://1\" alt=\"Green diagram\" /></p>",
      `<p><hr class="${WORD_PDF_PAGE_BREAK_CLASS}" /></p>`,
      "<h2>Appendix</h2>",
      "<p>Second page notes after the manual break.</p>",
    ].join("");

    const parsed = parseWordHtmlToBlocks(html, images);
    expect(parsed.imageCount).toBe(2);
    expect(parsed.skippedImages).toBe(0);
    expect(parsed.pageBreaks).toBe(1);

    const withBreaks = await documentToPdf(parsed.blocks, {
      pageSize: "a4",
      margin: WORD_PDF_MARGINS.normal,
      keepPageBreaks: true,
      pageNumbers: true,
      sourceLabel: "The Word document",
      loadFont: fontsFromDisk,
    });
    expect(withBreaks.pages).toBe(2);
    expect(withBreaks.skipped).toEqual([]);
    expect(withBreaks.skippedImages).toBe(0);

    const page1Text = await readBack(withBreaks.data, 1);
    const page2Text = await readBack(withBreaks.data, 2);
    for (const phrase of ["Annual Operations Report", "every region", "steady margins", "the full note", "Faster start-up", "Region", "Growth", "North", "14%"]) {
      expect(page1Text.replace(/\s+/g, " ")).toContain(phrase);
    }
    expect(page2Text.replace(/\s+/g, " ")).toContain("Appendix");
    expect(page2Text.replace(/\s+/g, " ")).toContain("Second page notes");

    const doc = await PDFDocument.load(withBreaks.data);
    expect(doc.getTitle()).toBe("Annual Operations Report");
    expect(countPdfImages(doc)).toBe(2);

    const annots = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const action = annots.lookup(0, PDFDict).lookup(PDFName.of("A"), PDFDict);
    expect(action.lookup(PDFName.of("URI"), PDFString).decodeText()).toBe("https://example.com/report");

    expect(readOutline(doc).map((item) => [item.title, item.children.map((c) => c.title)])).toEqual([
      ["Annual Operations Report", ["Key milestones", "Appendix"]],
    ]);

    // Turning keepPageBreaks off flows the appendix onto page 1.
    const withoutBreaks = await documentToPdf(parsed.blocks, {
      pageSize: "a4",
      margin: WORD_PDF_MARGINS.normal,
      keepPageBreaks: false,
      sourceLabel: "The Word document",
      loadFont: fontsFromDisk,
    });
    expect(withoutBreaks.pages).toBe(1);
  });

  it("respects pageSize (letter) and margin presets (narrow vs wide)", async () => {
    const parsed = parseWordHtmlToBlocks(`<p>${"Word ".repeat(60)}</p>`);
    const narrow = await documentToPdf(parsed.blocks, { pageSize: "letter", margin: WORD_PDF_MARGINS.narrow, sourceLabel: "The Word document" });
    const wide = await documentToPdf(parsed.blocks, { pageSize: "letter", margin: WORD_PDF_MARGINS.wide, sourceLabel: "The Word document" });

    const doc = await PDFDocument.load(narrow.data);
    expect(doc.getPage(0).getSize()).toEqual({ width: 612, height: 792 });

    const narrowItems = await readItems(narrow.data);
    const wideItems = await readItems(wide.data);
    const minX = (items: { x: number }[]) => Math.min(...items.map((i) => i.x));
    expect(minX(narrowItems)).toBeLessThan(minX(wideItems) - 20);
  });

  it("renders body-only Word tables without forcing a fake header row", async () => {
    const parsed = parseWordHtmlToBlocks("<table><tbody><tr><td>Alpha</td><td>10</td></tr><tr><td>Beta</td><td>20</td></tr></tbody></table>");
    expect(parsed.blocks[0]?.kind).toBe("table");
    if (parsed.blocks[0]?.kind === "table") {
      expect(parsed.blocks[0].hasHeader).toBe(false);
      expect(parsed.blocks[0].rows).toHaveLength(2);
    }
    const pdf = await documentToPdf(parsed.blocks, { sourceLabel: "The Word document" });
    const text = await readBack(pdf.data);
    expect(text).toContain("Alpha");
    expect(text).toContain("Beta");
  });

  it("strips unsafe tags and links, skips external or corrupt images cleanly", async () => {
    const badImages = new Map<string, WordImageData>([
      ["tw-img://0", { data: new Uint8Array([1, 2, 3, 4]), mime: "image/png" }],
    ]);
    const html = [
      "<script>alert(1)</script><style>body{color:red}</style>",
      "<p>Safe text with <a href=\"javascript:alert(1)\">blocked link</a>.</p>",
      "<p><img src=\"https://evil.example/tracker.png\" /><img src=\"tw-img://0\" /></p>",
    ].join("");
    const parsed = parseWordHtmlToBlocks(html, badImages);
    expect(parsed.skippedImages).toBe(1); // external image skipped at parse time
    const pdf = await documentToPdf(parsed.blocks, { sourceLabel: "The Word document" });
    expect(pdf.skippedImages).toBe(1); // corrupt PNG skipped at embed time
    const text = await readBack(pdf.data);
    expect(text).toContain("Safe text with blocked link.");
    expect(text).not.toContain("alert(1)");
    const doc = await PDFDocument.load(pdf.data);
    const annots = doc.getPage(0).node.lookup(PDFName.of("Annots"));
    expect(annots instanceof PDFArray ? annots.size() : 0).toBe(0);
  });

  it("refuses Arabic and Hebrew scripts with a clear Word-specific error message", async () => {
    const arabic = parseWordHtmlToBlocks("<p>مرحبا بالعالم</p>");
    await expect(
      documentToPdf(arabic.blocks, { sourceLabel: "The Word document", loadFont: fontsFromDisk }),
    ).rejects.toThrow(/The Word document has letters the PDF maker cannot print yet/);

    const hebrew = parseWordHtmlToBlocks("<p>שלום עולם</p>");
    await expect(
      documentToPdf(hebrew.blocks, { sourceLabel: "The Word document", loadFont: fontsFromDisk }),
    ).rejects.toThrow(/Arabic, Hebrew/);
  });

  it("rejects empty, oversized and overly nested HTML cleanly", async () => {
    expect(parseWordHtmlToBlocks("   ").blocks).toEqual([]);
    await expect(documentToPdf([], { sourceLabel: "The Word document" })).rejects.toThrow(/no text or images/i);
    expect(() => parseWordHtmlToBlocks("a".repeat(WORD_PDF_MAX_HTML_CHARS + 1))).toThrow(/too large/i);
    const deep = "<div>".repeat(WORD_PDF_MAX_DEPTH + 5) + "hi" + "</div>".repeat(WORD_PDF_MAX_DEPTH + 5);
    expect(() => parseWordHtmlToBlocks(deep)).toThrow(/nested too deeply/i);
  });
});
