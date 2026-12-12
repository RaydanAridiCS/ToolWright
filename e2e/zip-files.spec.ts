import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { zipSync } from "fflate";
import { trackRequests } from "./helpers";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("Zip Files and Unzip Files", () => {
  test("creates a ZIP archive, unzips it in Unzip Files, previews content and compares exact bytes", async ({ page, baseURL, request }) => {
    for (const path of ["/tools/zip-files", "/tools/unzip-files", "/category/developer"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
    }

    const tracker = trackRequests(page);
    const originalText = "Toolwright local ZIP round-trip payload — line 1\nline 2 — café\n";
    const originalTextBuf = Buffer.from(originalText, "utf8");

    // 1. Create a ZIP with Zip Files
    await page.goto("/tools/zip-files");
    await page.locator('input[type="file"]').first().setInputFiles([
      { name: "notes.txt", mimeType: "text/plain", buffer: originalTextBuf },
      { name: "pixel.png", mimeType: "image/png", buffer: TINY_PNG },
    ]);

    await expect(page.getByLabel("Archive path for notes.txt")).toBeVisible();
    await page.getByLabel("Archive path for notes.txt").fill("docs/notes.txt");
    await page.getByLabel("Archive file name").fill("bundle.zip");
    await page.getByRole("button", { name: "Create ZIP", exact: true }).click();

    await expect(page.getByTestId("zip-result-size")).toBeVisible({ timeout: 20_000 });
    const [zipDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download ZIP", exact: true }).click(),
    ]);
    expect(zipDownload.suggestedFilename()).toBe("bundle.zip");
    const zipBytes = await readFile((await zipDownload.path())!);
    expect(zipBytes.length).toBeGreaterThan(22);

    // 2. Open the created ZIP in Unzip Files, preview text + image, and compare extracted bytes
    await page.goto("/tools/unzip-files");
    await page.locator('input[type="file"]').setInputFiles({
      name: "bundle.zip",
      mimeType: "application/zip",
      buffer: zipBytes,
    });

    await expect(page.getByText("docs/")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("notes.txt")).toBeVisible();
    await expect(page.getByText("pixel.png")).toBeVisible();

    // Preview text entry
    await page.getByRole("button", { name: "Preview docs/notes.txt" }).click();
    await expect(page.locator("pre")).toContainText("Toolwright local ZIP round-trip payload");

    // Preview image entry
    await page.getByRole("button", { name: "Preview pixel.png" }).click();
    await expect(page.getByAltText("Preview of pixel.png")).toBeVisible();

    // Download single file and verify byte-for-byte match
    const [fileDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download docs/notes.txt" }).click(),
    ]);
    expect(fileDownload.suggestedFilename()).toBe("notes.txt");
    const extracted = await readFile((await fileDownload.path())!);
    expect(extracted.equals(originalTextBuf)).toBe(true);

    expect(tracker.external(baseURL!)).toEqual([]);
  });

  test("refuses an over-ratio zip bomb and neutralizes path traversal names", async ({ page }) => {
    await page.goto("/tools/unzip-files");

    // Over-ratio zip bomb (256 KB zeros -> ~300 bytes)
    const bomb = Buffer.from(zipSync({ "bomb.bin": new Uint8Array(256 * 1024) }, { level: 9 }));
    await page.locator('input[type="file"]').setInputFiles({
      name: "bomb.zip",
      mimeType: "application/zip",
      buffer: bomb,
    });
    await expect(page.getByText("Unsafe or unsupported entries refused")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Download bomb.bin" })).toBeDisabled();

    // Path traversal neutralization
    await page.getByRole("button", { name: "Remove bomb.zip" }).click();
    const traversal = Buffer.from(zipSync({ "../../outside.txt": new TextEncoder().encode("safe content") }, { level: 6 }));
    await page.locator('input[type="file"]').setInputFiles({
      name: "traversal.zip",
      mimeType: "application/zip",
      buffer: traversal,
    });
    await expect(page.getByText("Unsafe paths neutralized")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Path cleaned")).toBeVisible();
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download outside.txt" }).click(),
    ]);
    expect(dl.suggestedFilename()).toBe("outside.txt");
  });
});
