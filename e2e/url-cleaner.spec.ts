import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { trackRequests } from "./helpers";

const TEXT = "Start at [the castle](https://example.com/castle?utm_source=chatgpt.com), then\n(see https://example.org/Tram_(28)?line=28&utm_source=chatgpt.com&ref=v2).  \n";

test.describe("URL Tracking Remover", () => {
  test("cleans the links in a text, lists what went, and keeps what is switched off", async ({ page }) => {
    const requests = trackRequests(page);
    await page.goto("/tools/url-cleaner");
    await page.getByRole("textbox", { name: "Links, or a text with links" }).fill(TEXT);
    const result = page.getByRole("textbox", { name: "Result", exact: true });
    await expect(result).toHaveValue("Start at [the castle](https://example.com/castle), then\n(see https://example.org/Tram_(28)?line=28&ref=v2).  \n");

    const found = page.getByRole("list", { name: "Parameters found" });
    await expect(page.getByText("2 of 2 links changed.")).toBeVisible();
    await expect(found.getByRole("switch", { name: "utm_source" })).toBeChecked();
    await expect(found).toContainText("2 removed");
    await expect(found.getByRole("switch", { name: "ref" })).not.toBeChecked();

    await found.getByRole("switch", { name: "utm_source" }).click();
    await expect(result).toHaveValue(TEXT);
    await found.getByRole("switch", { name: "ref" }).click();
    await expect(result).toHaveValue(TEXT.replace("&ref=v2", ""));

    // The choice is a part of the share link.
    await expect(page).toHaveURL(/#/);
    await page.reload();
    await expect(result).toHaveValue(TEXT.replace("&ref=v2", ""));
    await expect(found.getByRole("switch", { name: "utm_source" })).not.toBeChecked();
    expect(requests.external(new URL(page.url()).origin)).toEqual([]);
  });

  test("says when there is nothing to clean, and has no WCAG A/AA violations", async ({ page }) => {
    await page.goto("/tools/url-cleaner");
    const input = page.getByRole("textbox", { name: "Links, or a text with links" });
    await input.fill("no links here");
    await expect(page.getByText("No links found.")).toBeVisible();
    await input.fill("https://example.com/?id=1");
    await expect(page.getByText("1 link found, without a parameter from the list.")).toBeVisible();
    await page.getByRole("button", { name: "Sample" }).click();
    await expect(page.getByRole("list", { name: "Parameters found" })).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
  });
});
