import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";
import { trackRequests } from "./helpers";

const URL = "/tools/passport-photo-maker";

/** A made-up "person": a red head on a gray wall. The head goes from y = 400 to y = 900 in a photo of 1200 x 1600. */
async function openPhoto(page: Page, type: "image/png" | "image/jpeg" = "image/png") {
  const base64 = await page.evaluate((mime) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1600;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#c8c8c8";
    ctx.fillRect(0, 0, 1200, 1600);
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(430, 400, 340, 500);
    return canvas.toDataURL(mime).split(",")[1]!;
  }, type);
  await page.locator('input[type="file"]').first().setInputFiles({ name: "made-up.png", mimeType: type, buffer: Buffer.from(base64, "base64") });
  await expect(page.getByTestId("passport-surface")).toBeVisible();
}

/** Moves a line to a height with the arrow keys only. */
async function moveLine(page: Page, name: string, to: number) {
  const line = page.getByRole("slider", { name });
  await line.focus();
  for (let i = 0; i < 300; i++) {
    const away = to - Number(await line.getAttribute("aria-valuenow"));
    if (away === 0) return;
    await page.keyboard.press(`${Math.abs(away) >= 50 ? "Control+" : Math.abs(away) >= 10 ? "" : "Alt+"}Arrow${away > 0 ? "Down" : "Up"}`);
  }
  throw new Error(`The line ${name} did not reach ${to}.`);
}

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  return { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile(await file.path())) };
}

/** Size of a saved picture, and the first and last red row and column in it. */
async function redBox(page: Page, bytes: Uint8Array, mime: string) {
  return page.evaluate(
    async ([base64, type]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64!), (c) => c.charCodeAt(0))], { type }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      const box = { width: bitmap.width, height: bitmap.height, top: Infinity, bottom: -1, left: Infinity, right: -1 };
      for (let i = 0; i < data.length; i += 4) {
        if (data[i]! < 200 || data[i + 1]! > 110) continue;
        const [x, y] = [(i / 4) % bitmap.width, Math.floor(i / 4 / bitmap.width)];
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y);
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x);
      }
      return box;
    },
    [Buffer.from(bytes).toString("base64"), mime] as const,
  );
}

const jpegDpi = (bytes: Uint8Array) => (bytes[13] === 1 ? bytes[14]! * 256 + bytes[15]! : null);

test.describe("Passport Photo Maker", () => {
  test("the head has the right height on the saved photo, and the resolution is in the file", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(URL);
    await page.getByLabel("Size", { exact: true }).selectOption({ label: "United Kingdom: passport, paper form" });
    await openPhoto(page);
    await moveLine(page, "Top of the head", 400);
    await moveLine(page, "Chin", 900);
    const measured = page.getByRole("region", { name: "Measurements" });
    await expect(measured).toContainText("31.5 mm, the page asks for 29 to 34 mm (fits)");

    for (const [dpi, width, height] of [[300, 413, 531], [600, 827, 1063]] as const) {
      await page.getByText(`${dpi} dpi`, { exact: true }).click();
      await page.getByRole("button", { name: "Make the photo" }).click();
      const { name, bytes } = await download(page);
      expect(name).toBe("made-up-uk.jpg");
      expect(jpegDpi(bytes)).toBe(dpi);
      const box = await redBox(page, bytes, "image/jpeg");
      expect([box.width, box.height]).toEqual([width, height]);
      expect(((box.bottom - box.top + 1) / dpi) * 25.4).toBeCloseTo(31.5, 0); // millimetres on paper
      expect(Math.abs(box.left - (width - 1 - box.right))).toBeLessThanOrEqual(3); // in the middle
    }
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET")).toEqual([]);
  });

  test("a sheet prints every photo at its real size, as PDF and as JPEG", async ({ page }) => {
    await page.goto(URL);
    await openPhoto(page);
    await page.getByText("A4", { exact: true }).click();
    await page.getByLabel("Number of photos").fill("8");
    await expect(page.getByRole("status").filter({ hasText: "cutting marks" })).toHaveText("8 photos of 35 mm × 45 mm with cutting marks.");
    await page.getByRole("button", { name: "Make a PDF" }).click();
    const pdf = await download(page);
    const doc = await PDFDocument.load(pdf.bytes);
    expect(doc.getPageCount()).toBe(1);
    const mm = (points: number) => (points * 25.4) / 72;
    const size = doc.getPage(0).getSize();
    expect([mm(size.width), mm(size.height)].map((n) => Math.round(n * 100) / 100).sort((a, b) => a - b)).toEqual([210, 297]);
    const contents = doc.getPage(0).node.Contents()!;
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
    const text = streams.map((s) => inflateSync((s as PDFRawStream).contents).toString("latin1")).join("\n");
    // Every photo is placed by several matrices in a row (move, scale, ...). None of them turns, so the sizes multiply.
    const drawn = [...text.matchAll(/q\s([^q]*?)\/\S+ Do/g)].map((block) => {
      const steps = [...block[1]!.matchAll(/([\d.-]+) 0 0 ([\d.-]+) [\d.-]+ [\d.-]+ cm/g)];
      return [mm(steps.reduce((n, m) => n * Number(m[1]), 1)), mm(steps.reduce((n, m) => n * Number(m[2]), 1))];
    });
    expect(drawn).toHaveLength(8);
    for (const [w, h] of drawn) {
      expect(w).toBeCloseTo(35, 3);
      expect(h).toBeCloseTo(45, 3);
    }

    await page.getByText("10 × 15 cm", { exact: true }).click();
    await page.getByLabel("Number of photos").fill("");
    await page.getByRole("button", { name: "Make a JPEG" }).click();
    const jpeg = await download(page);
    expect(jpeg.name).toBe("made-up-sheet.jpg");
    expect(jpegDpi(jpeg.bytes)).toBe(300);
    const sheet = await redBox(page, jpeg.bytes, "image/jpeg");
    expect([sheet.width, sheet.height]).toEqual([1181, 1772]); // 100 x 150 mm
  });

  test("every size names its official page and the day it was read, and nothing is promised", async ({ page }) => {
    await page.goto(URL);
    const select = page.getByLabel("Size", { exact: true });
    await expect(select).toBeVisible();
    const names = await select.locator("option").allTextContents();
    expect(names.length).toBeGreaterThanOrEqual(11);
    for (const name of names.filter((n) => n !== "Custom size")) {
      await select.selectOption({ label: name });
      await expect(page.getByRole("link", { name: "Official page" })).toHaveAttribute("href", /^https:\/\//);
      await expect(page.getByText(/read on December 17, 2026\. Rules change/)).toBeVisible();
    }
    expect(await page.locator("main").innerText()).not.toMatch(/guarantee|approved by|will be accepted/i);
    await expect(page.getByText(/The office that receives the photo decides whether it is accepted\. This tool only crops/)).toBeVisible();
  });

  test("custom sizes, inches, a file limit, and what does not fit", async ({ page }) => {
    await page.goto(URL);
    await openPhoto(page);
    await page.getByLabel("Size", { exact: true }).selectOption({ label: "Custom size" });
    await page.getByText("inches", { exact: true }).click();
    await page.getByLabel("Width").fill("2");
    await page.getByLabel("Height").fill("2");
    await expect(page.getByText("2 in × 2 in, 600 × 600 px")).toBeVisible();
    await expect(page.getByRole("slider", { name: "Chin" })).toHaveCount(0);
    await page.getByRole("switch", { name: "Keep the file under a size" }).click();
    await page.getByLabel("Largest file").fill("12");
    await page.getByRole("button", { name: "Make the photo" }).click();
    const small = await download(page);
    expect(small.bytes.length).toBeLessThanOrEqual(12_000);
    expect(await redBox(page, small.bytes, "image/jpeg")).toMatchObject({ width: 600, height: 600 });
    await page.getByLabel("Largest file").fill("1");
    await page.getByRole("button", { name: "Make the photo" }).click();
    await expect(page.getByText(/At 600 × 600 px the smallest file is \d+ kB/)).toBeVisible();

    await page.getByLabel("Width").fill("50");
    await expect(page.getByText("Type a width and a height between 0.4 and 5.9 inches.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Make the photo" })).toBeDisabled();
    await page.getByLabel("Width").fill("5.8");
    await page.getByLabel("Height").fill("5.8");
    await expect(page.getByText("This photo is too large for the paper.")).toBeVisible();
  });

  test("says when there is too little space around the head, and refuses an empty corner", async ({ page }) => {
    await page.goto(URL);
    await openPhoto(page);
    await page.getByLabel("Size", { exact: true }).selectOption({ label: "Denmark: passport" });
    await moveLine(page, "Top of the head", 20);
    await moveLine(page, "Chin", 1560);
    await expect(page.getByText(/does not fit/)).toBeVisible();
    await expect(page.getByText(/The tool does not add background/)).toBeVisible();
    await page.getByLabel(/^Straighten/).fill("10");
    await expect(page.getByText(/A corner of the frame is outside the tilted photo/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Make the photo" })).toBeDisabled();
    for (let i = 0; i < 12; i++) await page.getByRole("button", { name: "Make the frame smaller" }).click();
    await expect(page.getByRole("button", { name: "Make the photo" })).toBeEnabled();
  });

  test("the lines and the frame move by touch on a small screen", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto(URL);
    await openPhoto(page, "image/jpeg");
    const chin = page.getByRole("slider", { name: "Chin" });
    const before = Number(await chin.getAttribute("aria-valuenow"));
    await chin.scrollIntoViewIfNeeded();
    const box = (await chin.boundingBox())!;
    const client = await context.newCDPSession(page);
    const [x, y] = [box.x + box.width * 0.7, box.y + box.height / 2];
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const d of [10, 20, 30]) await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + d }] });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect(Number(await chin.getAttribute("aria-valuenow"))).toBeGreaterThan(before + 80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await context.close();
  });
});
