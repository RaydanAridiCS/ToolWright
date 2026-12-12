import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { getPdfInfo } from "../packages/core/src/pdf";
import { extractPdfImages } from "../packages/core/src/extract-pdf-images";
import { sampleDocxReport, simpleDocx } from "../packages/tools/tests/fixtures/docx";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

test.describe("Word to PDF", () => {
  test("converts a .docx report with images, table, list, link and page break, previews first pages, hands off and sends nothing", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const requests = trackRequests(page);
    const cspErrors: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused to/i.test(message.text())) cspErrors.push(message.text());
    });

    for (const route of ["/tools/word-to-pdf", "/tools/pdf-to-word", "/tools/markdown-to-pdf", "/tools/merge-pdf", "/category/pdf"]) {
      const res = await page.request.get(route);
      expect(res.status(), route).toBe(200);
    }

    await page.goto("/tools/word-to-pdf");
    await expect(page.getByRole("heading", { name: "Word to PDF", exact: true })).toBeVisible();

    await page.locator('input[type="file"]').setInputFiles({
      name: "report.docx",
      mimeType: DOCX,
      buffer: Buffer.from(sampleDocxReport()),
    });

    await page.getByRole("button", { name: "Convert to PDF", exact: true }).click();
    await expect(page.getByText(/2 pages, 2 images/)).toBeVisible({ timeout: 20_000 });

    // Preview of the first pages renders real raster images via PDF.js.
    const page1Preview = page.getByRole("img", { name: "Preview of page 1 of report.pdf" });
    const page2Preview = page.getByRole("img", { name: "Preview of page 2 of report.pdf" });
    await expect(page1Preview).toBeVisible({ timeout: 20_000 });
    await expect(page2Preview).toBeVisible({ timeout: 20_000 });
    expect(await page1Preview.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(100);

    // Download and verify the real PDF output.
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("report.pdf");
    const pdfBytes = new Uint8Array(await readFile((await download.path())!));
    expect(Buffer.from(pdfBytes.subarray(0, 5)).toString("ascii")).toBe("%PDF-");

    const info = await getPdfInfo(pdfBytes);
    expect(info.pageCount).toBe(2);
    expect(info.title).toBe("Quarterly Operations Report");
    const images = await extractPdfImages(pdfBytes);
    expect(images.images).toHaveLength(2);

    // Turn off manual page breaks and confirm the appendix flows onto page 1.
    await page.getByRole("switch", { name: /Keep page breaks/ }).click();
    await page.getByRole("button", { name: "Convert to PDF", exact: true }).click();
    await expect(page.getByText(/1 page, 2 images/)).toBeVisible({ timeout: 20_000 });

    // Privacy, CSP and WCAG checks in light + dark themes at 360px mobile width.
    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.all.filter((request) => request.method() !== "GET" && !request.url().includes("/_next/"))).toEqual([]);
    expect(cspErrors).toEqual([]);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // Hand-off to Compress PDF carries the finished PDF in memory.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("button", { name: "Compress", exact: true }).click();
    await expect(page).toHaveURL(/\/tools\/compress-pdf/);
    await expect(page.getByText("report.pdf")).toBeVisible({ timeout: 15_000 });
  });

  test("converts multiple .docx files into one PDF each and bundles them as a ZIP", async ({ page }) => {
    await page.goto("/tools/word-to-pdf");
    await page.locator('input[type="file"]').setInputFiles([
      { name: "alpha.docx", mimeType: DOCX, buffer: Buffer.from(simpleDocx("Alpha Memo", "First document body.")) },
      { name: "beta.docx", mimeType: DOCX, buffer: Buffer.from(simpleDocx("Beta Memo", "Second document body.")) },
    ]);

    await page.getByRole("button", { name: "Convert 2 files to PDF", exact: true }).click();
    await expect(page.getByText("Converted 2 Word documents to PDF.")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("alpha.pdf").first()).toBeVisible();
    await expect(page.getByText("beta.pdf").first()).toBeVisible();

    const [zipDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download all as ZIP", exact: true }).click(),
    ]);
    expect(zipDownload.suggestedFilename()).toBe("word-to-pdf.zip");
    const zipBytes = new Uint8Array(await readFile((await zipDownload.path())!));
    const entries = unzipSync(zipBytes);
    expect(Object.keys(entries).sort()).toEqual(["alpha.pdf", "beta.pdf"]);
    expect(Buffer.from(entries["alpha.pdf"]!.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
    expect(Buffer.from(entries["beta.pdf"]!.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  });

  test("explains unsupported pre-2007 .doc files and unsupported scripts cleanly", async ({ page }) => {
    await page.goto("/tools/word-to-pdf");

    await page.locator('input[type="file"]').setInputFiles({
      name: "legacy.doc",
      mimeType: "application/msword",
      buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    });
    await page.getByRole("button", { name: "Convert to PDF", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "save it as .docx" })).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "Clear all" }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: "arabic.docx",
      mimeType: DOCX,
      buffer: Buffer.from(simpleDocx("تقرير", "مرحبا بالعالم")),
    });
    await page.getByRole("button", { name: "Convert to PDF", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: /cannot print yet/i })).toBeVisible({ timeout: 15_000 });
  });
});
