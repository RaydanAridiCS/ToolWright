import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { trackRequests } from "./helpers";

test.describe("Invoice Generator", () => {
  test("computes totals, exports a real PDF with expected page count, round-trips JSON, and deletes saved local draft", async ({ page, request }) => {
    const tracker = trackRequests(page);
    const res = await page.goto("/tools/invoice-generator");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Invoice Generator", exact: true })).toBeVisible();

    // Update invoice number and line items to verify exact totals:
    // Item 1: 12 × 120.00 = 1440.00 @ 10% tax = 144.00
    // Item 2: 4 × 95.00 = 380.00 @ 0% tax = 0.00
    // Subtotal = $1,820.00, Total = $1,964.00
    await page.getByLabel("Invoice number", { exact: true }).fill("INV-E2E-42");
    await expect(page.getByTestId("invoice-subtotal")).toHaveText("$1,820.00");
    await expect(page.getByTestId("invoice-total")).toHaveText("$1,964.00");

    // URL must never carry invoice data.
    expect(new URL(page.url()).hash).toBe("");

    // Turn on opt-in browser storage, verify localStorage populated, then delete saved data.
    await page.getByText("Remember draft in this browser (off by default)").click();
    const stored = await page.evaluate(() => window.localStorage.getItem("tw-invoice-draft"));
    expect(stored).toContain("INV-E2E-42");

    await page.getByRole("button", { name: "Delete saved data" }).click();
    const afterDelete = await page.evaluate(() => window.localStorage.getItem("tw-invoice-draft"));
    expect(afterDelete).toBeNull();

    // Export JSON, modify form, re-import JSON and verify round-trip.
    const jsonDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON" }).click();
    const jsonDownload = await jsonDownloadPromise;
    const jsonPath = await jsonDownload.path();
    const jsonBytes = await readFile(jsonPath!);
    expect(jsonBytes.toString("utf8")).toContain("INV-E2E-42");

    await page.getByLabel("Invoice number", { exact: true }).fill("CHANGED-999");
    await page.locator('input[aria-label="Import invoice JSON file"]').setInputFiles({
      name: "INV-E2E-42.json",
      mimeType: "application/json",
      buffer: jsonBytes,
    });
    await expect(page.getByLabel("Invoice number", { exact: true })).toHaveValue("INV-E2E-42");

    // Generate PDF and verify page count and metadata.
    await page.getByRole("button", { name: "Generate PDF invoice" }).click();
    await expect(page.getByText("Done! Your file is ready.")).toBeVisible();

    const pdfDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const pdfDownload = await pdfDownloadPromise;
    expect(pdfDownload.suggestedFilename()).toBe("INV-E2E-42.pdf");
    const pdfPath = await pdfDownload.path();
    const pdfBytes = await readFile(pdfPath!);

    const pdfDoc = await PDFDocument.load(pdfBytes);
    expect(pdfDoc.getPageCount()).toBe(1);
    expect(pdfDoc.getTitle()).toBe("Invoice INV-E2E-42");

    // Verify zero outside requests.
    const origin = new URL(page.url()).origin;
    expect(tracker.external(origin)).toEqual([]);

    // Confirm HTTP 200 on every internal link on /tools/invoice-generator.
    const hrefs = await page.$$eval('a[href^="/"]', (els) =>
      Array.from(new Set(els.map((el) => el.getAttribute("href")!).filter((h) => h && !h.startsWith("//")))),
    );
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of hrefs) {
      const r = await request.get(href);
      expect(r.status(), `Link ${href} returned ${r.status()}`).toBe(200);
    }
  });
});
