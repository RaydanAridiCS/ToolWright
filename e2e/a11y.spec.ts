import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function scan(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}

const PAGES = [
  "/",
  "/tools",
  "/category/developer",
  "/category/pdf",
  "/category/data",
  "/guides",
  "/guides/compress-pdf-without-uploading",
  "/guides/cidr-notation-and-subnet-masks",
  "/guides/how-to-read-a-jwt-safely",
  "/guides/regex-cheat-sheet-for-javascript",
  "/guides/cron-syntax-with-examples",
  "/guides/base64-explained",
  "/guides/sign-pdf-without-uploading",
  "/guides/pdf-to-jpg-which-dpi-to-pick",
  "/guides/how-to-redact-a-pdf-properly",
  "/guides/remove-location-data-from-photos",
  "/guides/which-online-tools-upload-your-files",
  "/requests",
  "/privacy",
  "/about",
  "/contact",
  "/your-data",
  "/contribute",
  "/changelog",
  "/compare",
  "/compare/ilovepdf",
  "/compare/tinypng",
  "/convert/jpg-to-png",
  "/convert/png-to-jpg",
  "/convert/webp-to-jpg",
  "/convert/webp-to-png",
  "/convert/jpg-to-webp",
  "/convert/png-to-webp",
  "/convert/pdf-to-a4",
  "/convert/a3-to-a4-pdf",
  "/convert/a4-to-a5-pdf",
  "/convert/letter-to-a4-pdf",
  "/convert/a4-to-letter-pdf",
  "/tools/json-formatter",
  "/tools/text-diff",
  "/tools/regex-tester",
  "/tools/password-generator",
  "/tools/unit-converter",
  "/tools/loan-calculator",
  "/tools/color-converter",
  "/tools/contrast-checker",
  "/tools/qr-code-generator",
  "/tools/apng-maker",
  "/tools/merge-pdf",
  "/tools/image-compressor",
  "/tools/hash-generator",
  "/tools/http-status-codes",
  "/tools/chmod-calculator",
  "/tools/date-calculator",
  "/tools/json-diff",
  "/tools/curl-to-fetch",
  "/tools/json-schema-generator",
  "/tools/pdf-organizer",
  "/tools/favicon-generator",
  "/tools/jsonpath-tester",
  "/tools/html-to-markdown",
  "/tools/http-header-explainer",
  "/tools/mortgage-affordability-calculator",
  "/tools/salary-converter",
  "/tools/compress-pdf",
  "/tools/fetch-to-curl",
  "/tools/json-merge",
  "/tools/graphql-formatter",
  "/tools/dockerfile-linter",
  "/tools/yaml-validator",
  "/tools/readability-score",
  "/tools/bmi-calculator",
  "/tools/unit-price-comparison",
  "/tools/meeting-planner",
  "/tools/sign-pdf",
  "/tools/mermaid-editor",
  "/tools/svg-optimizer",
  "/tools/svg-editor",
  "/tools/svg-sanitizer",
  "/tools/svg-data-uri",
  "/tools/svg-to-react",
  "/tools/svg-path-tools",
  "/tools/svg-recolor",
  "/tools/image-to-svg",
  "/tools/svg-shape-generator",
  "/tools/gif-maker",
  "/tools/gif-editor",
  "/tools/video-to-gif",
  "/tools/image-crop",
  "/tools/hide-part-of-image",
  "/tools/combine-images",
  "/tools/passport-photo-maker",
  "/tools/photo-to-scanned-pdf",
  "/tools/pdf-to-images",
  "/tools/pdf-to-text",
  "/tools/extract-pdf-images",
  "/tools/crop-pdf",
  "/tools/remove-blank-pages",
  "/tools/compare-pdf",
  "/tools/fill-pdf-form",
  "/tools/redact-pdf",
  "/tools/pdf-header-footer",
  "/tools/xml-formatter",
  "/tools/subnet-calculator",
  "/tools/barcode-generator",
  "/tools/text-to-speech",
  "/tools/toml-validator",
  "/tools/graphql-validator",
  "/tools/data-matrix-generator",
  "/tools/pdf417-generator",
  "/tools/watermark-image",
  "/tools/encrypt-file",
  "/tools/invoice-generator",
  "/tools/heic-to-jpg",
  "/tools/hidden-character-finder",
  "/tools/ai-text-to-word",
  "/tools/hide-private-data",
  "/tools/ai-image-checker",
  "/tools/ai-writing-signs",
  "/tools/suspicious-link-checker",
  "/tools/scam-message-checker",
  "/tools/email-header-analyzer",
  "/tools/file-type-checker", "/tools/excel-to-csv",
];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`accessibility (${scheme})`, () => {
    test.use({ colorScheme: scheme });
    // The site follows its own saved choice and starts light whatever the OS says, so colorScheme alone never shows dark.
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((theme) => localStorage.setItem("tw-theme", theme), scheme);
    });
    for (const path of PAGES) {
      test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        await page.locator("main").first().waitFor();
        expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(scheme === "dark");
        expect(await scan(page)).toEqual([]);
      });
    }

    test("the home page box is accessible while it suggests tools", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await page.getByLabel(/Or paste text, JSON, code or a link/i).fill('{"a":1}');
      await expect(page.getByRole("list", { name: "Suggested tools" })).toBeVisible();
      expect(await scan(page)).toEqual([]);
    });

    test("the command palette is accessible", async ({ page }) => {
      // The backdrop fades in; without this, axe samples colours mid-fade and reports false contrast failures.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await page.getByRole("button", { name: /^Search/ }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(await scan(page)).toEqual([]);
    });
  });
}

test("focus is visible and moves logically through the header", async ({ page, isMobile, browserName }) => {
  test.skip(isMobile, "keyboard only");
  await page.goto("/");
  if (browserName === "webkit") {
    // Safari's Tab key skips links (and the skip link) unless the user turns on "Press Tab to highlight each item" or uses
    // Option+Tab, so the first stop is the search button. The ring is still checked on that first stop.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: /^Search/ }).first()).toBeFocused();
  } else {
    await page.keyboard.press("Tab"); // skip link
    await page.keyboard.press("Tab"); // logo
    await expect(page.getByRole("link", { name: "Toolwright home" })).toBeFocused();
  }
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe("none");
});

test("the reduced-motion preference is respected", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const behavior = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  expect(behavior).toBe("auto");
});
