import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function makeStatementPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const drawRow = (
    page: ReturnType<PDFDocument["addPage"]>,
    y: number,
    cols: [string, string, string, string],
    isHeader: boolean,
  ) => {
    const font = isHeader ? bold : regular;
    const size = 10;
    page.drawText(cols[0], { x: 48, y, size, font });
    page.drawText(cols[1], { x: 140, y, size, font });
    page.drawText(cols[2], { x: 290, y, size, font });
    const w = font.widthOfTextAtSize(cols[3], size);
    page.drawText(cols[3], { x: 540 - w, y, size, font });
  };

  const p1 = doc.addPage([595, 842]);
  p1.drawText("Monthly Statement", { x: 48, y: 780, size: 16, font: bold });
  drawRow(p1, 730, ["Date", "Account ID", "Ref", "Amount"], true);
  drawRow(p1, 710, ["2026-12-01", "4532019482716394", "00481", "12.50"], false);
  drawRow(p1, 690, ["2026-12-02", "4532019482716394", "00482", "1234.50"], false);

  const p2 = doc.addPage([595, 842]);
  drawRow(p2, 760, ["Date", "Account ID", "Ref", "Amount"], true);
  drawRow(p2, 740, ["2026-12-03", "4532019482716394", "00483", "-45.00"], false);
  drawRow(p2, 720, ["2026-12-04", "4532019482716394", "00484", "$99.95"], false);

  return Buffer.from(await doc.save());
}

async function makeBlankScanPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  return Buffer.from(await doc.save());
}

test.describe("PDF to Excel & CSV", () => {
  test("detects multi-page statement tables, merges pages, nudges column divider with keyboard, exports valid .xlsx and CSV with zero leaks", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const requests = trackRequests(page);
    const cspErrors: string[] = [];
    page.on("console", (msg) => {
      if (/Content Security Policy|Refused to/i.test(msg.text())) cspErrors.push(msg.text());
    });

    for (const route of ["/tools/pdf-to-excel", "/tools/ocr-pdf", "/category/pdf"]) {
      const res = await page.request.get(route);
      expect(res.status(), route).toBe(200);
    }

    await page.goto("/tools/pdf-to-excel");
    await expect(page.getByRole("heading", { name: "PDF to Excel & CSV", exact: true })).toBeVisible();

    await page.locator('input[type="file"]').setInputFiles({
      name: "statement.pdf",
      mimeType: "application/pdf",
      buffer: await makeStatementPdf(),
    });

    await expect(page.getByText(/Found 2 tables across 2 pages/)).toBeVisible({ timeout: 20_000 });

    // Merge the page 2 continuation into page 1 (dropping repeated header automatically).
    await page.getByRole("button", { name: "Merge with previous table" }).click();
    await expect(page.getByText(/Found 1 table across 2 pages/)).toBeVisible();
    await expect(page.getByText(/5 rows · 4 columns/)).toBeVisible();

    // Keyboard-nudge a column divider and confirm aria-valuenow updates.
    const slider = page.getByRole("slider", { name: /Column divider 1/ });
    const before = Number(await slider.getAttribute("aria-valuenow"));
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    const after = Number(await slider.getAttribute("aria-valuenow"));
    expect(after).toBeGreaterThan(before);
    await page.getByRole("button", { name: "Reset columns" }).click();

    // Download Excel (.xlsx) and verify real OpenXML contents preserve leading zeros & 16-digit IDs.
    const [xlsxDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download Excel (.xlsx)" }).click(),
    ]);
    expect(xlsxDownload.suggestedFilename()).toBe("statement-tables.xlsx");
    const xlsxBytes = new Uint8Array(await readFile((await xlsxDownload.path())!));
    const entries = unzipSync(xlsxBytes);
    const sheetXml = strFromU8(entries["xl/worksheets/sheet1.xml"]!);
    expect(sheetXml).toContain('<c r="B2" t="inlineStr"><is><t xml:space="preserve">4532019482716394</t></is></c>');
    expect(sheetXml).toContain('<c r="C2" t="inlineStr"><is><t xml:space="preserve">00481</t></is></c>');
    expect(sheetXml).toContain('<c r="D2" t="n"><v>12.5</v></c>');

    // Switch CSV decimal separator to comma and verify downloaded CSV.
    await page.getByRole("radiogroup", { name: "CSV decimal separator" }).getByText("Comma (12,50)").click();
    const [csvDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download CSV" }).click(),
    ]);
    expect(csvDownload.suggestedFilename()).toBe("statement-table.csv");
    const csvText = await readFile((await csvDownload.path())!, "utf8");
    expect(csvText).toContain("2026-12-01;4532019482716394;00481;12,50");
    expect(csvText).toContain("2026-12-04;4532019482716394;00484;$99.95");

    // Privacy, CSP and WCAG checks in light + dark mode at 360px.
    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.all.filter((r) => r.method() !== "GET" && !r.url().includes("/_next/"))).toEqual([]);
    expect(cspErrors).toEqual([]);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("explains that scanned PDFs need OCR first and links to OCR PDF", async ({ page }) => {
    await page.goto("/tools/pdf-to-excel");
    await page.locator('input[type="file"]').setInputFiles({
      name: "scan.pdf",
      mimeType: "application/pdf",
      buffer: await makeBlankScanPdf(),
    });
    await expect(page.getByText(/looks like a scan/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("link", { name: "make the PDF searchable with OCR PDF" })).toHaveAttribute("href", "/tools/ocr-pdf");
  });
});
