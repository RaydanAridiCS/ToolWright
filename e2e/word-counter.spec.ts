import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test.describe("Word & Character Counter", () => {
  test("the new controls work with the keyboard alone, and the copied counts match the page", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const tracker = trackRequests(page);
    await page.goto("/tools/word-counter");
    const press = async (name: string) => {
      await page.getByRole("button", { name, exact: true }).focus();
      await page.keyboard.press("Enter");
    };
    const words = page.locator("dt", { hasText: /^Words$/ }).locator("xpath=following-sibling::dd[1]");

    await press("Sample");
    await expect(words).not.toHaveText("0");
    await press("Copy counts");
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const shown = await page.locator("section", { has: page.getByRole("heading", { name: "Counts", exact: true }) }).last().locator("dt").evaluateAll((all) => all.map((dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`));
    // Windows turns the line breaks on its clipboard into CRLF.
    expect(copied.split(/\r?\n/)).toEqual(shown);
    expect(shown).toHaveLength(9);

    await page.evaluate(() => navigator.clipboard.writeText("one two three"));
    await press("Paste");
    await expect(words).toHaveText("3");

    const chooser = page.waitForEvent("filechooser");
    await press("Open file");
    await (await chooser).setFiles({ name: "essay.md", mimeType: "text/markdown", buffer: Buffer.from("# Essay\n\nfour more words here") });
    await expect(words).toHaveText("6");

    await page.getByLabel("Limit (optional)").focus();
    await page.keyboard.type("5");
    await expect(page.getByText("1 word over")).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(tracker.external(baseURL!)).toEqual([]);
  });

  test("fits a phone, with every control in reach", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/tools/word-counter");
    await page.getByRole("button", { name: "Sample" }).click();
    await page.getByLabel("Limit (optional)").fill("20");
    await page.getByLabel("Count in").selectOption("characters");
    await expect(page.getByText(/characters over$/)).toBeVisible();
    for (const name of ["Sample", "Paste", "Open file", "Clear", "Copy counts"]) {
      const at = (await page.getByRole("button", { name }).boundingBox())!;
      expect(at.x, name).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width, name).toBeLessThanOrEqual(360);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
