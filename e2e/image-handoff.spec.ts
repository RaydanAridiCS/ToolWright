import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { makePng, trackRequests } from "./helpers";

test.describe("Continue with… hand-off between image and SVG tools", () => {
  test("chains Crop -> Resize -> Compress and downloads the final image without picking a file twice", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto("/tools/image-crop");
    const png = await makePng(page, 600, 400);

    await page.locator('input[type="file"]').setInputFiles({
      name: "holiday.png",
      mimeType: "image/png",
      buffer: png,
    });
    await expect(page.getByTestId("crop-result-size")).toBeVisible();

    // Wait for the debounced render to finish and "Continue with this image" to appear.
    const resizeBtn = page.getByRole("button", { name: "Resize", exact: true });
    await expect(resizeBtn).toBeVisible();
    await resizeBtn.click();

    await expect(page).toHaveURL(/\/tools\/image-resizer$/);
    await expect(page.getByText(/Loaded holiday-cropped\.png from Crop, Rotate & Flip Image/)).toBeVisible();

    // Now continue from Resize -> Compress.
    const compressBtn = page.getByRole("button", { name: "Compress", exact: true });
    await expect(compressBtn).toBeVisible();
    await compressBtn.click();

    await expect(page).toHaveURL(/\/tools\/image-compressor$/);
    await expect(page.getByText(/Loaded .* from Image Resizer/)).toBeVisible();

    // Download the final compressed image and check its PNG header.
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const download = await downloadPromise;
    const outPath = await download.path();
    const outBytes = await readFile(outPath!);
    expect(outBytes[0]).toBe(0x89);
    expect(outBytes[1]).toBe(0x50);
    expect(outBytes[2]).toBe(0x4e);
    expect(outBytes[3]).toBe(0x47);

    // Reload must drop the in-memory hand-off.
    await page.reload();
    await expect(page.getByText(/Loaded .* from Image Resizer/)).toHaveCount(0);

    // Nothing sent outside or via non-GET.
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET" && !r.url().includes("/_next/"))).toEqual([]);
  });

  test("hands off a batch of multiple images together and chains SVG shape -> SVG Optimizer", async ({ page }) => {
    await page.goto("/tools/image-resizer");
    const pngA = await makePng(page, 300, 200);
    const pngB = await makePng(page, 250, 250);

    await page.locator('input[type="file"]').setInputFiles([
      { name: "one.png", mimeType: "image/png", buffer: pngA },
      { name: "two.png", mimeType: "image/png", buffer: pngB },
    ]);
    await expect(page.getByText("Continue with these 2 images:")).toBeVisible();

    await page.getByRole("button", { name: "Compress", exact: true }).click();
    await expect(page).toHaveURL(/\/tools\/image-compressor$/);
    await expect(page.getByText("Loaded 2 images from Image Resizer.")).toBeVisible();
    await expect(page.getByText("2 images", { exact: true })).toBeVisible();

    // SVG chain: SVG Shape Generator -> Optimize SVG.
    await page.goto("/tools/svg-shape-generator");
    await page.getByRole("button", { name: "Optimize SVG", exact: true }).click();
    await expect(page).toHaveURL(/\/tools\/svg-optimizer$/);
    await expect(page.getByText(/Loaded blob\.svg from SVG Shape Generator/)).toBeVisible();
    await expect(page.getByTestId("optimize-total")).toBeVisible();
  });
});
