import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { makeJpeg, trackRequests, withExifOrientation } from "./helpers";

const URL = "/tools/combine-images";
const input = (page: Page) => page.locator('input[type="file"]').first();

/** A PNG of one color with a 4-pixel mark of another color in its top left corner. */
async function plain(page: Page, width: number, height: number, color: string, mark = "#ffffff") {
  const base64 = await page.evaluate(
    ([w, h, c, m]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w as number;
      canvas.height = h as number;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = c as string;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = m as string;
      ctx.fillRect(0, 0, 4, 4);
      return canvas.toDataURL("image/png").split(",")[1]!;
    },
    [width, height, color, mark],
  );
  return Buffer.from(base64, "base64");
}

/** Opens a saved picture in the page and returns its size and a few pixels. */
async function look(page: Page, bytes: Uint8Array, mime: string, points: [number, number][]) {
  return page.evaluate(
    async ([base64, type, list]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64 as string), (c) => c.charCodeAt(0))], { type: type as string }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      return { size: [bitmap.width, bitmap.height], colors: (list as [number, number][]).map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].join()) };
    },
    [Buffer.from(bytes).toString("base64"), mime, points] as const,
  );
}

async function add(page: Page, files: { name: string; buffer: Buffer; mimeType?: string }[]) {
  await input(page).setInputFiles(files.map((f) => ({ mimeType: "image/png", ...f })));
  await expect(page.getByRole("list", { name: "Pictures to combine" }).getByRole("listitem")).toHaveCount(files.length);
}

async function save(page: Page) {
  await page.getByRole("button", { name: /^Combine \d+ pictures$/ }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  return { name: download.suggestedFilename(), bytes: new Uint8Array(await readFile(await download.path())) };
}

const RED = "255,0,0,255";
const GREEN = "0,128,0,255";
const BLUE = "0,0,255,255";
const WHITE = "255,255,255,255";

test.describe("Combine Images", () => {
  test("puts pictures side by side with exact sizes, order and space", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(URL);
    await add(page, [
      { name: "red.png", buffer: await plain(page, 100, 80, "red") },
      { name: "green.png", buffer: await plain(page, 60, 80, "green") },
      { name: "blue.png", buffer: await plain(page, 200, 160, "blue") },
    ]);
    await page.getByLabel("Space between").fill("10");
    await page.getByLabel("Background color").fill("#102030");
    await expect(page.getByRole("status").filter({ hasText: "Final size" })).toHaveText("Final size: 280 × 80 px"); // 100 + 10 + 60 + 10 + 100
    const { name, bytes } = await save(page);
    expect(name).toBe("combined.png");
    const gap = "16,32,48,255";
    const seen = await look(page, bytes, "image/png", [[99, 79], [100, 0], [109, 79], [110, 0], [169, 79], [170, 40], [179, 40], [180, 0], [279, 79]]);
    expect(seen).toEqual({ size: [280, 80], colors: [RED, gap, gap, WHITE, GREEN, gap, gap, WHITE, BLUE] });
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET")).toEqual([]);
  });

  test("changes the order with buttons and by dragging", async ({ page }) => {
    await page.goto(URL);
    await add(page, [
      { name: "red.png", buffer: await plain(page, 50, 50, "red", "red") },
      { name: "green.png", buffer: await plain(page, 50, 50, "green", "green") },
      { name: "blue.png", buffer: await plain(page, 50, 50, "blue", "blue") },
    ]);
    await page.getByRole("button", { name: "Move blue.png earlier" }).click();
    const rows = page.getByRole("list", { name: "Pictures to combine" }).getByRole("listitem");
    await rows.nth(2).dragTo(rows.nth(0)); // green to the front
    await expect(rows.nth(0)).toContainText("green.png");
    const { bytes } = await save(page);
    expect(await look(page, bytes, "image/png", [[25, 25], [75, 25], [125, 25]])).toEqual({ size: [150, 50], colors: [GREEN, RED, BLUE] });
  });

  test("builds a column and a grid, keeps sizes when asked, and can stay transparent", async ({ page }) => {
    await page.goto(URL);
    await add(page, [
      { name: "1.png", buffer: await plain(page, 80, 40, "red", "red") },
      { name: "2.png", buffer: await plain(page, 40, 20, "green", "green") },
      { name: "3.png", buffer: await plain(page, 80, 40, "blue", "blue") },
    ]);
    await page.getByText("One below the other", { exact: true }).click();
    await page.getByRole("switch", { name: "Give all the same width" }).click();
    await page.getByRole("switch", { name: "Transparent background" }).click();
    await page.getByText("Right", { exact: true }).click();
    const column = await save(page);
    expect(await look(page, column.bytes, "image/png", [[79, 39], [39, 41], [40, 40], [79, 59], [0, 60]])).toEqual({ size: [80, 100], colors: [RED, "0,0,0,0", GREEN, GREEN, BLUE] });

    await page.getByText("Grid", { exact: true }).click();
    await page.getByRole("switch", { name: "Give all the same width" }).click();
    await page.getByRole("switch", { name: "Enlarge small pictures" }).click();
    await page.getByLabel("Space between").fill("4");
    const grid = await save(page);
    expect(await look(page, grid.bytes, "image/png", [[79, 39], [84, 0], [163, 39], [0, 44], [84, 44]])).toEqual({ size: [164, 84], colors: [RED, GREEN, GREEN, BLUE, "0,0,0,0"] });
  });

  test("turns a phone photo upright, and saves JPEG and WebP without its camera data", async ({ page }) => {
    await page.goto(URL);
    const photo = withExifOrientation(await makeJpeg(page, 600, 400), 6);
    await add(page, [
      { name: "a.jpg", mimeType: "image/jpeg", buffer: photo },
      { name: "b.jpg", mimeType: "image/jpeg", buffer: photo },
    ]);
    await expect(page.getByText("Final size: 800 × 600 px")).toBeVisible();
    const jpeg = await save(page);
    expect(jpeg.name).toBe("combined.jpg");
    expect(Buffer.from(jpeg.bytes).includes("Exif")).toBe(false);
    expect((await look(page, jpeg.bytes, "image/jpeg", [])).size).toEqual([800, 600]);
    await page.getByText("WebP", { exact: true }).click();
    const webp = await save(page);
    expect(webp.name).toBe("combined.webp");
    expect(Buffer.from(webp.bytes.slice(8, 12)).toString()).toBe("WEBP");
  });

  test("finds and removes what two screenshots both show, bars included", async ({ page }) => {
    await page.goto(URL);
    const shots = await page.evaluate(() => {
      const screen = { w: 360, h: 640, top: 50, bottom: 40 };
      const shot = (scroll: number) => {
        const canvas = document.createElement("canvas");
        canvas.width = screen.w;
        canvas.height = screen.h;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, screen.w, screen.h);
        ctx.font = "16px Arial";
        for (let i = 0; i < 60; i++) {
          const y = screen.top + i * 24 - scroll;
          ctx.fillStyle = `rgb(0, ${i * 4}, 200)`;
          ctx.fillRect(0, y, 6, 24); // says which line this is
          ctx.fillStyle = "#222222";
          ctx.fillText(`Made-up line ${i} with number ${(i * 7919) % 10_007}`, 14, y + 17);
        }
        ctx.fillStyle = "#335577";
        ctx.fillRect(0, 0, screen.w, screen.top);
        ctx.fillRect(0, screen.h - screen.bottom, screen.w, screen.bottom);
        ctx.fillStyle = "#ffffff";
        ctx.fillText("Made-up chat", 14, 30);
        return canvas.toDataURL("image/png").split(",")[1]!;
      };
      return [shot(0), shot(400), shot(770)];
    });
    await add(page, shots.map((base64, i) => ({ name: `shot${i}.png`, buffer: Buffer.from(base64, "base64") })));
    await page.getByText("One below the other", { exact: true }).click();
    await expect(page.getByText("Final size: 360 × 1,920 px")).toBeVisible();
    await page.getByRole("button", { name: "Find repeated parts" }).click();
    const first = page.getByRole("switch", { name: /Pictures 1 and 2: remove 150 repeated rows/ });
    await first.click();
    await page.getByRole("switch", { name: /Pictures 2 and 3: remove 180 repeated rows/ }).click();
    await page.getByLabel("Space between").fill("20"); // not between pictures that belong together
    const height = 50 + 770 + 550 + 40; // top bar, everything scrolled by, the rest of the last screen, bottom bar
    await expect(page.getByText(`Final size: 360 × ${height.toLocaleString("en-US")} px`)).toBeVisible();
    const { bytes } = await save(page);
    // Every line of the page is there once, in order.
    const lines = Array.from({ length: 55 }, (_, i): [number, number] => [2, 50 + i * 24 + 12]);
    const seen = await look(page, bytes, "image/png", lines);
    expect(seen.size).toEqual([360, height]);
    expect(seen.colors).toEqual(lines.map((_, i) => `0,${i * 4},200,255`));

    await page.getByRole("button", { name: "Move shot2.png earlier" }).click();
    await expect(page.getByText("Final size: 360 × 1,960 px")).toBeVisible(); // other neighbors, so nothing is cut
    await page.getByRole("button", { name: "Find repeated parts" }).click();
    await expect(page.getByText(/No common part was found/).first()).toBeVisible();
  });

  test("says when the result is too large, offers one that fits, and copes with a device that can draw less", async ({ page }) => {
    await page.goto(URL);
    await add(page, [
      { name: "1.png", buffer: await plain(page, 100, 8000, "red", "red") },
      { name: "2.png", buffer: await plain(page, 100, 8000, "green", "green") },
      { name: "3.png", buffer: await plain(page, 100, 8000, "blue", "blue") },
    ]);
    await page.getByText("One below the other", { exact: true }).click();
    await expect(page.getByText(/At full size the result would be 100 × 24,000 px/)).toBeVisible();
    const combine = page.getByRole("button", { name: "Combine 3 pictures" });
    await expect(combine).toBeDisabled();
    await page.getByRole("button", { name: /^Make it 68 × 16,3\d\d px instead$/ }).click();
    const { bytes } = await save(page);
    const seen = await look(page, bytes, "image/png", [[34, 10], [34, 8190], [34, 16_300]]);
    expect(seen.size[0]).toBe(68);
    expect(seen.size[1]).toBeLessThanOrEqual(16_384);
    expect(seen.colors).toEqual([RED, GREEN, BLUE]);

    // A device that draws nothing above 600,000 pixels, as phones do above their own limit.
    await page.evaluate(() => {
      const read = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function (this: CanvasRenderingContext2D, ...args: Parameters<typeof read>) {
        return this.canvas.width * this.canvas.height > 600_000 ? new ImageData(args[2], args[3]) : read.apply(this, args);
      } as typeof read;
    });
    await combine.click();
    await expect(page.getByText(/This device could not draw a picture of 68 × 16,3\d\d px/)).toBeVisible();
    await page.getByRole("button", { name: /^Make it .* instead$/ }).click();
    await combine.click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
  });
});
