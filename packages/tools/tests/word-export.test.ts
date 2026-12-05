// @vitest-environment node
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { createWordDocument } from "@toolwright/core/pdf-to-word";
import { groupWordPieces, wordPageFromOcr, type WordPage } from "@toolwright/core/word-layout";

describe("editable DOCX export", () => {
  it("creates actual Word headings, table cells, images and independent page sections", async () => {
    const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2kAAAAASUVORK5CYII=", "base64"));
    const lines = [
      { text: "Quarterly report", left: 48, baseline: 60, width: 180, size: 22, bold: true },
      { text: "An editable paragraph with <tags> & quotes, not a screenshot.", left: 48, baseline: 110, width: 400, size: 12 },
      ...[0, 1, 2].flatMap((row) => [{ text: row === 0 ? "Item" : `Product ${row}`, left: 48, baseline: 150 + row * 24, width: 75, size: 12, bold: row === 0 }, { text: row === 0 ? "Amount" : `${row * 10}.00`, left: 300, baseline: 150 + row * 24, width: 70, size: 12, bold: row === 0 }]),
    ];
    const first: WordPage = { width: 612, height: 792, rows: groupWordPieces(lines), images: [{ data: png, left: 48, top: 300, width: 72, height: 72 }] };
    const output = await createWordDocument([first, wordPageFromOcr("مرحبا بالعالم 12345", 612, 792)]);
    expect(output.stats).toMatchObject({ pages: 2, tables: 1, images: 1 });
    const files = unzipSync(output.data), xml = strFromU8(files["word/document.xml"]!);
    expect(xml).toContain("&lt;tags&gt; &amp; quotes");
    expect(xml).toContain("Heading1");
    expect(xml).toContain("<w:tbl>");
    expect(xml).toContain("مرحبا بالعالم 12345");
    expect(xml).toContain("<w:bidi");
    expect(xml.match(/<w:sectPr>/g)).toHaveLength(2);
    expect(xml).toContain('w:w="12240"');
    expect(Object.keys(files).filter((name) => /^word\/media\/.*\.png$/.test(name))).toHaveLength(1);
    expect(strFromU8(files["word/_rels/document.xml.rels"]!)).not.toContain('TargetMode="External"');
  });
  it("refuses documents without editable words and invalid page sizes", async () => {
    await expect(createWordDocument([{ width: 612, height: 792, rows: [], images: [] }])).rejects.toThrow("No editable text");
    await expect(createWordDocument([{ width: NaN, height: 792, rows: [], images: [] }])).rejects.toThrow("page size");
  });
  it("preserves landscape dimensions and logical Arabic paragraph alignment", async () => {
    const output = await createWordDocument([wordPageFromOcr("مرحبا بالعالم 12345", 700, 200)]);
    const xml = strFromU8(unzipSync(output.data)["word/document.xml"]!);
    expect(xml).toContain('w:w="14000" w:h="4000" w:orient="landscape"');
    expect(xml).toContain('<w:jc w:val="start"/>');
    expect(xml).toContain("مرحبا بالعالم 12345");
  });
});
