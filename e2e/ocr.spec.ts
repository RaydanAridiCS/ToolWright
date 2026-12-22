import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import AxeBuilder from "@axe-core/playwright";
import { trackRequests } from "./helpers";

async function printedImage(page: Page, text = "PRIVATE DOCUMENT 12345") {
  const uri = await page.evaluate((text) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1400;
    canvas.height = 300;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "black";
    context.font = "52px Arial";
    context.fillText(text, 50, 150);
    return canvas.toDataURL("image/png");
  }, text);
  return Buffer.from(uri.split(",")[1]!, "base64");
}

test.describe("Image to Text OCR", () => {
  test.setTimeout(120_000);

  test("reads actual pixels privately under production CSP and exports corrected text", async ({ page, baseURL }) => {
    const requests = trackRequests(page);
    const failures: string[] = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) failures.push(message.text()); });
    // Without this, axe can sample colours mid-way through the theme transition and report false contrast failures.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/tools/image-to-text");
    const png = await printedImage(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "private.png", mimeType: "image/png", buffer: png });
    await page.getByRole("button", { name: "Extract text", exact: true }).click();
    const output = page.getByRole("textbox", { name: "Recognized text", exact: true });
    await expect(output).toHaveValue(/PRIVATE DOCUMENT 12345/, { timeout: 90_000 });
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
    await page.screenshot({ path: "test-results/ocr-desktop-light.png", fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({ path: "test-results/ocr-mobile-light.png", fullPage: true });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
    await page.screenshot({ path: "test-results/ocr-mobile-dark.png", fullPage: true, animations: "disabled" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await output.fill("Corrected private text");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .txt", exact: true }).click()]);
    expect(download.suggestedFilename()).toBe("private.txt");
    const { readFile } = await import("node:fs/promises");
    expect(await readFile((await download.path())!, "utf8")).toBe("Corrected private text");
    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.all.filter((r) => r.method() !== "GET" && !r.url().includes("/_next/"))).toEqual([]);
    expect(failures).toEqual([]);
  });

  test("reads a two-page image-only PDF in order", async ({ page }) => {
    await page.goto("/tools/image-to-text");
    const doc = await PDFDocument.create();
    for (const text of ["FIRST PAGE 12345", "SECOND PAGE 67890"]) {
      const image = await doc.embedPng(await printedImage(page, text));
      const sheet = doc.addPage([700, 150]);
      sheet.drawImage(image, { x: 0, y: 0, width: 700, height: 150 });
    }
    await page.locator('input[type="file"]').setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
    await page.getByRole("button", { name: "Extract text", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Recognized text", exact: true })).toHaveValue(/Page 1[\s\S]*FIRST PAGE 12345[\s\S]*Page 2[\s\S]*SECOND PAGE 67890/, { timeout: 90_000 });
  });

  test("a long scan can be stopped, and the finished pages are kept", async ({ page }) => {
    await page.goto("/tools/image-to-text");
    const doc = await PDFDocument.create();
    const picture = await doc.embedPng(await printedImage(page, "MADE UP PAGE 24680"));
    for (let i = 0; i < 40; i++) doc.addPage([700, 150]).drawImage(picture, { x: 0, y: 0, width: 700, height: 150 });
    await page.locator('input[type="file"]').setInputFiles({ name: "long-scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
    await expect(page.getByText(/^Reading 40 pages takes a while\./)).toBeVisible();
    await page.getByRole("button", { name: "Extract text", exact: true }).click();
    const stop = page.getByRole("button", { name: /^Stop and keep \d+ pages?$/ });
    await expect(page.getByText(/^Reading page \d+ of 40, (about \d+ minutes?|less than a minute) left$/).first()).toBeVisible({ timeout: 90_000 });
    await stop.click();
    const note = page.getByText(/^Stopped after page \d+ of 40\. The finished pages are kept below\.$/);
    await expect(note).toBeVisible({ timeout: 10_000 });
    const pages = Number(/page (\d+) of/.exec(await note.innerText())![1]);
    expect(pages).toBeLessThan(40);
    const text = await page.getByRole("textbox", { name: "Recognized text", exact: true }).inputValue();
    expect(text.match(/MADE UP PAGE 24680/g)).toHaveLength(pages);
    await expect(page.getByRole("button", { name: "Download .txt", exact: true })).toBeEnabled();
  });

  test("reports a failed language download and allows a retry", async ({ page }) => {
    await page.goto("/tools/image-to-text");
    const png = await printedImage(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "scan.png", mimeType: "image/png", buffer: png });
    await page.route("**/ocr/lang/**", (route) => route.abort());
    await page.getByRole("button", { name: "Extract text", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: /recognition failed/i })).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole("button", { name: "Extract text", exact: true })).toBeEnabled();
  });

  for (const language of ["ara", "eng+ara"]) test(`reads Arabic using the locally served ${language} model`, async ({ page }) => {
    await page.goto("/tools/image-to-text");
    const png = await printedImage(page, "مرحبا بالعالم");
    await page.locator('input[type="file"]').setInputFiles({ name: "arabic.png", mimeType: "image/png", buffer: png });
    await page.getByRole("combobox", { name: "Document language", exact: true }).selectOption(language);
    await page.getByRole("button", { name: "Extract text", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Recognized text", exact: true })).toHaveValue(/مرحبا/, { timeout: 90_000 });
  });

  test("handles invalid images and cancellation, and fits a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/tools/image-to-text");
    await expect(page.getByRole("button", { name: "Extract text", exact: true })).toBeDisabled();
    await page.locator('input[type="file"]').setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
    await expect(page.getByRole("alert").filter({ hasText: /image|decode/i })).toBeVisible();
    const png = await printedImage(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "scan.png", mimeType: "image/png", buffer: png });
    await page.getByRole("button", { name: "Extract text", exact: true }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByRole("button", { name: "Extract text", exact: true })).toBeEnabled();
    await expect(page.getByRole("textbox", { name: "Recognized text", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
