import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { markdownToPdf } from "../src/markdown-to-pdf";
import { readOutline } from "../src/pdf-outline";
import { fontsFromDisk, readBack, readItems } from "./pdf-read-back";

const SAMPLE = [
  "# Quarterly report",
  "",
  "Revenue grew in **every region**. See [the details](https://example.com/details).",
  "",
  "## Highlights",
  "",
  "- Faster start-up",
  "- [x] Smaller downloads",
  "",
  "1. First",
  "2. Second",
  "",
  "> A quoted note",
  "",
  "| Item | Amount |",
  "| ---- | -----: |",
  "| Apples | 12.50 |",
  "",
  "```",
  "const total = 12.5;",
  "```",
].join("\n");

describe("markdownToPdf", () => {
  it("prints every block as selectable text, with a link and bookmarks for the headings", async () => {
    const result = await markdownToPdf(SAMPLE, { pageNumbers: true });
    expect(result.pages).toBe(1);
    expect(result.skipped).toEqual([]);
    const text = await readBack(result.data);
    for (const part of ["Quarterly report", "every region", "the details", "Faster start-up", "Smaller downloads", "First", "Second", "A quoted note", "Apples", "12.50", "const total = 12.5;", "1 / 1"]) {
      expect(text.replace(/\s+/g, " ")).toContain(part);
    }
    const doc = await PDFDocument.load(result.data);
    expect(doc.getTitle()).toBe("Quarterly report");
    const annots = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const action = (annots.lookup(0, PDFDict)).lookup(PDFName.of("A"), PDFDict);
    expect(action.lookup(PDFName.of("URI"), PDFString).decodeText()).toBe("https://example.com/details");
    expect(readOutline(doc).map((item) => [item.title, item.children.map((c) => c.title)])).toEqual([["Quarterly report", ["Highlights"]]]);
  });

  it("right-aligns a right-aligned table column", async () => {
    const result = await markdownToPdf("| Item | Amount |\n| :--- | -----: |\n| Apples | 12.50 |\n| Pears | 1,234.00 |");
    const items = await readItems(result.data);
    const right = (s: string) => { const item = items.find((i) => i.str.includes(s))!; return item.x + item.width; };
    expect(Math.abs(right("12.50") - right("1,234.00"))).toBeLessThan(0.5);
  });

  it("flows long text onto more pages and repeats a long table's header row", async () => {
    const rows = Array.from({ length: 120 }, (_, i) => `| Row ${i + 1} | ${i * 3} |`).join("\n");
    const result = await markdownToPdf(`# Long\n\n${"Lorem ipsum dolor sit amet. ".repeat(400)}\n\n| Name | Value |\n| --- | --- |\n${rows}`, { pageSize: "letter" });
    expect(result.pages).toBeGreaterThan(3);
    const last = await readBack(result.data, result.pages);
    expect(last).toContain("Name");
    expect(last).toContain("Row 120");
    const doc = await PDFDocument.load(result.data);
    expect(doc.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
  });

  it("breaks a word longer than the line instead of running off the page", async () => {
    const result = await markdownToPdf(`See ${"x".repeat(400)} end`);
    const items = await readItems(result.data);
    for (const item of items) expect(item.x + item.width).toBeLessThanOrEqual(595.28 - 56 + 0.5);
  });

  it("prints Cyrillic and Greek with Noto Sans and leaves out emoji, saying which", async () => {
    const result = await markdownToPdf("# Привет\n\nΓεια σου ✅ done", { loadFont: fontsFromDisk });
    expect(result.skipped).toEqual(["✅"]);
    const text = await readBack(result.data);
    expect(text).toContain("Привет");
    expect(text).toContain("Γεια σου");
  });

  it("refuses scripts it cannot shape, pointing to Markdown to Word", async () => {
    await expect(markdownToPdf("مرحبا بالعالم", { loadFont: fontsFromDisk })).rejects.toThrow(/Markdown to Word/);
    await expect(markdownToPdf("   \n\n")).rejects.toThrow(/Add some Markdown/);
  });
});
