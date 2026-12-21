import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SLUGS = ["compound-interest-calculator", "loan-calculator", "mortgage-affordability-calculator", "salary-converter", "tip-calculator"];

test("a currency chosen in one money calculator is kept in the others, in the link and in the CSV", async ({ page, browser, baseURL }) => {
  await page.goto("/tools/loan-calculator");
  await page.getByLabel("Currency").selectOption("KWD");
  await expect(page.getByTestId("payment")).toHaveText(/^KWD\s1,580\.170$/);
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV" }).click()]);
  expect((await readFile((await csv.path())!, "utf8")).split("\n")[1]).toMatch(/^1,1580\.170,/);

  for (const slug of SLUGS) {
    await page.goto(`/tools/${slug}`);
    await expect(page.getByLabel("Currency")).toHaveValue("KWD");
  }
  // Somebody else, who never chose a currency, opens the link.
  await expect(page).toHaveURL(/#s=/);
  const other = await browser.newContext({ baseURL });
  const guest = await other.newPage();
  await guest.goto(page.url());
  await expect(guest.getByLabel("Currency")).toHaveValue("KWD");
  expect(await guest.evaluate(() => localStorage.getItem("tw-currency"))).toBeNull();
  await other.close();
});

test("the calculators with a currency field fit a phone, break no number in two and stay accessible", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const slug of SLUGS) {
    await page.goto(`/tools/${slug}`);
    await page.getByLabel("Currency").selectOption("KWD"); // the longest: a code, and three decimals
    const lines = await page.locator("[data-money]").evaluateAll((all) =>
      all.map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      }),
    );
    expect(lines.length, slug).toBeGreaterThan(0);
    expect(new Set(lines), slug).toEqual(new Set([1]));
    expect(await page.evaluate(() => document.documentElement.scrollWidth), slug).toBeLessThanOrEqual(360);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations, slug).toEqual([]);
  }
});
