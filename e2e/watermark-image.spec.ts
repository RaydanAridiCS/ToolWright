import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { makePng, trackRequests } from "./helpers";

function readPngSize(buf: Uint8Array): { width: number; height: number } {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

test.describe("Watermark & Add Text to Image", () => {
  test("watermarks multiple images in batch and downloads a full-resolution ZIP with zero outside requests", async ({ page }) => {
    const tracker = trackRequests(page);
    await page.goto("/tools/watermark-image");
    await expect(page.getByRole("heading", { name: "Watermark & Add Text to Image", exact: true })).toBeVisible();

    const imgA = await makePng(page, 640, 480);
    const imgB = await makePng(page, 400, 700);

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles([
      { name: "landscape.png", mimeType: "image/png", buffer: imgA },
      { name: "portrait.png", mimeType: "image/png", buffer: imgB },
    ]);

    await expect(page.getByText(/Preview \(2 files\)/)).toBeVisible();
    await page.getByLabel("Watermark text", { exact: true }).fill("TOOLWRIGHT TEST");
    await page.getByRole("radiogroup", { name: "Placement" }).getByText("Repeating tiles").click();

    await page.getByRole("button", { name: /Apply to all 2 images/i }).click();
    await expect(page.getByText("2 images ready")).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Download all as ZIP/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("watermarked-images.zip");

    const zipPath = await download.path();
    expect(zipPath).toBeTruthy();
    const zipBytes = new Uint8Array(await readFile(zipPath!));
    const entries = unzipSync(zipBytes);
    expect(Object.keys(entries).sort()).toEqual(["landscape-watermarked.png", "portrait-watermarked.png"]);

    expect(readPngSize(entries["landscape-watermarked.png"]!)).toEqual({ width: 640, height: 480 });
    expect(readPngSize(entries["portrait-watermarked.png"]!)).toEqual({ width: 400, height: 700 });
    // Watermarked bytes must differ from the unwatermarked originals.
    expect(Buffer.from(entries["landscape-watermarked.png"]!).equals(imgA)).toBe(false);

    const origin = new URL(page.url()).origin;
    expect(tracker.external(origin)).toEqual([]);
  });

  test("places and nudges a text box with keyboard arrow keys and exports full resolution", async ({ page }) => {
    await page.goto("/tools/watermark-image");
    const png = await makePng(page, 800, 500);
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: png,
    });

    await page.getByRole("radiogroup", { name: "Mode" }).getByText("Text boxes").click();
    await page.getByRole("textbox", { name: "Text", exact: true }).fill("Caption line");

    const handle = page.getByRole("button", { name: /Move text box 1/i });
    await handle.focus();
    await page.keyboard.press("Shift+ArrowRight");
    await expect(page.getByLabel("Horizontal position (%)", { exact: true })).toHaveValue("55");

    await page.getByRole("button", { name: /Render full-resolution image/i }).click();
    await expect(page.getByText("Ready to download")).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Download photo-text\.png/i }).click();
    const download = await downloadPromise;
    const outPath = await download.path();
    const outBytes = new Uint8Array(await readFile(outPath!));
    expect(readPngSize(outBytes)).toEqual({ width: 800, height: 500 });
    expect(Buffer.from(outBytes).equals(png)).toBe(false);
  });

  test("serves /tools/watermark-image and all its internal links with HTTP 200", async ({ page, request }) => {
    const res = await page.goto("/tools/watermark-image");
    expect(res?.status()).toBe(200);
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
