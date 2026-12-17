import { expect, test } from "@playwright/test";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/suspicious-link-checker";
const BOX = "Links, a message or HTML";

test.describe("Suspicious Link Checker", () => {
  test("shows the domain and the signs of each link, and opens nothing", async ({ page, baseURL, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions differ");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await page.getByLabel(BOX, { exact: true }).fill("Pay here: https://paypal.com.zanzibar.example/login or see https://www.example.org/hours.");

    await expect(page.getByTestId("link-count")).toHaveText("2 links, signs in 1");
    await expect(page.getByTestId("link-domain")).toHaveText(["zanzibar.example", "example.org"]);
    const rows = page.getByRole("list", { name: "Checked links" }).locator(":scope > li");
    await expect(rows.nth(0)).toContainText("The name paypal is in the address, but the domain is another one");
    await expect(rows.nth(1)).toContainText("None of these signs were found. That does not mean the link is safe.");
    await expect(page.locator('a[href*="zanzibar"], a[href*="example.org"]')).toHaveCount(0);

    await page.getByRole("button", { name: "Copy all defanged" }).click();
    await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n")).toBe("hxxps://paypal[.]com[.]zanzibar[.]example/login\nhxxps://www[.]example[.]org/hours");

    await expectKeptPrivate(page, ["zanzibar"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    expect(tracker.containing("zanzibar")).toEqual([]);
  });

  test("compares the text of a link in HTML with its target, without running the HTML", async ({ page }) => {
    await page.goto(PATH);
    const title = await page.title();
    await page.getByLabel(BOX, { exact: true }).fill(`<a href="https://example.net/a"><img src=x onerror="document.title='run'">www.example.com</a> <a href="mailto:ann@example.com">Ann</a>`);
    const list = page.getByRole("list", { name: "Checked links" });
    await expect(list).toContainText("The text shows another address");
    await expect(list).toContainText("A reader sees example.com, but the link goes to example.net.");
    await expect(page.getByText("1 link to a mail address or something else that is not a web page was left out.")).toBeVisible();
    expect(await page.title()).toBe(title);
  });

  test("says so when there is no link", async ({ page }) => {
    await page.goto(PATH);
    await page.getByLabel(BOX, { exact: true }).fill("See you at 5.30, Ann. Mail ann@example.com");
    await expect(page.getByText("No web link was found in this text.")).toBeVisible();
  });
});
