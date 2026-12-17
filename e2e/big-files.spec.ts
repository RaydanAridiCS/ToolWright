import { mkdtemp, open, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

const MB = 1024 * 1024;
let folder = "";

test.beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "toolwright-big-"));
});
test.afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

/** A one-page PDF of the given size. The extra bytes are an attachment-like stream that no page uses. */
async function bigPdf(name: string, megabytes: number) {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]).drawText(`Made-up page of ${name}`, { x: 30, y: 200, size: 14 });
  doc.context.register(doc.context.stream(new Uint8Array(megabytes * MB)));
  const path = join(folder, name);
  const file = await open(path, "w");
  await file.write(await doc.save({ useObjectStreams: false }));
  await file.close();
  return path;
}

const input = (page: Page) => page.locator('input[type="file"]').first();
const proceed = (page: Page) => page.getByRole("button", { name: "Continue anyway" });

test.describe("Big files", () => {
  test.skip(({ isMobile }) => isMobile, "the phone rule has its own test below");
  test.setTimeout(120_000);

  test("a 110 MB PDF asks first, by keyboard too, and then opens", async ({ page }) => {
    const path = await bigPdf("made-up-110.pdf", 110);
    await page.goto("/tools/rotate-pdf");
    await input(page).setInputFiles(path);
    await expect(page.getByText(/^This is a big file \(110\.\d MB\)\. Your device may slow down/)).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "This is a big file" })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await proceed(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("made-up-110.pdf").first()).toBeVisible({ timeout: 60_000 });
    await expect(proceed(page)).toHaveCount(0);
  });

  test("a PDF over 300 MB is refused with what to do instead", async ({ page }) => {
    const path = join(folder, "made-up-301.pdf");
    const file = await open(path, "w");
    await file.write("%PDF-1.7\n");
    await file.truncate(301 * MB);
    await file.close();
    for (const slug of ["rotate-pdf", "merge-pdf", "unlock-pdf"]) {
      await page.goto(`/tools/${slug}`);
      await input(page).setInputFiles(path);
      await expect(page.getByText(/made-up-301\.pdf: This file is 301 MB\. A PDF can be up to 300 MB here\. Split it/)).toBeVisible();
      await expect(proceed(page)).toHaveCount(0);
    }
  });

  test("Merge PDF counts its files together", async ({ page }) => {
    const paths = [await bigPdf("made-up-a.pdf", 60), await bigPdf("made-up-b.pdf", 60)];
    await page.goto("/tools/merge-pdf");
    await input(page).setInputFiles(paths);
    await expect(page.getByText(/^Together these files are big \(120\.\d MB\)/)).toBeVisible();
    const picker = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Choose another file" }).click();
    await (await picker).setFiles(paths);
    await proceed(page).click();
    await expect(page.getByText("made-up-a.pdf").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("made-up-b.pdf").first()).toBeVisible();
  });

  test("Encrypt File takes 240 MB and opens its own result again", async ({ page }) => {
    test.setTimeout(240_000);
    const path = join(folder, "made-up-240.bin");
    const file = await open(path, "w");
    await file.write("made-up start");
    await file.truncate(240 * MB);
    await file.close();
    await page.goto("/tools/encrypt-file");
    await input(page).setInputFiles(path);
    await expect(page.getByText("made-up-240.bin (240 MB)")).toBeVisible();

    const password = page.getByLabel("Password", { exact: true });
    await password.fill("made-up password 4711");
    await page.getByLabel("Confirm password").fill("made-up password 4711");
    await page.getByRole("button", { name: "Encrypt file" }).click();
    const save = async (name: string) => {
      const download = page.waitForEvent("download", { timeout: 120_000 });
      await page.getByRole("button", { name: /^Download/ }).or(page.getByRole("link", { name: /^Download/ })).first().click({ timeout: 120_000 });
      const target = join(folder, name);
      await (await download).saveAs(target);
      return target;
    };
    const encrypted = await save("made-up-240.bin.twenc");
    expect((await stat(encrypted)).size).toBeGreaterThan(240 * MB);

    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.getByRole("radio", { name: /Decrypt/ }).check({ force: true });
    await input(page).setInputFiles(encrypted);
    await password.fill("made-up password 4711");
    await page.getByRole("button", { name: "Decrypt file" }).click();
    const opened = await save("opened.bin");
    expect((await stat(opened)).size).toBe(240 * MB);
  });
});

test("a phone is asked from 50 MB on", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  // Chromium reports the memory of this computer, so the test sets what a phone would report.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "deviceMemory", { get: () => 4 }));
  const page = await context.newPage();
  await page.goto("/tools/compress-pdf");
  await page.getByRole("button", { name: /^Drop a PDF here/ }).scrollIntoViewIfNeeded(); // where the visitor is when choosing
  await input(page).setInputFiles(await bigPdf("made-up-phone.pdf", 60));
  await expect(page.getByText(/^This is a big file \(60\.\d MB\)/)).toBeVisible();
  await expect(proceed(page)).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await context.close();
});
