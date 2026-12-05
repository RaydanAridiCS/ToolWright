import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Three pages with a heading, emphasis, a list, a table, and a running header and page number on every page. */
async function reportPdf() {
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let number = 1; number <= 3; number++) {
    const page = doc.addPage([612, 792]);
    page.drawText("ACME confidential draft", { x: 48, y: 760, size: 9, font: normal });
    page.drawText(String(number), { x: 300, y: 30, size: 9, font: normal });
    if (number === 1) {
      page.drawText("Quarterly report", { x: 48, y: 690, size: 22, font: bold });
      page.drawText("Revenue grew in ", { x: 48, y: 650, size: 12, font: normal });
      page.drawText("every region", { x: 48 + normal.widthOfTextAtSize("Revenue grew in ", 12), y: 650, size: 12, font: bold });
      page.drawText("and the private figure is 98765.", { x: 48, y: 634, size: 12, font: normal });
      page.drawText("• Faster start-up", { x: 48, y: 600, size: 12, font: normal });
      page.drawText("• Smaller downloads", { x: 48, y: 584, size: 12, font: normal });
      for (const [index, cells] of [["Item", "Amount"], ["Apples", "12.50"], ["Pears", "10.00"]].entries()) {
        page.drawText(cells[0]!, { x: 48, y: 530 - index * 24, size: 12, font: index === 0 ? bold : normal });
        page.drawText(cells[1]!, { x: 300, y: 530 - index * 24, size: 12, font: index === 0 ? bold : normal });
      }
    } else page.drawText(`Page ${number} body text continues the report.`, { x: 48, y: 650, size: 12, font: normal });
  }
  return Buffer.from(await doc.save());
}

test.describe("PDF to Markdown", () => {
  test.setTimeout(120_000);

  test("converts headings, lists and tables, drops running headers and counts tokens, without uploads", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const requests = trackRequests(page), cspErrors: string[] = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) cspErrors.push(message.text()); });
    await page.goto("/tools/pdf-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: await reportPdf() });
    await page.getByRole("combobox", { name: "Read PDF content", exact: true }).selectOption("text");
    await page.getByRole("button", { name: "Convert to Markdown", exact: true }).click();
    const output = page.getByRole("textbox", { name: "Markdown", exact: true });
    await expect(output).toHaveValue(/# Quarterly report/);
    const markdown = await output.inputValue();
    expect(markdown).toContain("Revenue grew in **every region** and the private figure is 98765.");
    expect(markdown).toContain("- Faster start-up\n- Smaller downloads");
    expect(markdown).toContain("| **Item** | **Amount** |\n| --- | --- |\n| Apples | 12.50 |");
    expect(markdown).toContain("Page 3 body text continues the report.");
    expect(markdown).not.toContain("ACME confidential");
    await expect(page.getByTestId("markdown-tokens")).toHaveText(/^\d[\d,]*$/);

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .md", exact: true }).click()]);
    expect(download.suggestedFilename()).toBe("report.md");
    expect(await readFile((await download.path())!, "utf8")).toBe(markdown);

    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.containing("98765")).toEqual([]);
    expect(requests.all.filter((request) => request.method() !== "GET" && !request.url().includes("/_next/"))).toEqual([]);
    expect(requests.all.filter((request) => request.url().includes("/ocr/lang/"))).toEqual([]);
    expect(cspErrors).toEqual([]);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("marks pages and keeps running headers when asked", async ({ page }) => {
    await page.goto("/tools/pdf-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: await reportPdf() });
    await page.getByRole("combobox", { name: "Read PDF content", exact: true }).selectOption("text");
    await page.getByRole("switch", { name: /Remove repeated headers/ }).click();
    await page.getByRole("switch", { name: /Mark pages/ }).click();
    await page.getByRole("button", { name: "Convert to Markdown", exact: true }).click();
    const output = page.getByRole("textbox", { name: "Markdown", exact: true });
    await expect(output).toHaveValue(/<!-- page 2 -->/);
    expect(await output.inputValue()).toContain("ACME confidential draft");
  });
});
