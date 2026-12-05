import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wordPageFromOcrLayout, type OcrLine } from "../src/ocr-layout";
import { pdfToMarkdown } from "../src/pdf-to-markdown";

// Real Tesseract 7 output (eng, best_int) for a 1400 x 1100 image with a title, a sub-heading, a paragraph, a bulleted
// list whose bullets were read as "«" and "+", a numbered list and a table.
const LINES: OcrLine[] = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "ocr", "report-lines.json"), "utf8"));

const markdown = (lines: OcrLine[]) => pdfToMarkdown([wordPageFromOcrLayout(lines, 1400, 1100)], { removeRepeated: false }).markdown;

describe("wordPageFromOcrLayout", () => {
  it("rebuilds headings, a paragraph, both kinds of list and a table from OCR word positions", () => {
    expect(markdown(LINES)).toBe([
      "# Quarterly Report",
      "## Sales Overview",
      "Revenue grew in every region this quarter, helped by strong demand for outdoor equipment and a steady recovery in the online store.",
      "- Faster delivery times\n- Lower shipping costs\n1. Review the budget\n2. Hire two engineers",
      "| Region | Sales | Growth |\n| --- | --- | --- |\n| North | 1,200 | 12% |\n| South | 950 | 8% |\n| West | 2,310 | 15% |",
      "The outlook for next year remains positive.\n",
    ].join("\n\n"));
  });

  it("gives the same result at any image resolution", () => {
    const scaled = LINES.map((line) => {
      const box = (b: OcrLine["bbox"]) => ({ x0: b.x0 * 3, y0: b.y0 * 3, x1: b.x1 * 3, y1: b.y1 * 3 });
      return { ...line, rowHeight: line.rowHeight * 3, bbox: box(line.bbox), baseline: box(line.baseline), words: line.words.map((word) => ({ ...word, bbox: box(word.bbox) })) };
    });
    expect(pdfToMarkdown([wordPageFromOcrLayout(scaled, 4200, 3300)], { removeRepeated: false }).markdown).toBe(markdown(LINES));
  });

  it("drops words OCR is unsure of, and copes with no text", () => {
    const noisy: OcrLine[] = [{ words: [{ text: "~", confidence: 5, bbox: { x0: 0, y0: 0, x1: 4, y1: 4 } }], baseline: { x0: 0, y0: 4, x1: 4, y1: 4 }, rowHeight: 4, bbox: { x0: 0, y0: 0, x1: 4, y1: 4 } }];
    expect(wordPageFromOcrLayout(noisy, 100, 100).rows).toEqual([]);
    expect(wordPageFromOcrLayout([], 100, 100)).toEqual({ width: 100, height: 100, rows: [], images: [] });
  });
});
