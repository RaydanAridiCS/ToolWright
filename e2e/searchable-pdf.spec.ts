import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PDFDocument, degrees } from "pdf-lib";
import { displayToPageSpace } from "../packages/core/src/pdf";
import { openPdfForRead as openPdf } from "../packages/core/tests/pdf-reader";
import { trackRequests } from "./helpers";

const coreRequire = createRequire(resolve("packages/core/package.json"));

async function scan(page: Page, words: string[], rotations = [0]) {
  const doc = await PDFDocument.create();
  doc.setTitle("Private scanned document");
  for (const [index, text] of words.entries()) {
    const png = await page.evaluate((text) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1400; canvas.height = 300;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white"; ctx.fillRect(0, 0, 1400, 300);
      ctx.fillStyle = "black"; ctx.font = "52px Arial"; ctx.fillText(text, 50, 150);
      return canvas.toDataURL("image/png").split(",")[1]!;
    }, text);
    const rotation = rotations[index] ?? 0;
    const swap = rotation === 90 || rotation === 270;
    const width = swap ? 150 : 700, height = swap ? 700 : 150;
    const sheet = doc.addPage([width + 40, height + 60]);
    sheet.setCropBox(20, 30, width, height);
    sheet.setRotation(degrees(rotation));
    const image = await doc.embedPng(Buffer.from(png, "base64"));
    const at = displayToPageSpace(sheet.getCropBox(), rotation, 0, 0);
    sheet.drawImage(image, { x: at.x, y: at.y, width: 700, height: 150, rotate: degrees(at.rotate) });
  }
  return Buffer.from(await doc.save());
}

async function rendered(bytes: Uint8Array, pageNumber: number) {
  const pdf = await openPdf(bytes);
  try {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.5 });
    const pdfRequire = createRequire(coreRequire.resolve("pdfjs-dist/package.json"));
    const { createCanvas } = pdfRequire("@napi-rs/canvas");
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
    return canvas.toBuffer("image/png") as Buffer;
  } finally { await pdf.destroy(); }
}

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download searchable PDF", exact: true }).click()]);
  return { file, bytes: await readFile((await file.path())!) };
}

test.describe("Searchable PDF", () => {
  test.setTimeout(120_000);

  test("makes cropped and rotated scans searchable, with identical rendered pages and no uploads", async ({ page, baseURL }) => {
    const requests = trackRequests(page);
    const violations: string[] = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) violations.push(message.text()); });
    await page.goto("/tools/ocr-pdf");
    const original = await scan(page, ["FIRST PAGE 12345", "SECOND PAGE 67890", "THIRD PAGE 54321", "FOURTH PAGE 09876"], [0, 90, 180, 270]);
    await page.locator('input[type="file"]').setInputFiles({ name: "private.pdf", mimeType: "application/pdf", buffer: original });
    await page.getByRole("button", { name: "Make searchable PDF", exact: true }).click();
    const { file, bytes } = await download(page);
    expect(file.suggestedFilename()).toBe("private-searchable.pdf");
    const result = await PDFDocument.load(bytes);
    expect(result.getTitle()).toBe("Private scanned document");
    expect(result.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 180, 270]);
    const pdf = await openPdf(bytes);
    try {
      for (let index = 0; index < 4; index++) {
        const sheet = await pdf.getPage(index + 1);
        const content = await sheet.getTextContent();
        const text = content.items.map((item) => "str" in item ? item.str : "").join(" ");
        expect(text).toContain(["FIRST", "SECOND", "THIRD", "FOURTH"][index]);
        const first = content.items.find((item) => "str" in item && item.str.includes(["FIRST", "SECOND", "THIRD", "FOURTH"][index]!));
        expect(first && "transform" in first).toBe(true);
        if (first && "transform" in first) {
          const [x, y] = sheet.getViewport({ scale: 1 }).convertToViewportPoint(first.transform[4], first.transform[5]);
          expect(x).toBeGreaterThan(15); expect(x).toBeLessThan(40);
          expect(y).toBeGreaterThan(60); expect(y).toBeLessThan(90);
        }
        const before = await rendered(original, index + 1), after = await rendered(bytes, index + 1);
        expect(after.equals(before), `page ${index + 1} appearance`).toBe(true);
        if (index === 0) {
          await writeFile("test-results/searchable-before.png", before);
          await writeFile("test-results/searchable-after.png", after);
        }
      }
    } finally { await pdf.destroy(); }
    await writeFile("test-results/searchable-verified.pdf", bytes);
    // Independent Xpdf extraction when the tool is available on this machine.
    if (process.platform === "win32") {
      const xpdf = "C:/Program Files/Git/mingw64/bin/pdftotext.exe";
      const { existsSync } = await import("node:fs");
      if (existsSync(xpdf)) expect(execFileSync(xpdf, ["-enc", "UTF-8", "-raw", resolve("test-results/searchable-verified.pdf"), "-"], { encoding: "utf8" })).toContain("FIRST");
    }
    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.all.filter((request) => request.method() !== "GET" && !request.url().includes("/_next/"))).toEqual([]);
    expect(violations).toEqual([]);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
  });

  test("keeps an already searchable PDF byte-for-byte and skips model downloads", async ({ page }) => {
    const requests = trackRequests(page);
    await page.goto("/tools/ocr-pdf");
    const doc = await PDFDocument.create();
    doc.addPage().drawText("Already searchable 12345");
    const original = Buffer.from(await doc.save());
    await page.locator('input[type="file"]').setInputFiles({ name: "text.pdf", mimeType: "application/pdf", buffer: original });
    await page.getByRole("button", { name: "Make searchable PDF", exact: true }).click();
    await expect(page.getByText("Every page already contains text. Your original PDF is ready to download.")).toBeVisible();
    expect((await download(page)).bytes.equals(original)).toBe(true);
    expect(requests.all.filter((request) => request.url().includes("/ocr/lang/"))).toEqual([]);
  });

  for (const language of ["ara", "eng+ara"]) test(`preserves Arabic words and numbers with ${language} in the searchable PDF`, async ({ page }) => {
    await page.goto("/tools/ocr-pdf");
    const original = await scan(page, ["مرحبا 12345 بالعالم"]);
    await page.locator('input[type="file"]').setInputFiles({ name: "arabic.pdf", mimeType: "application/pdf", buffer: original });
    await page.getByRole("combobox", { name: "Document language", exact: true }).selectOption(language);
    await page.getByRole("button", { name: "Make searchable PDF", exact: true }).click();
    const { bytes } = await download(page);
    const arabicPath = `test-results/searchable-arabic-${language.replace("+", "-")}.pdf`;
    await writeFile(arabicPath, bytes);
    const pdf = await openPdf(bytes);
    try {
      const content = await (await pdf.getPage(1)).getTextContent();
      expect(content.items.map((item) => "str" in item ? item.str : "").join(" ")).toContain("مرحبا");
      expect(content.items.map((item) => "str" in item ? item.str : "").join(" ")).toContain("12345");
    } finally { await pdf.destroy(); }
    expect((await rendered(bytes, 1)).equals(await rendered(original, 1))).toBe(true);
    if (process.platform === "win32") {
      const xpdf = "C:/Program Files/Git/mingw64/bin/pdftotext.exe";
      const { existsSync } = await import("node:fs");
      if (existsSync(xpdf)) {
        const text = execFileSync(xpdf, ["-enc", "UTF-8", "-raw", resolve(arabicPath), "-"], { encoding: "utf8" });
        expect(text).toContain("مرحبا"); expect(text).toContain("بالعالم"); expect(text).toContain("12345");
      }
    }
  });

  test("adds OCR only to the scanned page in a mixed document", async ({ page }) => {
    await page.goto("/tools/ocr-pdf");
    const doc = await PDFDocument.load(await scan(page, ["SCANNED PAGE 12345"]));
    doc.addPage().drawText("Existing selectable text 67890");
    await page.locator('input[type="file"]').setInputFiles({ name: "mixed.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
    await page.getByRole("button", { name: "Make searchable PDF", exact: true }).click();
    await expect(page.getByText("Added searchable text to 1 of 2 pages. Skipped 1 page with existing text.")).toBeVisible();
    const { bytes } = await download(page);
    const pdf = await openPdf(bytes);
    try {
      const first = await (await pdf.getPage(1)).getTextContent();
      const second = await (await pdf.getPage(2)).getTextContent();
      expect(first.items.map((item) => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ")).toContain("SCANNED PAGE");
      expect(second.items.map((item) => "str" in item ? item.str : "").join(" ")).toBe("Existing selectable text 67890");
    } finally { await pdf.destroy(); }
  });

  test("reports a blank scan and returns the original without claiming recognized words", async ({ page }) => {
    await page.goto("/tools/ocr-pdf");
    const doc = await PDFDocument.create(); doc.addPage([300, 200]);
    const original = Buffer.from(await doc.save());
    await page.locator('input[type="file"]').setInputFiles({ name: "blank.pdf", mimeType: "application/pdf", buffer: original });
    await page.getByRole("button", { name: "Make searchable PDF", exact: true }).click();
    await expect(page.getByText(/No words were recognized on 1 page/)).toBeVisible();
    expect((await download(page)).bytes.equals(original)).toBe(true);
  });

  test("supports cancellation, file removal and narrow dark layout", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/tools/ocr-pdf");
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    const original = await scan(page, ["CANCEL THIS RUN"]);
    await page.locator('input[type="file"]').setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: original });
    await page.getByRole("button", { name: "Make searchable PDF", exact: true }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByRole("button", { name: "Make searchable PDF", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Download searchable PDF", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: "test-results/searchable-mobile-dark.png", fullPage: true, animations: "disabled" });
    await page.getByRole("button", { name: "Remove scan.pdf", exact: true }).click();
    await expect(page.getByRole("button", { name: "Make searchable PDF", exact: true })).toBeDisabled();
  });
});
