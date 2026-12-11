import { expect, test } from "@playwright/test";

const PAIRS = [
  { slug: "jpg-to-png", expectedFormat: "image/png", expectedAccept: "image/jpeg,.jpg,.jpeg", title: "JPG to PNG Converter" },
  { slug: "png-to-jpg", expectedFormat: "image/jpeg", expectedAccept: "image/png,.png", title: "PNG to JPG Converter" },
  { slug: "webp-to-jpg", expectedFormat: "image/jpeg", expectedAccept: "image/webp,.webp", title: "WebP to JPG Converter" },
  { slug: "webp-to-png", expectedFormat: "image/png", expectedAccept: "image/webp,.webp", title: "WebP to PNG Converter" },
  { slug: "jpg-to-webp", expectedFormat: "image/webp", expectedAccept: "image/jpeg,.jpg,.jpeg", title: "JPG to WebP Converter" },
  { slug: "png-to-webp", expectedFormat: "image/webp", expectedAccept: "image/png,.png", title: "PNG to WebP Converter" },
] as const;

test.describe("image format pair pages", () => {
  for (const pair of PAIRS) {
    test(`/convert/${pair.slug} opens the converter preset to ${pair.expectedFormat}`, async ({ page }) => {
      await page.goto(`/convert/${pair.slug}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(pair.title);
      const outputSelect = page.getByLabel("Output format");
      await expect(outputSelect).toBeVisible();
      await expect(outputSelect).toHaveValue(pair.expectedFormat);
      const fileInput = page.locator('input[type="file"]');
      await expect(fileInput).toHaveAttribute("accept", pair.expectedAccept);

      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      expect(canonical).toMatch(new RegExp(`/convert/${pair.slug}$`));

      const ldTypes = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) =>
        scripts.flatMap((s) => {
          const parsed = JSON.parse(s.textContent || "{}") as Record<string, unknown> | Record<string, unknown>[];
          const list = Array.isArray(parsed) ? parsed : [parsed];
          return list.map((item) => String(item["@type"]));
        }),
      );
      expect(ldTypes).toEqual(expect.arrayContaining(["WebApplication", "BreadcrumbList", "FAQPage", "HowTo"]));
    });
  }

  test("Image Converter and the image category link to all six conversion pairs", async ({ page }) => {
    for (const path of ["/tools/image-converter", "/category/image"]) {
      await page.goto(path);
      for (const pair of PAIRS) {
        await expect(page.locator(`a[href="/convert/${pair.slug}"]`).first()).toBeVisible();
      }
    }
  });
});
