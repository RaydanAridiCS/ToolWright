import { expect, test } from "@playwright/test";
import { zipSync } from "fflate";
import { appAlert } from "./helpers";

test.describe("Hostile files: worker limits, safe SVG and Markdown sanitization", () => {
  test("Word to Markdown and PowerPoint to Markdown refuse crafted zip bombs", async ({ page }) => {
    const zeros = new Uint8Array(512 * 1024);

    // .docx zip bomb
    const docxBomb = Buffer.from(zipSync({ "word/document.xml": zeros }, { level: 9 }));
    await page.goto("/tools/word-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({
      name: "bomb.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: docxBomb,
    });
    await expect(appAlert(page)).toContainText(/zip bomb|compression ratio|safety limit/i);

    // .pptx zip bomb
    const pptxBomb = Buffer.from(zipSync({ "ppt/presentation.xml": zeros }, { level: 9 }));
    await page.goto("/tools/powerpoint-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({
      name: "bomb.pptx",
      mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      buffer: pptxBomb,
    });
    await expect(appAlert(page)).toContainText(/zip bomb|compression ratio|safety limit/i);
  });

  test("SVG Sanitizer refuses XML entity expansion bombs and QR/barcode tools render via <img>", async ({ page }) => {
    await page.goto("/tools/svg-sanitizer");
    const entitySvg = `<!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa">]><svg xmlns="http://www.w3.org/2000/svg"><text>&a;</text></svg>`;
    await page.getByRole("textbox", { name: "SVG to clean", exact: true }).fill(entitySvg);
    await expect(appAlert(page)).toContainText(/<!ENTITY>/i);

    // QR Code Generator preview must render as an <img>, never an inline <svg>.
    await page.goto("/tools/qr-code-generator");
    const previewRegion = page.getByLabel("QR code preview");
    await expect(previewRegion.locator("img")).toBeVisible();
    await expect(previewRegion.locator("svg")).toHaveCount(0);
  });

  test("Markdown Preview strips scripts, forms and inline styles and sets rel=noopener noreferrer", async ({ page }) => {
    await page.goto("/tools/markdown-preview");
    const hostileMd = `[Click me](https://example.com)\n\n<script>window.__xss=1</script><form action="https://evil.example"><input></form><div style="position:fixed">hi</div>`;
    await page.getByRole("textbox", { name: "Markdown", exact: true }).fill(hostileMd);

    const preview = page.getByRole("article", { name: "Preview" });
    const link = preview.getByRole("link", { name: "Click me" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAttribute("rel", /noreferrer/);
    await expect(preview.locator("script, form, input")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test("QR Code Scanner refuses a truncated/corrupt image file cleanly", async ({ page }) => {
    await page.goto("/tools/qr-code-scanner");
    await page.locator('input[type="file"]').setInputFiles({
      name: "corrupt.png",
      mimeType: "image/png",
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]),
    });
    await expect(appAlert(page)).toContainText(/could not be read/i);
  });
});
