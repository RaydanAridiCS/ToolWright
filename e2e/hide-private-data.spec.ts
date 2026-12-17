import { expect, test } from "@playwright/test";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/hide-private-data";
const TOKEN = ["eyJhbGciOiJub25lIn0", "eyJzdWIiOiJleGFtcGxlIn0", "c2lnbmF0dXJl"].join("."); // made up, not signed
const TEXT = `Ann Example (ann@example.com, +44 20 7946 0123) uses 203.0.113.7.
Token ${TOKEN}
password: winter-2026!
Again: ann@example.com`;
const HIDDEN = `[NAME_1] ([EMAIL_1], [PHONE_1]) uses [IP_1].
Token [KEY_1]
password: [PASSWORD_1]
Again: [EMAIL_1]`;

test.describe("Hide Private Data Before AI", () => {
  test("hides a text, keeps the values in memory only, and restores the answer", async ({ page, baseURL, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions differ");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await page.getByLabel("Text with private data", { exact: true }).fill(TEXT);
    await page.getByLabel("Word or name").fill("Ann Example");
    await page.keyboard.press("Enter");

    await expect(page.getByTestId("hidden-count")).toHaveText("7 places hidden");
    await expect(page.locator("mark")).toHaveText(["[NAME_1]", "[EMAIL_1]", "[PHONE_1]", "[IP_1]", "[KEY_1]", "[PASSWORD_1]", "[EMAIL_1]"]);
    await expect(page.getByText("Placeholder 1 of 7: [NAME_1], Name")).toBeVisible();
    await expect(page.getByText("This finds patterns, not everything.")).toBeVisible();
    await page.getByRole("button", { name: "Copy text to send" }).click();
    await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n")).toBe(HIDDEN);

    // The text changes after it was sent: the answer to the old one can still be restored.
    await page.getByLabel("Text with private data", { exact: true }).fill("New text for bob@example.com");
    await expect(page.locator("mark")).toHaveText(["[EMAIL_2]"]);
    await page.getByLabel("Answer with placeholders", { exact: true }).fill("Dear {{name_1}}, I wrote to [EMAIL\\_1] and [EMAIL_9].");
    await expect(page.getByLabel("Restored answer", { exact: true })).toHaveValue("Dear Ann Example, I wrote to ann@example.com and [EMAIL_9].");
    await expect(page.getByTestId("restored-count")).toContainText("2 placeholders");
    await expect(page.getByText("These could not be matched")).toBeVisible();

    await expectKeptPrivate(page, ["ann@example.com", "Ann Example", "winter-2026", "EMAIL_1"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    for (const secret of ["ann@example.com", "winter-2026", TOKEN]) expect(tracker.containing(secret)).toEqual([]);

    await page.reload();
    await page.getByLabel("Answer with placeholders", { exact: true }).fill("Dear [NAME_1]");
    await expect(page.getByLabel("Restored answer", { exact: true })).toHaveValue("Dear [NAME_1]");
  });

  test("a whole text goes out and comes back identical", async ({ page }) => {
    await page.goto(PATH);
    await page.getByLabel("Text with private data", { exact: true }).fill(TEXT);
    const shown = page.getByRole("region", { name: "Text to send" });
    await expect(shown).toContainText("[EMAIL_1]");
    await page.getByLabel("Answer with placeholders", { exact: true }).fill((await shown.textContent())!);
    await expect(page.getByLabel("Restored answer", { exact: true })).toHaveValue(TEXT);
  });

  test("a value can be kept, selected text can be hidden, and everything can be forgotten", async ({ page }) => {
    await page.goto(PATH);
    const box = page.getByLabel("Text with private data", { exact: true });
    await box.fill("Project Falcon: ask ann@example.com");
    await page.getByRole("switch", { name: "ann@example.com" }).click();
    await expect(page.locator("mark")).toHaveCount(0);
    await expect(page.getByText("stays", { exact: true })).toBeVisible();

    await box.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(8, 14));
    await page.getByLabel("Kind").selectOption("other");
    await page.getByRole("button", { name: "Hide selected text" }).click();
    await expect(page.locator("mark")).toHaveText(["[PRIVATE_1]"]);
    await page.getByRole("button", { name: "Remove Falcon" }).click();
    await expect(page.locator("mark")).toHaveCount(0);

    await page.getByRole("button", { name: "Forget everything" }).click();
    await expect(box).toHaveValue("");
    await expect(page.getByRole("button", { name: "Forget everything" })).toHaveCount(0);
  });
});
