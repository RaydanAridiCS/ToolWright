import { expect, test } from "@playwright/test";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/ai-writing-signs";
const BOX = "English text to check";
const count = (label: string) => `dl.grid dt:text-is("${label}") + dd`;

test.describe("AI Writing Signs", () => {
  test("marks each group with a reason, and keeps the text private", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await expect(page.getByText("These signs are not proof", { exact: true })).toBeVisible();
    await page.getByLabel(BOX, { exact: true }).fill("Dear [Your Name], we delve into bread\u200B turn0search0. Nothing else is odd, zanzibarword.");

    await expect(page.locator(count("Leftovers"))).toHaveText("2");
    await expect(page.locator(count("Hidden characters"))).toHaveText("1");
    await expect(page.locator(count("Style, weak signs"))).toHaveText("1");
    await expect(page.locator("mark")).toHaveText(["[Your Name]", "delve into", "ZWSP", "turn0search0"]);
    await expect(page.getByText("Sign 1 of 4: Placeholder that was not filled in")).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Sign 2 of 4: Stock phrase")).toBeVisible();
    await expect(page.getByText("Look at, study, go into.")).toBeVisible();

    await expectKeptPrivate(page, ["zanzibarword"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    expect(tracker.containing("zanzibarword")).toEqual([]);
  });

  test("gives no score, and no verdict when nothing is found", async ({ page }) => {
    await page.goto(PATH);
    const box = page.getByLabel(BOX, { exact: true });
    await box.fill("Thanks for the photos. The one by the lake made me laugh.");
    await expect(page.getByTestId("no-signs")).toHaveText("None of these signs were found");
    await expect(page.getByText("That does not show who or what wrote the text.")).toBeVisible();
    const tool = page.locator("main");
    await page.getByRole("button", { name: "Sample" }).click();
    await expect(page.locator("mark").first()).toBeVisible();
    await expect(tool).not.toContainText(/\d\s?%|likely AI|human-written|written by a human|AI-generated text detected/i);

    await box.fill("Der Bus kam zu spät und es war kalt, also gingen wir zurück ins Haus und kochten Tee, bevor der Regen anfing und der Abend kam.");
    await expect(page.getByText("This does not look like an English text.")).toBeVisible();
  });
});
