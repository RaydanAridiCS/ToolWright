import { describe, expect, it } from "vitest";
import { checkPptxFile, runsToMarkdown, slidesToMarkdown, type PptxBlock, type PptxSlide } from "../src/pptx-markdown";

const slide = (blocks: PptxBlock[], extra: Partial<PptxSlide> = {}): PptxSlide => ({ number: 1, title: [{ text: "Plan" }], blocks, notes: "", hidden: false, ...extra });
const item = (text: string, list: "bullet" | "number" | null, level = 0): PptxBlock => ({ kind: "paragraph", runs: [{ text }], level, list });
const body = (blocks: PptxBlock[]) => slidesToMarkdown([slide(blocks)]).markdown.replace("## Slide 1: Plan\n\n", "");

describe("runsToMarkdown", () => {
  it("keeps emphasis markers against the words, merges matching runs and escapes Markdown characters", () => {
    expect(runsToMarkdown([{ text: "Save " }, { text: "30% ", bold: true }, { text: "on", bold: true }, { text: " *all* plans", italic: true }])).toBe("Save **30% on** *\\*all\\* plans*");
  });
  it("writes safe links only, and line breaks as Markdown breaks", () => {
    expect(runsToMarkdown([{ text: "Docs", href: "https://example.com/a b" }, { text: "", br: true }, { text: "Bad", href: "javascript:alert(1)" }])).toBe("[Docs](https://example.com/a%20b)  \nBad");
  });
});

describe("slidesToMarkdown", () => {
  it("restarts numbering after a paragraph and under each parent, and indents nested items", () => {
    expect(body([item("One", "number"), item("Two", "number"), item("Sub", "number", 1), item("Three", "number"), item("Between", null), item("Again", "number")]))
      .toBe("1. One\n2. Two\n   1. Sub\n3. Three\n\nBetween\n\n1. Again\n");
  });
  it("escapes pipes and keeps line breaks inside table cells, and fills short rows", () => {
    const table: PptxBlock = { kind: "table", rows: [[[{ text: "A|B" }], [{ text: "C" }]], [[{ text: "x" }, { text: "", br: true }, { text: "y" }]]] };
    expect(body([table])).toBe("| A\\|B | C |\n| --- | --- |\n| x<br>y |   |\n");
  });
  it("skips empty tables, empty paragraphs and pictures without a description, but counts the pictures", () => {
    const result = slidesToMarkdown([slide([{ kind: "table", rows: [[[{ text: " " }]]] }, item("  ", null), { kind: "image", alt: "" }], { title: [] })]);
    expect(result.markdown).toBe("## Slide 1\n");
    expect(result.stats).toMatchObject({ tables: 0, images: 1 });
  });
  it("returns nothing for a deck with only hidden slides", () => {
    expect(slidesToMarkdown([slide([], { hidden: true })])).toEqual({ markdown: "", stats: { slides: 0, hiddenSkipped: 1, listItems: 0, tables: 0, notes: 0, images: 0 } });
  });
});

describe("checkPptxFile", () => {
  const zip = new Uint8Array([0x50, 0x4b, 3, 4]);
  it("accepts a zip and refuses empty, huge, old and unrelated files", () => {
    expect(() => checkPptxFile("deck.pptx", 1000, zip)).not.toThrow();
    expect(() => checkPptxFile("deck.pptx", 0, zip)).toThrow(/empty/);
    expect(() => checkPptxFile("deck.pptx", 101 * 1024 * 1024, zip)).toThrow(/100 MB/);
    expect(() => checkPptxFile("deck.ppt", 1000, new Uint8Array([1, 2, 3, 4]))).toThrow(/old \.ppt/);
    expect(() => checkPptxFile("deck.pdf", 1000, new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toThrow(/not a PowerPoint/);
  });
});
