import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { trackRequests } from "./helpers";

const { unzipSync, strFromU8 } = createRequire(resolve("packages/tools/package.json"))("fflate") as typeof import("fflate");
async function picture(page: Page, text = "Image caption", width = 140, height = 80) {
  return Buffer.from(await page.evaluate(({ text, width, height }) => {
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d")!; context.fillStyle = "white"; context.fillRect(0, 0, width, height);
    context.fillStyle = "black"; context.font = `${width > 500 ? 60 : 16}px Arial`; context.fillText(text, width > 500 ? 50 : 10, height / 2);
    return canvas.toDataURL("image/png").split(",")[1]!;
  }, { text, width, height }), "base64");
}

async function digitalPdf(page: Page) {
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const first = doc.addPage([612, 792]);
  first.drawText("Quarterly report", { x: 48, y: 740, size: 22, font: bold });
  first.drawText("This paragraph contains ", { x: 48, y: 688, size: 12, font: normal });
  first.drawText("editable text", { x: 48 + normal.widthOfTextAtSize("This paragraph contains ", 12), y: 688, size: 12, font: bold });
  first.drawText("and continues on the next line with <tags> & numbers 12345.", { x: 48, y: 672, size: 12, font: normal });
  first.drawText("• First item", { x: 48, y: 630, size: 12, font: normal });
  for (const [index, cells] of [["Item", "Amount"], ["Apples", "12.50"], ["Pears", "10.00"]].entries()) {
    first.drawText(cells[0]!, { x: 48, y: 570 - index * 24, size: 12, font: index === 0 ? bold : normal });
    first.drawText(cells[1]!, { x: 300, y: 570 - index * 24, size: 12, font: index === 0 ? bold : normal });
  }
  const image = await doc.embedPng(await picture(page)); first.drawImage(image, { x: 48, y: 350, width: 140, height: 80 });
  doc.addPage([612, 792]).drawText("Second source page remains editable.", { x: 48, y: 720, size: 12, font: normal });
  return Buffer.from(await doc.save());
}

async function downloadDocx(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download Word document", exact: true }).click()]);
  const bytes = await readFile((await file.path())!), zip = unzipSync(bytes);
  return { file, bytes, zip, xml: strFromU8(zip["word/document.xml"]!) };
}

test.describe("PDF to Word", () => {
  test.setTimeout(120_000);

  test("exports editable text, headings, tables, images and source sections without uploads", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const requests = trackRequests(page), violations: string[] = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) violations.push(message.text()); });
    await page.goto("/tools/pdf-to-word");
    const original = await digitalPdf(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: original });
    await page.getByRole("combobox", { name: "Read PDF content", exact: true }).selectOption("text");
    await page.getByRole("button", { name: "Convert to Word", exact: true }).click();
    const result = await downloadDocx(page);
    await writeFile("test-results/word-conversion.docx", result.bytes);
    await writeFile("test-results/word-source.pdf", original);
    expect(result.file.suggestedFilename()).toBe("report.docx");
    expect(result.xml).toContain("Quarterly report");
    expect(result.xml).toContain("editable text");
    expect(result.xml).toContain("&lt;tags&gt; &amp; numbers 12345");
    expect(result.xml).toContain("Heading1");
    expect(result.xml).toContain("<w:numPr>");
    expect(result.xml.match(/<w:tbl>/g)).toHaveLength(1);
    expect(result.xml.match(/<w:sectPr>/g)).toHaveLength(2);
    expect(Object.keys(result.zip).filter((name) => /^word\/media\/.*\.png$/.test(name))).toHaveLength(1);
    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.all.filter((request) => request.method() !== "GET" && !request.url().includes("/_next/"))).toEqual([]);
    expect(requests.all.filter((request) => request.url().includes("/ocr/lang/"))).toEqual([]);
    expect(violations).toEqual([]);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: "test-results/word-mobile-dark.png", fullPage: true, animations: "disabled" });
  });

  test("automatically reads English and Arabic scans into real Word text", async ({ page }) => {
    await page.goto("/tools/pdf-to-word");
    const doc = await PDFDocument.create();
    for (const text of ["PRIVATE SCAN 12345", "مرحبا بالعالم 67890"]) {
      const image = await doc.embedPng(await picture(page, text, 1800, 400));
      doc.addPage([700, 200]).drawImage(image, { x: 0, y: 0, width: 700, height: 200 });
    }
    await page.locator('input[type="file"]').setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
    await page.getByRole("combobox", { name: "OCR language", exact: true }).selectOption("eng+ara");
    await page.getByRole("button", { name: "Convert to Word", exact: true }).click();
    const result = await downloadDocx(page);
    expect(result.xml).toContain("PRIVATE SCAN"); expect(result.xml).toContain("12345");
    expect(result.xml).toContain("مرحبا"); expect(result.xml).toContain("67890"); expect(result.xml).toContain("<w:bidi");
    expect(Object.keys(result.zip).filter((name) => name.startsWith("word/media/"))).toEqual([]);
    await writeFile("test-results/word-ocr.docx", result.bytes);
  });

  test("lets users disable inferred tables and pictures", async ({ page }) => {
    await page.goto("/tools/pdf-to-word");
    await page.locator('input[type="file"]').setInputFiles({ name: "plain.pdf", mimeType: "application/pdf", buffer: await digitalPdf(page) });
    await page.getByRole("switch", { name: "Include embedded images", exact: true }).uncheck();
    await page.getByRole("switch", { name: "Detect basic tables", exact: true }).uncheck();
    await page.getByRole("button", { name: "Convert to Word", exact: true }).click();
    const result = await downloadDocx(page);
    expect(result.xml).not.toContain("<w:tbl>");
    expect(Object.keys(result.zip).filter((name) => name.startsWith("word/media/"))).toEqual([]);
    await page.getByRole("combobox", { name: "Read PDF content", exact: true }).selectOption("ocr");
    await expect(page.getByRole("button", { name: "Download Word document", exact: true })).toHaveCount(0);
  });

  test("explains an image-only PDF when OCR is disabled and rejects a corrupt PDF", async ({ page }) => {
    await page.goto("/tools/pdf-to-word");
    await page.locator('input[type="file"]').setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") });
    await expect(page.getByRole("alert").filter({ hasText: /does not look like a PDF/ })).toBeVisible();
    const doc = await PDFDocument.create();
    const image = await doc.embedPng(await picture(page, "SCANNED TEXT", 1800, 400));
    doc.addPage([700, 200]).drawImage(image, { x: 0, y: 0, width: 700, height: 200 });
    await page.locator('input[type="file"]').setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
    await page.getByRole("combobox", { name: "Read PDF content", exact: true }).selectOption("text");
    await page.getByRole("button", { name: "Convert to Word", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: /No editable text was found/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download Word document", exact: true })).toHaveCount(0);
  });

  test("cancels while the PDF reader loads without leaving a stale result", async ({ page }) => {
    await page.goto("/tools/pdf-to-word");
    const original = await digitalPdf(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "cancel.pdf", mimeType: "application/pdf", buffer: original });
    let release!: () => void;
    const pause = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/pdfjs/pdf.worker.min.mjs", async (route) => { await pause; await route.continue().catch(() => undefined); });
    await page.getByRole("button", { name: "Convert to Word", exact: true }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click(); release();
    await expect(page.getByRole("button", { name: "Convert to Word", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Download Word document", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Remove cancel.pdf", exact: true }).click();
    await expect(page.getByRole("button", { name: "Convert to Word", exact: true })).toBeDisabled();
  });
});
