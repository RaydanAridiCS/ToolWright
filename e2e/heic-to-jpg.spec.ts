import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { appAlert, trackRequests } from "./helpers";

/**
 * Generated 468-byte synthetic 64x48 solid-green (#2e7d32) HEVC HEIC fixture with synthetic EXIF
 * (`Make = "Toolwright"`, `Orientation = 6`). No personal photo or third-party asset.
 */
const SYNTHETIC_HEIC_B64 =
  "AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWljAAABZ21ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAADnBpdG0AAAAAAAEAAAAsaWxvYwAAAABEAAACAAEAAAABAAABhwAAABgAAgAAAAEAAAGfAAAANQAAADhpaW5mAAAAAAACAAAAFWluZmUCAAAAAAEAAGh2YzEAAAAAFWluZmUCAAAAAAIAAEV4aWYAAAAAGmlyZWYAAAAAAAAADmNkc2MAAgABAAEAAACuaXBycAAAAJFpcGNvAAAAFGlzcGUAAAAAAAAAQAAAADAAAAB1aHZjQwEBYAAAAJAAAAAAAB7wAPz9+PgAAA8DIAABABhAAQwB//8BYAAAAwCQAAADAAADAB6VmAkhAAEAKUIBAQFgAAADAJAAAAMAAAMAHqAggxZZWa5MrwFoCAAAAwAIAAADAMhAIgABAAZEAcFz0IkAAAAVaXBtYQAAAAAAAAABAAECAYIAAABVbWRhdAAAABQoAa8dgPAOCP/XmPygj4/NOLtKeAAAAABJSSoACAAAAAIADwECAAsAAAAmAAAAEgEDAAEAAAAGAAAAAAAAAFRvb2x3cmlnaHQA";

const SYNTHETIC_HEIC = Buffer.from(SYNTHETIC_HEIC_B64, "base64");

test.describe("HEIC to JPG", () => {
  test("converts a real synthetic HEIC to JPG (stripping EXIF by default), optionally keeps EXIF, outputs PNG, and zips batches with zero outside requests", async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? "http://localhost:3218").origin;
    const requests = trackRequests(page);

    await page.goto("/tools/heic-to-jpg");
    await page.waitForLoadState("networkidle");

    // 1. Upload one synthetic HEIC photo (default: JPG, metadata stripped)
    const input = page.locator('input[type="file"]');
    await input.setInputFiles({
      name: "synthetic-green.heic",
      mimeType: "image/heic",
      buffer: SYNTHETIC_HEIC,
    });

    await expect(page.getByText("synthetic-green.jpg")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("64 × 48 px")).toBeVisible();
    await expect(page.getByText("Metadata stripped", { exact: true })).toBeVisible();

    const [jpgDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Download$/ }).click(),
    ]);
    expect(jpgDownload.suggestedFilename()).toBe("synthetic-green.jpg");
    const jpgPath = await jpgDownload.path();
    expect(jpgPath).toBeTruthy();
    const jpgBytes = readFileSync(jpgPath!);
    // Real JPEG SOI + EOI markers
    expect(jpgBytes[0]).toBe(0xff);
    expect(jpgBytes[1]).toBe(0xd8);
    expect(jpgBytes[2]).toBe(0xff);
    expect(jpgBytes[jpgBytes.length - 2]).toBe(0xff);
    expect(jpgBytes[jpgBytes.length - 1]).toBe(0xd9);
    // Synthetic EXIF ("Toolwright") must be stripped by default
    expect(jpgBytes.toString("latin1")).not.toContain("Toolwright");

    // Verify decoded pixel color of the downloaded JPEG in the browser (solid green ~rgb(47,125,51))
    const pixel = await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bin], { type: "image/jpeg" }));
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      const d = ctx.getImageData(32, 24, 1, 1).data;
      return { w: canvas.width, h: canvas.height, r: d[0], g: d[1], b: d[2] };
    }, jpgBytes.toString("base64"));
    expect(pixel.w).toBe(64);
    expect(pixel.h).toBe(48);
    expect(pixel.g!).toBeGreaterThan(100);
    expect(pixel.g!).toBeGreaterThan(pixel.r! + 40);
    expect(pixel.g!).toBeGreaterThan(pixel.b! + 40);

    // 2. Turn on Keep EXIF metadata and verify EXIF is embedded with Orientation reset to 1
    await page.getByRole("switch", { name: /Keep EXIF metadata/i }).click();
    await expect(page.getByText("EXIF kept", { exact: true })).toBeVisible({ timeout: 20_000 });
    const [exifJpgDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Download$/ }).click(),
    ]);
    const exifJpgBytes = readFileSync((await exifJpgDownload.path())!);
    expect(exifJpgBytes.toString("latin1")).toContain("Toolwright");
    // Locate "Exif\0\0" APP1 header and confirm Orientation tag value (offset +30 in TIFF) was reset from 6 to 1
    const exifStart = exifJpgBytes.indexOf(Buffer.from("Exif\0\0", "ascii"));
    expect(exifStart).toBeGreaterThan(0);
    expect(exifJpgBytes.readUInt16LE(exifStart + 6 + 30)).toBe(1);

    // 3. Switch to PNG output and confirm real PNG magic bytes & 64x48 IHDR
    await page.getByRole("button", { name: "PNG", exact: true }).click();
    await expect(page.getByText("synthetic-green.png")).toBeVisible({ timeout: 20_000 });
    const [pngDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Download$/ }).click(),
    ]);
    expect(pngDownload.suggestedFilename()).toBe("synthetic-green.png");
    const pngBytes = readFileSync((await pngDownload.path())!);
    expect([...pngBytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(pngBytes.readUInt32BE(16)).toBe(64);
    expect(pngBytes.readUInt32BE(20)).toBe(48);

    // 4. Add a second file for batch conversion and download all as ZIP
    await page.getByRole("button", { name: "JPG", exact: true }).click();
    await input.setInputFiles({
      name: "second-photo.heic",
      mimeType: "image/heic",
      buffer: SYNTHETIC_HEIC,
    });
    await expect(page.getByText("2 / 2 ready")).toBeVisible({ timeout: 20_000 });

    const [zipDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download all \(2 files, ZIP\)/i }).click(),
    ]);
    const zipBytes = readFileSync((await zipDownload.path())!);
    const entries = unzipSync(new Uint8Array(zipBytes));
    expect(Object.keys(entries).sort()).toEqual(["second-photo.jpg", "synthetic-green.jpg"]);
    expect(entries["second-photo.jpg"]![0]).toBe(0xff);
    expect(entries["second-photo.jpg"]![1]).toBe(0xd8);

    // Zero outside requests and zero POST/PUT requests
    expect(requests.external(origin)).toEqual([]);
    expect(requests.all.filter((r) => r.method() !== "GET" && r.method() !== "HEAD")).toEqual([]);
  });

  test("refuses a corrupt .heic file with a clear message", async ({ page }) => {
    await page.goto("/tools/heic-to-jpg");
    await page.waitForLoadState("networkidle");

    await page.locator('input[type="file"]').setInputFiles({
      name: "not-really.heic",
      mimeType: "image/heic",
      buffer: Buffer.from("not a valid heic file at all"),
    });

    await expect(appAlert(page)).toContainText(/not a valid HEIC|ftyp/i, { timeout: 15_000 });
  });

  test("scopes wasm-unsafe-eval to /heic/ only, serves /heic/LICENSE, and returns 200 for all internal links", async ({
    page,
    request,
  }) => {
    const pageResp = await request.get("/tools/heic-to-jpg");
    expect(pageResp.status()).toBe(200);
    const pageCsp = pageResp.headers()["content-security-policy"] ?? "";
    expect(pageCsp).not.toContain("wasm-unsafe-eval");

    for (const asset of ["/heic/worker.js", "/heic/libheif.js", "/heic/libheif.wasm"]) {
      const resp = await request.get(asset);
      expect(resp.status(), asset).toBe(200);
      const csp = resp.headers()["content-security-policy"] ?? "";
      expect(csp, `${asset} CSP`).toContain("'wasm-unsafe-eval'");
    }

    const licenseResp = await request.get("/heic/LICENSE");
    expect(licenseResp.status()).toBe(200);
    expect(await licenseResp.text()).toContain("GNU LESSER GENERAL PUBLIC LICENSE");

    // Check every internal link on /tools/heic-to-jpg returns HTTP 200
    await page.goto("/tools/heic-to-jpg");
    await page.waitForLoadState("networkidle");
    const hrefs = await page.evaluate(() =>
      Array.from(
        new Set(
          Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]'))
            .map((a) => a.getAttribute("href") || "")
            .filter((h) => h && !h.startsWith("//") && !h.startsWith("/#")),
        ),
      ),
    );
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of hrefs) {
      const r = await request.get(href);
      expect(r.status(), `Internal link ${href}`).toBe(200);
    }
  });
});
