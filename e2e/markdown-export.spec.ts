import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync, strFromU8 } from "fflate";
import { PDFDocument } from "pdf-lib";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

function watchCsp(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) errors.push(message.text()); });
  return errors;
}

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  return { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile((await file.path())!)) };
}

test.describe("Markdown to PDF and Word", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("makes a PDF with a preview under the production CSP, sending nothing", async ({ page, baseURL }) => {
    const requests = trackRequests(page), cspErrors = watchCsp(page);
    await page.goto("/tools/markdown-to-pdf");
    const editor = page.getByRole("textbox", { name: "Markdown" });
    await editor.fill("# Private plan 4417\n\nSome **bold** text and a [link](https://example.com).\n\n| A | B |\n| - | -: |\n| 1 | 2 |\n");
    await page.getByRole("button", { name: "Create PDF" }).click();
    await expect(page.getByText("Done! Your file is ready.")).toBeVisible();
    await expect(page.getByRole("img", { name: "Preview of the first page of the PDF" })).toBeVisible();
    const { name, bytes } = await download(page);
    expect(name).toBe("private-plan-4417.pdf");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Private plan 4417");

    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.containing("4417")).toEqual([]);
    expect(requests.all.filter((request) => request.method() !== "GET")).toEqual([]);
    expect(cspErrors).toEqual([]);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("prints Cyrillic and Arabic with the site's own fonts, reports emoji and refuses Hindi", async ({ page, baseURL }) => {
    const requests = trackRequests(page);
    await page.goto("/tools/markdown-to-pdf");
    const editor = page.getByRole("textbox", { name: "Markdown" });
    await editor.fill("# Привет\n\nГотово ✅");
    await page.getByRole("button", { name: "Create PDF" }).click();
    await expect(page.getByText("Done! Your file is ready.")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Left out 1 character" })).toContainText("✅");
    expect(requests.all.some((request) => request.url().includes("/fonts/noto-sans/"))).toBe(true);
    expect(requests.external(baseURL!)).toEqual([]);

    await editor.fill("# تقرير\n\nمرحبا بالعالم 2024");
    await page.getByRole("button", { name: "Create PDF" }).click();
    await expect(page.getByText("Done! Your file is ready.")).toBeVisible();
    expect(requests.all.some((request) => request.url().includes("/fonts/ibm-plex-sans-arabic/"))).toBe(true);
    const { bytes } = await download(page);
    expect((await PDFDocument.load(bytes)).getTitle()).toBe("تقرير");
    expect(requests.external(baseURL!)).toEqual([]);

    await editor.fill("नमस्ते दुनिया");
    await page.getByRole("button", { name: "Create PDF" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Markdown to Word" })).toBeVisible();
  });

  test("makes a Word document in a worker under the production CSP, sending nothing", async ({ page, baseURL }) => {
    const requests = trackRequests(page), cspErrors = watchCsp(page);
    await page.goto("/tools/markdown-to-word");
    await page.getByRole("button", { name: "Sample" }).click();
    await page.getByRole("textbox", { name: "Title" }).fill("Release notes");
    await page.getByRole("button", { name: "Create Word document" }).click();
    await expect(page.getByText("Done! Your file is ready.")).toBeVisible();
    await expect(page.getByText(/2 headings, 1 table/)).toBeVisible();
    const { name, bytes } = await download(page);
    expect(name).toBe("release-notes.docx");
    const files = unzipSync(bytes);
    const body = strFromU8(files["word/document.xml"]!);
    expect(body).toContain('<w:pStyle w:val="Heading1"/>');
    expect(body).toContain("Project update");
    expect(strFromU8(files["docProps/core.xml"]!)).toContain("<dc:title>Release notes</dc:title>");

    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.all.filter((request) => request.method() !== "GET")).toEqual([]);
    expect(cspErrors).toEqual([]);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  });
});
