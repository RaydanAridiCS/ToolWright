import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const CANARY = "CANARY-long-text-5518";
const rows = Array.from({ length: 40_000 }, (_, id) => ({ id, name: `Made-up customer ${id}`, city: "Lisbon", note: id === 39_999 ? CANARY : "" }));
const json = JSON.stringify(rows);

const openFile = (page: Page, name: string, text: string) => page.getByLabel("Open a file").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });

/** Pastes as a visitor does, without needing the clipboard of the computer. */
const paste = (page: Page, label: string, text: string) =>
  page.getByLabel(label, { exact: true }).evaluate((box, text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);

test.describe("Texts that are too long for a box", () => {
  test("a JSON file is worked on beside the page, saved whole and kept out of the address", async ({ page, baseURL }) => {
    const requests = trackRequests(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/tools/json-formatter");
    await openFile(page, "made-up.json", json);
    await expect(page.getByText(`The first 100,000 of ${json.length.toLocaleString("en-US")} characters are shown.`)).toBeVisible();
    await expect(page.getByText(/Copy and Download use all of it/).last()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Result", { exact: true })).toHaveValue(/^\[\n {2}\{\n {4}"id": 0,/, { timeout: 30_000 });

    const save = async () => {
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
      return readFile((await download.path())!, "utf8");
    };
    expect(await save()).toBe(JSON.stringify(rows, null, 2));

    // The options still work, on all of the text.
    await page.getByLabel("Action").selectOption("minify");
    await expect(page.getByLabel("Result", { exact: true })).toHaveValue(/^\[\{"id":0,/, { timeout: 30_000 });
    expect(await save()).toBe(json);

    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
    expect(new URL(page.url()).hash.length).toBeLessThan(300);
    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.containing(CANARY)).toEqual([]);

    await page.getByRole("button", { name: "Clear" }).click();
    await page.getByLabel("JSON", { exact: true }).fill("[1]");
    await expect(page.getByLabel("Result", { exact: true })).toHaveValue("[1]");
  });

  test("a mistake far down in the file is named, and nothing is offered to save", async ({ page }) => {
    await page.goto("/tools/json-formatter");
    await openFile(page, "broken.json", `${json.slice(0, -1)},,]`);
    await expect(page.getByRole("alert").filter({ hasText: /line 1/i })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeDisabled();
  });

  test("a long paste is counted whole", async ({ page }) => {
    await page.goto("/tools/word-counter");
    await paste(page, "Your text", "river garden stone\n".repeat(80_000));
    await expect(page.getByText("240,000", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("It is too long to edit here. The page works on all of it.")).toBeVisible();
  });

  test("works without a connection once the page was opened", async ({ page, context }) => {
    await page.goto("/tools/json-formatter");
    await expect(page.getByLabel("JSON", { exact: true })).toBeEditable();
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await openFile(page, "made-up.json", json);
    await expect(page.getByLabel("Result", { exact: true })).toHaveValue(/^\[\n {2}\{/, { timeout: 30_000 });
  });
});
