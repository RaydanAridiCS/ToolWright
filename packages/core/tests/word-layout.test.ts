import { describe, expect, it } from "vitest";
import { cellText, checkWordFile, groupWordPieces, layoutWordPage, paragraphSpans, rightToLeft, wordPageFromOcr, type WordPage, type WordPiece } from "../src/word-layout";

const piece = (text: string, left: number, baseline: number, size = 12, bold = false): WordPiece => ({ text, left, baseline, size, width: text.length * size * 0.5, bold });
const page = (pieces: WordPiece[]): WordPage => ({ width: 612, height: 792, rows: groupWordPieces(pieces), images: [] });

describe("Word layout from PDF text", () => {
  it("keeps emphasis within a line and joins wrapped words without corrupting XML characters", () => {
    const input = page([piece("A report & an ", 48, 80), piece("important", 132, 80, 12, true), piece(" example", 186, 80), piece("with a hyphen-", 48, 96), piece("ated word.", 48, 112)]);
    const blocks = layoutWordPage(input);
    expect(blocks).toHaveLength(1);
    const block = blocks[0]!;
    expect(block.kind).toBe("paragraph");
    if (block.kind === "paragraph") {
      const spans = paragraphSpans(block.cells);
      expect(spans.map((span) => span.text).join("")).toBe("A report & an important example with a hyphenated word.");
      expect(spans.some((span) => span.text === "important" && span.bold)).toBe(true);
    }
  });
  it("starts a new paragraph at each numbered line instead of running the list together", () => {
    const blocks = layoutWordPage(page([piece("1. Review the budget", 48, 80), piece("2. Hire two engineers", 48, 96), piece("who start in May.", 48, 112)]));
    expect(blocks.map((block) => (block.kind === "paragraph" ? block.cells.map(cellText).join(" ") : block.kind))).toEqual(["1. Review the budget", "2. Hire two engineers who start in May."]);
  });
  it("detects larger headings, bullets and aligned data tables", () => {
    const pieces = [piece("Quarterly report", 48, 60, 22, true), piece("A paragraph of ordinary body text with enough words.", 48, 100), piece("• First item", 48, 135),
      piece("Item", 48, 180, 12, true), piece("Amount", 300, 180, 12, true), piece("Apples", 48, 202), piece("12.50", 300, 202), piece("Pears", 48, 224), piece("10.00", 300, 224)];
    const blocks = layoutWordPage(page(pieces));
    expect(blocks[0]).toMatchObject({ kind: "paragraph", heading: 1 });
    expect(blocks.some((block) => block.kind === "paragraph" && block.bullet)).toBe(true);
    expect(blocks.find((block) => block.kind === "table")).toMatchObject({ rows: expect.any(Array) });
    expect(layoutWordPage(page(pieces), false).some((block) => block.kind === "table")).toBe(false);
  });
  it("does not infer a table from two prose columns without table evidence", () => {
    const blocks = layoutWordPage(page([piece("First column", 48, 80), piece("Other column", 300, 80), piece("Next sentence", 48, 100), piece("Other sentence", 300, 100), piece("Final sentence", 48, 120), piece("More sentences", 300, 120)]));
    expect(blocks.some((block) => block.kind === "table")).toBe(false);
  });
  it("keeps Arabic word order and leaves Arabic and Latin numerals intact", () => {
    const rows = groupWordPieces([piece("بالعالم", 120, 100), piece("مرحبا", 250, 100)]);
    expect(rows[0]!.cells.map(cellText)).toEqual(["مرحبا", "بالعالم"]);
    expect(rightToLeft("مرحبا 12345 ١٢٣٤٥")).toBe(true);
    const ocr = wordPageFromOcr("مرحبا 12345\n\nبالعالم", 612, 792);
    expect(ocr.rows.map((row) => row.cells.map(cellText).join(" "))).toEqual(["مرحبا 12345", "بالعالم"]);
  });
  it("bounds input and drops unusable text coordinates", () => {
    expect(() => checkWordFile(0)).toThrow();
    expect(() => checkWordFile(101 * 1024 * 1024)).toThrow("smaller than 100 MB");
    expect(() => checkWordFile(1000, 300)).not.toThrow();
    expect(() => checkWordFile(1000, 301)).toThrow("300");
    expect(groupWordPieces([{ ...piece("bad", 10, 10), baseline: NaN }, piece("good", 10, 20)])).toHaveLength(1);
  });
});
