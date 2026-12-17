import { expect, test, type Page } from "@playwright/test";

const input = (page: Page) => page.getByPlaceholder(/Search \d+ tools…$/);

/** A few of the queries from packages/tools/tests/search.test.ts, checked where people use them. */
const QUERIES = [
  ["merge pdf online", "Merge PDF"],
  ["comprss pdf", "Compress PDF"],
  ["word to pdf", "Word to PDF"],
  ["pdf to word", "PDF to Word"],
  ["png to jpg", "Image Converter"],
  ["esign", "Sign PDF"],
  ["extract text from image", "Image to Text (OCR)"],
] as const;

async function openPalette(page: Page) {
  // The button is drawn before its script runs, so press it until the palette answers.
  await expect(async () => {
    if (!(await input(page).isVisible())) await page.getByRole("banner").getByRole("button", { name: /^Search/ }).first().click();
    await expect(input(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
}

test("the palette puts the right tool first for typos, filler words and X to Y", async ({ page }) => {
  await page.goto("/privacy");
  await openPalette(page);
  for (const [query, name] of QUERIES) {
    await input(page).fill(query);
    await expect(page.getByRole("option").first()).toContainText(name);
  }
});

test("the tools page gives the same first results", async ({ page }) => {
  for (const [query, name] of QUERIES) {
    await page.goto(`/tools?q=${encodeURIComponent(query)}`);
    await expect(page.getByRole("region", { name: "Results" }).getByRole("heading", { level: 3 }).first()).toHaveText(name);
  }
});

test("the palette lists conversion pages and guides under the tools", async ({ page }) => {
  await page.goto("/privacy");
  await openPalette(page);
  await input(page).fill("png to jpg");
  await expect(page.getByRole("group", { name: "Conversions" }).getByRole("option").first()).toHaveText(/PNG to JPG Converter/);
  await input(page).fill("redact pdf");
  await expect(page.getByRole("group", { name: "Guides" }).getByRole("option", { name: "How to redact a PDF properly" })).toBeVisible();
  const headings = await page.locator("[cmdk-group-heading]").allTextContents();
  expect(headings[0]).toBe("Tools");
  await page.getByRole("option", { name: "How to redact a PDF properly" }).click();
  await expect(page).toHaveURL(/\/guides\/how-to-redact-a-pdf-properly$/);
});

test.describe("before the list has arrived", () => {
  // The service worker would fetch the scripts itself, past the routes these tests set up.
  test.use({ serviceWorkers: "block" });

  test("Enter pressed before the list has arrived still opens the first result", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard only");
    await page.goto("/privacy");
    // Hold back every script that is asked for from now on, as a slow connection would.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.waitForLoadState("networkidle");
    await page.route(/\/_next\/static\/.*\.js/, async (route) => {
      await held;
      await route.continue();
    });
    await page.keyboard.press("Control+k");
    await expect(input(page)).toBeVisible();
    await expect(page.getByText("Loading the list of tools…")).toBeVisible();
    await page.keyboard.type("merge pdf");
    await page.keyboard.press("Enter");
    release();
    await expect(page).toHaveURL(/\/tools\/merge-pdf$/);
  });

  test("says so when the list cannot be loaded, and tries again", async ({ page }) => {
    await page.goto("/privacy");
    await page.waitForLoadState("networkidle");
    await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
    await openPalette(page);
    await expect(page.getByText(/could not be loaded/)).toBeVisible();
    await page.unroute(/\/_next\/static\/.*\.js/);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("option", { name: /Merge PDF/ })).toBeVisible();
  });
});
