import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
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
    await expect(proceed(page)).toBeVisible(); // assistive technology gets it a moment after it shows
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await proceed(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("made-up-110.pdf").first()).toBeVisible({ timeout: 60_000 });
    await expect(proceed(page)).toHaveCount(0);
  });

  test("the home page box hands a 200 MB video on without reading it, and the tool answers", async ({ page }) => {
    const path = join(folder, "made-up.mp4");
    const file = await open(path, "w");
    await file.write(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.from([0, 0, 2, 0]), Buffer.from("isomiso2")]));
    await file.truncate(200 * MB);
    await file.close();
    await page.goto("/");
    await input(page).setInputFiles(path);
    await page.getByRole("button", { name: /Video to GIF/ }).first().click();
    await expect(page).toHaveURL(/\/tools\/video-to-gif$/);
    // Only its first bytes are a video.
    await expect(page.getByText(/could not read “made-up\.mp4” as a video/)).toBeVisible({ timeout: 30_000 });
  });

  for (const [limit, slugs] of [
    [300, ["pdf-organizer", "insert-pdf-pages", "unlock-pdf"]],
    [500, ["rotate-pdf", "merge-pdf", "alternate-mix-pdf"]],
  ] as const) {
    test(`a PDF over ${limit} MB is refused with what to do instead`, async ({ page }) => {
      const size = limit + 1;
      const path = join(folder, `made-up-${size}.pdf`);
      const file = await open(path, "w");
      await file.write("%PDF-1.7\n");
      await file.truncate(size * MB);
      await file.close();
      for (const slug of slugs) {
        await page.goto(`/tools/${slug}`);
        await input(page).setInputFiles(path);
        await expect(page.getByText(new RegExp(`made-up-${size}\\.pdf: This file is ${size} MB\\. A PDF can be up to ${limit} MB here\\. Split it`))).toBeVisible();
        await expect(proceed(page)).toHaveCount(0);
      }
      await rm(path);
    });
  }

  test("a job can be cancelled while the page still works, and started again", async ({ page }) => {
    const path = await bigPdf("made-up-20.pdf", 20);
    // How long a job takes depends on the computer, so the test decides whether the worker hears of it at all.
    await page.addInitScript(() => {
      const state = window as unknown as { held?: boolean };
      window.Worker = class extends Worker {
        override postMessage(message: unknown, options?: never) {
          if (!state.held) super.postMessage(message, options);
        }
      };
    });
    const hold = (held: boolean) => page.evaluate((value) => void ((window as unknown as { held?: boolean }).held = value), held);
    await page.goto("/tools/rotate-pdf");
    await input(page).setInputFiles(path);
    const run = page.getByRole("button", { name: "Rotate PDF", exact: true });
    await expect(run).toBeEnabled({ timeout: 60_000 });
    await hold(true);
    await run.click();
    const cancel = page.getByRole("button", { name: "Cancel", exact: true });
    await expect(cancel).toBeVisible();
    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(run).toHaveCount(0); // it says "Working…" and cannot be pressed
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await page.getByRole("button", { name: /^Turn page 1 clockwise, now/ }).click();
    await expect(cancel).toHaveCount(0); // a change ends the job, because its result would be out of date
    await run.click();
    await cancel.click();
    await expect(page.getByText("Stopped. Nothing was saved.")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await hold(false);
    await run.click();
    await expect(page.getByText("Done! Your file is ready")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("Stopped. Nothing was saved.")).toHaveCount(0);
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

  /** A picture of one colour: a few hundred KB as a file, and four bytes for every pixel once it is open. */
  async function plainPicture(page: Page, width: number, height: number) {
    const bytes = await page.evaluate(
      async ([width, height]) => {
        const canvas = document.createElement("canvas");
        canvas.width = width!;
        canvas.height = height!;
        const context = canvas.getContext("2d")!;
        context.fillStyle = "teal";
        context.fillRect(0, 0, width!, height!);
        const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), "image/png"));
        canvas.width = canvas.height = 0;
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
      },
      [width, height],
    );
    return { name: `plain-${width}.png`, mimeType: "image/png", buffer: Buffer.from(bytes) };
  }

  test("Image Resizer asks before it opens 60 megapixels, and refuses over 100", async ({ page }) => {
    await page.goto("/tools/image-resizer");
    const picture = await plainPicture(page, 10_000, 6_000);
    await input(page).setInputFiles(picture);
    await expect(page.getByText(/^Opened and saved again, the largest picture takes about 458 MB of memory/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
    await proceed(page).click();
    await expect(page.getByRole("button", { name: "Download", exact: true }).first()).toBeVisible({ timeout: 60_000 });

    // Its header says how large it is, so it is refused before it takes any memory.
    picture.buffer.writeUInt32BE(12_000, 16);
    picture.buffer.writeUInt32BE(9_000, 20);
    await input(page).setInputFiles({ ...picture, name: "too-many-pixels.png" });
    await expect(page.getByText(/This image is 108\.0 megapixels, which exceeds the 100 megapixel browser limit/)).toBeVisible({ timeout: 30_000 });
  });

  test("Hash Generator reads 210 MB in parts, and the page still answers", async ({ page }) => {
    const path = join(folder, "made-up-210.bin");
    const file = await open(path, "w");
    await file.write("made-up start");
    await file.truncate(210 * MB);
    await file.close();
    const sum = createHash("sha256");
    for await (const part of createReadStream(path)) sum.update(part as Buffer);
    await page.goto("/tools/hash-generator");
    await page.getByRole("radio", { name: "File" }).check({ force: true });
    await input(page).setInputFiles(path);
    await proceed(page).click();
    await expect(page.getByText(sum.digest("hex"))).toBeVisible({ timeout: 90_000 });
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
