import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { markdownToPdf } from "../src/markdown-to-pdf";
import { readOutline } from "../src/pdf-outline";
import { fontsFromDisk, readBack, readGlyphs, readItems, shownLeftToRight } from "./pdf-read-back";

/** Git-ignored folder for PDFs a person checks by hand (task 031). */
const SAMPLES = join(import.meta.dirname, "..", "..", "..", "test-results", "rtl-samples");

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
    for (const text of ["नमस्ते दुनिया", "สวัสดี", "你好"]) {
      await expect(markdownToPdf(text, { loadFont: fontsFromDisk })).rejects.toThrow(/Indic scripts, Thai, Chinese, Japanese and Korean need Markdown to Word/);
    }
    await expect(markdownToPdf("   \n\n")).rejects.toThrow(/Add some Markdown/);
  });
});

describe("markdownToPdf with Arabic and Hebrew", () => {
  const RIGHT_EDGE = 595.28 - 56;
  const lineAt = async (data: Uint8Array, text: string) => {
    const items = await readItems(data);
    return (items.find((item) => item.str === text) ?? items.find((item) => item.str.includes(text)))!.y;
  };
  const shown = async (data: Uint8Array, text: string) => shownLeftToRight(await readGlyphs(data), await lineAt(data, text));

  it("sets an Arabic paragraph right to left, aligned to the right margin, and it reads back", async () => {
    const result = await markdownToPdf("مرحبا بالعالم", { loadFont: fontsFromDisk });
    // Glyphs from left to right: the last letter of the last word first.
    expect(await shown(result.data, "مرحبا")).toBe("ملاعلاب ابحرم");
    const items = await readItems(result.data);
    expect(Math.max(...items.map((item) => item.x + item.width))).toBeCloseTo(RIGHT_EDGE, 0);
    expect(await readBack(result.data)).toBe("مرحبا بالعالم");
  });

  it("orders a mixed line as a whole across bold, numbers and a link", async () => {
    const result = await markdownToPdf("مرحبا **Toolwright** 2024 و[الرابط](https://example.com) هنا.", { loadFont: fontsFromDisk });
    // The English word and the number keep their order; the sentence's full stop ends up at the far left.
    expect(await shown(result.data, "Toolwright")).toBe(".انه طبارلاو Toolwright 2024 ابحرم");
    const text = await readBack(result.data);
    for (const part of ["مرحبا", "Toolwright", "2024", "والرابط", "هنا"]) expect(text).toContain(part);
    const doc = await PDFDocument.load(result.data);
    const annots = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const rect = annots.lookup(0, PDFDict).lookup(PDFName.of("Rect"), PDFArray).asArray().map((n) => Number(n.toString()));
    const items = await readItems(result.data);
    const english = items.find((item) => item.str === "Toolwright")!;
    // The link sits left of the English word, as it is read after it.
    expect(rect[2]!).toBeLessThan(english.x);
  });

  it("puts list markers on the right and numbers read as 1. and 2.", async () => {
    const result = await markdownToPdf("- البند الأول\n- البند الثاني\n\n1. أول\n2. ثاني", { loadFont: fontsFromDisk });
    expect(await shown(result.data, "البند الأول")).toBe("لوألا دنبلا•");
    expect(await shown(result.data, "أول")).toBe("لوأ.1");
    expect(await shown(result.data, "ثاني")).toBe("يناث.2");
    const items = await readItems(result.data);
    const bullet = items.find((item) => item.str === "•")!, text = items.find((item) => item.str.includes("البند الأول"))!;
    expect(bullet.x).toBeGreaterThan(text.x + text.width);
  });

  it("runs table columns from right to left", async () => {
    const result = await markdownToPdf("| الاسم | المبلغ |\n| --- | --- |\n| تفاح | 12 |", { loadFont: fontsFromDisk });
    expect(await shown(result.data, "الاسم")).toBe("غلبملامسالا");
    expect(await shown(result.data, "تفاح")).toBe("12حافت");
    const items = await readItems(result.data);
    expect(items.find((item) => item.str === "الاسم")!.x).toBeGreaterThan(items.find((item) => item.str === "المبلغ")!.x);
  });

  it("sets Hebrew right to left, keeps an English paragraph left to right, and saves a sample to check by hand", async () => {
    const markdown = [
      "# تقرير الربع الأول",
      "",
      "مرحبا **Toolwright** 2024 و[الرابط](https://example.com) هنا.",
      "",
      "- البند الأول",
      "- البند الثاني",
      "",
      "1. أول",
      "2. ثاني",
      "",
      "| الاسم | المبلغ |",
      "| --- | ---: |",
      "| تفاح | 12 |",
      "| برتقال | ١٢٣ |",
      "",
      "שלום עולם",
      "",
      "An English paragraph stays on the left.",
    ].join("\n");
    const result = await markdownToPdf(markdown, { loadFont: fontsFromDisk });
    expect(result.pages).toBe(1);
    expect(await shown(result.data, "שלום")).toBe("םלוע םולש");
    const english = (await readItems(result.data)).find((item) => item.str.startsWith("An English"))!;
    expect(english.x).toBeCloseTo(56, 0);
    mkdirSync(SAMPLES, { recursive: true });
    writeFileSync(join(SAMPLES, "markdown-to-pdf-arabic.pdf"), result.data);
  });
});
