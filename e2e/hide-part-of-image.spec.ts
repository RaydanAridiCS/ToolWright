import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { makeJpeg, trackRequests, withExifOrientation } from "./helpers";

const URL = "/tools/hide-part-of-image";
const input = (page: Page) => page.locator('input[type="file"]').first();
const surface = (page: Page) => page.getByTestId("cover-surface");
const field = (page: Page, name: string) => page.getByRole("group", { name: "Position and size of the selected cover" }).getByLabel(name);

interface Pixels {
  width: number;
  height: number;
  data: number[];
}

/** Decodes a picture in the browser and returns its RGBA values. */
async function pixelsOf(page: Page, bytes: Uint8Array, mime: string): Promise<Pixels> {
  return page.evaluate(
    async ([base64, type]) => {
      const blob = new Blob([Uint8Array.from(atob(base64!), (c) => c.charCodeAt(0))], { type });
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      return { width: bitmap.width, height: bitmap.height, data: [...ctx.getImageData(0, 0, bitmap.width, bitmap.height).data] };
    },
    [Buffer.from(bytes).toString("base64"), mime] as const,
  );
}

/** A picture in which neighbours differ a lot, so anything that is left of them shows. */
async function noisePng(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w!;
      canvas.height = h!;
      const ctx = canvas.getContext("2d")!;
      const image = ctx.createImageData(w!, h!);
      for (let i = 0; i < w! * h!; i++) image.data.set([(i * 73) % 251, (i * 151) % 241, (i * 199) % 239, 255], i * 4);
      ctx.putImageData(image, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1]!;
    },
    [width, height],
  );
  return Buffer.from(base64, "base64");
}

async function typeBox(page: Page, box: { left: number; top: number; width: number; height: number }) {
  await page.getByRole("button", { name: "Add cover" }).click();
  // Small first, so that no step is pushed back by an edge.
  await field(page, "Width").fill("1");
  await field(page, "Height").fill("1");
  await field(page, "From left").fill(String(box.left));
  await field(page, "From top").fill(String(box.top));
  await field(page, "Width").fill(String(box.width));
  await field(page, "Height").fill(String(box.height));
}

async function save(page: Page, name: RegExp = /^Cover and save/) {
  await page.getByRole("button", { name }).click();
  const button = page.getByRole("button", { name: "Download", exact: true });
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return { name: download.suggestedFilename(), bytes: new Uint8Array(await readFile(await download.path())) };
}

const at = (p: Pixels, x: number, y: number) => p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4);

test.describe("Hide Parts of an Image", () => {
  test("replaces every covered pixel in the saved PNG and leaves the others as they were", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(URL);
    const png = await noisePng(page, 320, 200);
    const before = await pixelsOf(page, png, "image/png");
    await input(page).setInputFiles({ name: "made-up.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("button", { name: "Cover and save" })).toBeDisabled();
    const box = { left: 41, top: 33, width: 97, height: 59 };
    await typeBox(page, box);
    await page.getByLabel("Color of solid covers").fill("#123456");
    const saved = await save(page);
    expect(saved.name).toBe("made-up-covered.png");

    const after = await pixelsOf(page, saved.bytes, "image/png");
    expect([after.width, after.height]).toEqual([320, 200]);
    const wrong: string[] = [];
    for (let y = 0; y < 200; y++) {
      for (let x = 0; x < 320; x++) {
        const covered = x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height;
        const want = covered ? [0x12, 0x34, 0x56, 255] : at(before, x, y);
        if (at(after, x, y).join() !== want.join()) wrong.push(`${x},${y}`);
      }
    }
    expect(wrong).toEqual([]);
    // A PNG can carry text and dates in extra parts. This one holds only the picture.
    const text = Buffer.from(saved.bytes).toString("latin1");
    for (const part of ["tEXt", "iTXt", "zTXt", "eXIf", "tIME"]) expect(text).not.toContain(part);

    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET")).toEqual([]);
    expect(page.url()).not.toContain("#");
  });

  test("large pixels leave at most 64 colors, and a solid cover on top is solid", async ({ page }) => {
    await page.goto(URL);
    await input(page).setInputFiles({ name: "made-up.png", mimeType: "image/png", buffer: await noisePng(page, 300, 300) });
    await page.getByText("Large pixels", { exact: true }).click();
    await expect(page.getByText(/For text and numbers use a solid color/)).toBeVisible();
    await typeBox(page, { left: 50, top: 50, width: 160, height: 160 });
    await page.getByText("Solid color", { exact: true }).click(); // also changes the selected one, so back again
    await page.getByText("Large pixels", { exact: true }).click();
    await surface(page).click({ position: { x: 5, y: 5 } });
    await page.getByText("Solid color", { exact: true }).click();
    await typeBox(page, { left: 60, top: 60, width: 20, height: 20 });
    const { bytes } = await save(page);
    const after = await pixelsOf(page, bytes, "image/png");
    const colors = new Set<string>();
    for (let y = 50; y < 210; y++) for (let x = 50; x < 210; x++) colors.add(at(after, x, y).join());
    expect(colors.size).toBeLessThanOrEqual(65);
    for (let y = 60; y < 80; y++) for (let x = 60; x < 80; x++) expect(at(after, x, y)).toEqual([0, 0, 0, 255]);
  });

  test("a photo is turned upright first, and its camera data is gone", async ({ page }) => {
    await page.goto(URL);
    const photo = withExifOrientation(await makeJpeg(page, 600, 400), 6);
    expect(photo.includes("Exif")).toBe(true);
    await input(page).setInputFiles({ name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: photo });
    await expect(page.getByText("The picture is").or(page.getByText("400 × 600 px"))).toBeVisible();
    await typeBox(page, { left: 100, top: 400, width: 200, height: 100 });
    const { name, bytes } = await save(page);
    expect(name).toBe("IMG_1-covered.jpg");
    expect(Buffer.from(bytes).includes("Exif")).toBe(false);
    const after = await pixelsOf(page, bytes, "image/jpeg");
    expect([after.width, after.height]).toEqual([400, 600]);
    for (const [x, y] of [[120, 420], [200, 450], [280, 480]] as const) for (const value of at(after, x, y).slice(0, 3)) expect(value).toBeLessThan(6);
    expect(Math.max(...at(after, 200, 300).slice(0, 3))).toBeGreaterThan(20);
  });

  test("draw, move, resize, remove and undo with the pointer and the keyboard", async ({ page }) => {
    await page.goto(URL);
    await input(page).setInputFiles({ name: "made-up.png", mimeType: "image/png", buffer: await noisePng(page, 600, 400) });
    await expect(surface(page).getByRole("img")).toBeVisible();
    const frame = (await surface(page).boundingBox())!;
    const drag = async (from: [number, number], to: [number, number]) => {
      await page.mouse.move(frame.x + frame.width * from[0], frame.y + frame.height * from[1]);
      await page.mouse.down();
      await page.mouse.move(frame.x + frame.width * to[0], frame.y + frame.height * to[1], { steps: 4 });
      await page.mouse.up();
    };
    const near = async (name: string, value: number) => expect(Math.abs(Number(await field(page, name).inputValue()) - value), name).toBeLessThanOrEqual(4);
    await drag([0.2, 0.2], [0.4, 0.5]);
    await near("From left", 120);
    await near("Width", 120);
    await drag([0.3, 0.3], [0.5, 0.4]); // moves it
    await near("From left", 240);
    await near("From top", 120);
    await near("Width", 120);
    await drag([0.6, 0.6], [0.8, 0.9]); // its lower right corner
    await near("Width", 240);
    await near("Height", 240);

    // A field can be emptied and typed in again, and one visit to it is one step back.
    await field(page, "Width").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Backspace");
    await expect(field(page, "Width")).toHaveValue("");
    await page.keyboard.type("90");
    await page.keyboard.press("Tab");
    await expect(field(page, "Width")).toHaveValue("90");
    await field(page, "Width").fill("9999");
    await field(page, "Width").blur();
    await near("From left", 240);
    await near("Width", 360);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(field(page, "Width")).toHaveValue("90");
    await page.getByRole("button", { name: "Undo" }).click();
    await near("Width", 240);

    const cover = surface(page).getByRole("button", { name: "Cover 1" });
    await cover.focus();
    const left = Number(await field(page, "From left").inputValue());
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(field(page, "From left")).toHaveValue(String(left - 11));
    await page.keyboard.press("Shift+ArrowLeft");
    await near("Width", 230);
    await page.keyboard.press("Control+z");
    await near("Width", 240);
    await page.keyboard.press("Delete");
    await expect(cover).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(cover).toHaveCount(1);
    for (let i = 0; i < 20 && (await page.getByRole("button", { name: "Undo" }).isEnabled()); i++) await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Nothing is covered yet.")).toBeVisible();
  });

  test("covers several pictures at once and says which ones to check", async ({ page }) => {
    await page.goto(URL);
    const files = [await noisePng(page, 200, 100), await noisePng(page, 200, 100), await noisePng(page, 400, 400)];
    await input(page).setInputFiles(files.map((buffer, i) => ({ name: `shot${i}.png`, mimeType: "image/png", buffer })));
    await expect(page.getByText("shot2.png has another size")).toBeVisible();
    await typeBox(page, { left: 20, top: 10, width: 50, height: 40 });
    const { name, bytes } = await save(page, /^Cover and save 3 pictures/);
    expect(name).toBe("covered-images.zip");
    const zip = unzipSync(bytes);
    expect(Object.keys(zip)).toEqual(["shot0-covered.png", "shot1-covered.png", "shot2-covered.png"]);
    const [small, big] = [await pixelsOf(page, zip["shot1-covered.png"]!, "image/png"), await pixelsOf(page, zip["shot2-covered.png"]!, "image/png")];
    for (const [p, x, y] of [[small, 20, 10], [small, 69, 49], [big, 40, 40], [big, 139, 199]] as const) expect(at(p, x, y)).toEqual([0, 0, 0, 255]);
    for (const [p, x, y] of [[small, 19, 10], [small, 70, 49], [big, 39, 40], [big, 140, 199]] as const) expect(at(p, x, y)).not.toEqual([0, 0, 0, 255]);
  });

  test("finds lines of text on request and covers the chosen ones", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(URL);
    const base64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 320;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 900, 320);
      ctx.fillStyle = "black";
      ctx.font = "44px Arial";
      ctx.fillText("Order for next week", 50, 90);
      ctx.fillText("Account 4711 0815", 50, 230);
      return canvas.toDataURL("image/png").split(",")[1]!;
    });
    await input(page).setInputFiles({ name: "made-up.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") });
    await page.getByRole("button", { name: "Find text" }).click();
    const line = page.getByRole("switch", { name: /4711/ });
    await line.check({ timeout: 90_000 });
    const { bytes } = await save(page);
    const after = await pixelsOf(page, bytes, "image/png");
    const dark = (from: number, to: number) => {
      const rows: number[] = [];
      for (let y = from; y < to; y++) {
        let n = 0;
        for (let x = 60; x < 400; x++) if (at(after, x, y)[0]! < 10) n++;
        rows.push(n);
      }
      return rows;
    };
    expect(Math.min(...dark(195, 232))).toBe(340); // the whole height of the line is one solid bar
    expect(Math.max(...dark(50, 100))).toBeLessThan(340); // the other line can still be read
    await line.uncheck();
    await expect(page.getByText("Nothing is covered yet.")).toBeVisible();
  });

  test("works by touch at 360 pixels wide, has no axe violations, and refuses what is not a picture", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto(URL);
    await input(page).setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
    await expect(page.getByText(/broken\.png: This image could not be read/)).toBeVisible();
    await input(page).setInputFiles({ name: "made-up.png", mimeType: "image/png", buffer: await noisePng(page, 600, 1200) });
    await expect(surface(page).getByRole("img")).toBeVisible();
    await surface(page).scrollIntoViewIfNeeded();
    const frame = (await surface(page).boundingBox())!;
    const touch = await context.newCDPSession(page);
    const point = (x: number, y: number) => [{ x: frame.x + frame.width * x, y: frame.y + frame.height * y }];
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(0.2, 0.2) });
    for (const t of [0.3, 0.4, 0.5]) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(t, t) });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(surface(page).getByRole("button", { name: "Cover 1" })).toBeVisible();
    expect(Math.abs(Number(await field(page, "Width").inputValue()) - 180)).toBeLessThanOrEqual(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await context.close();
  });
});
