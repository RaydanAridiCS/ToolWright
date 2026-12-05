import { describe, expect, it } from "vitest";
import { groupWordPieces, wordPageFromOcr, type WordPage, type WordPiece } from "../src/word-layout";
import { escapeMarkdown, pdfToMarkdown, removeRepeatedRows, spansToMarkdown } from "../src/pdf-to-markdown";

type Extra = Partial<Pick<WordPiece, "bold" | "italic" | "family">>;
const piece = (text: string, left: number, baseline: number, size = 11, extra: Extra = {}): WordPiece => ({ text, left, baseline, size, width: text.length * size * 0.5, ...extra });
const page = (pieces: WordPiece[]): WordPage => ({ width: 612, height: 792, rows: groupWordPieces(pieces), images: [] });
const body = (lines: string[], start = 200) => lines.map((line, index) => piece(line, 48, start + index * 14));

describe("PDF to Markdown", () => {
  it("turns large text into headings and keeps paragraphs, emphasis and wrapped lines together", () => {
    const { markdown, stats } = pdfToMarkdown([page([
      piece("Annual Report", 48, 60, 24),
      piece("Summary", 48, 100, 16),
      piece("Revenue grew in every ", 48, 130), piece("region", 162, 130, 11, { bold: true }), piece(" this year, and the", 195, 130),
      piece("team doubled in size.", 48, 144),
      ...body(["Costs were flat across the whole period under review and"], 172),
    ])]);
    expect(markdown).toContain("# Annual Report\n\n## Summary\n\n");
    expect(markdown).toContain("Revenue grew in every **region** this year, and the team doubled in size.");
    expect(stats.headings).toBe(2);
  });

  it("writes bullets and numbered items as Markdown lists without a blank line between items", () => {
    const { markdown, stats } = pdfToMarkdown([page([
      ...body(["Intro text that is long enough to be the body size of the page."], 60),
      piece("• First point", 48, 100), piece("• Second point", 48, 130),
      piece("1. Open the file", 48, 170), piece("2. Save it", 48, 200),
    ])]);
    expect(markdown).toContain("- First point\n- Second point");
    expect(markdown).toContain("1. Open the file\n2. Save it");
    expect(stats.listItems).toBe(4);
  });

  it("turns aligned rows into a GFM table and escapes pipes in cells", () => {
    const header = (text: string, left: number) => piece(text, left, 100, 11, { bold: true });
    const { markdown, stats } = pdfToMarkdown([page([
      header("Plan", 48), header("Price", 300),
      piece("Free | basic", 48, 116), piece("$0", 300, 116),
      piece("Team", 48, 132), piece("$12", 300, 132),
    ])]);
    expect(markdown).toContain("| **Plan** | **Price** |\n| --- | --- |\n| Free \\| basic | $0 |\n| Team | $12 |");
    expect(stats.tables).toBe(1);
    expect(pdfToMarkdown([page([header("Plan", 48), header("Price", 300), piece("Team", 48, 116), piece("$12", 300, 116), piece("Pro", 48, 132), piece("$20", 300, 132)])], { detectTables: false }).markdown).not.toContain("| --- |");
  });

  it("treats a short bold line as a sub-heading and monospaced lines as a code block", () => {
    const mono = (text: string, baseline: number) => piece(text, 48, baseline, 11, { family: "mono" });
    const { markdown } = pdfToMarkdown([page([
      ...body(["A paragraph of ordinary body text that sets the body size."], 60),
      piece("Installation", 48, 100, 11, { bold: true }),
      mono("npm install toolwright", 130), mono("npm run build", 144),
    ])]);
    expect(markdown).toContain("### Installation");
    expect(markdown).toContain("```\nnpm install toolwright\nnpm run build\n```");
  });

  it("removes running headers, footers and page numbers that repeat across pages", () => {
    const pages = [1, 2, 3, 4].map((n) => page([
      piece("ACME Corp quarterly report", 48, 30, 9),
      ...body([`Page ${n} has its own text that is long enough to read as body copy.`], 100),
      piece(`${n}`, 300, 760, 9),
    ]));
    const { pages: cleaned, removed } = removeRepeatedRows(pages);
    expect(removed).toBe(8);
    expect(cleaned.every((p) => p.rows.length === 1)).toBe(true);
    const { markdown, stats } = pdfToMarkdown(pages, { markPages: true });
    expect(markdown).not.toContain("ACME");
    expect(markdown).toContain("<!-- page 3 -->\n\nPage 3 has its own text");
    expect(stats.removedLines).toBe(8);
    expect(pdfToMarkdown(pages, { removeRepeated: false }).markdown).toContain("ACME Corp quarterly report");
    expect(removeRepeatedRows(pages.slice(0, 2)).removed).toBe(0);
  });

  it("escapes text that Markdown would otherwise read as syntax, but leaves ordinary words alone", () => {
    expect(escapeMarkdown("5 * 3 [note] <b> snake_case _x_")).toBe("5 \\* 3 \\[note\\] \\<b> snake_case \\_x\\_");
    const { markdown } = pdfToMarkdown([page(body(["# not a heading in the source document text here", "", "- also not a list item in the source text"]))]);
    expect(markdown).toContain("\\# not a heading");
    expect(spansToMarkdown([{ text: "Use ", size: 11 }, { text: "a`b", size: 11, family: "mono" }, { text: " now", size: 11 }])).toBe("Use `` a`b `` now");
    expect(spansToMarkdown([{ text: "bold ", size: 11, bold: true }, { text: "words", size: 11, bold: true }, { text: " end", size: 11 }])).toBe("**bold words** end");
  });

  it("converts OCR text and keeps Arabic as written", () => {
    const { markdown } = pdfToMarkdown([wordPageFromOcr("مرحبا بالعالم\n\nSecond line", 612, 792)]);
    expect(markdown).toContain("مرحبا بالعالم");
    expect(markdown).toContain("Second line");
    expect(pdfToMarkdown([]).markdown).toBe("");
  });
});
