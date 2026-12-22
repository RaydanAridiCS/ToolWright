import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const URL_PATH = "/tools/compare-env-files";
// Invented values that stand nowhere else on the page.
const LOCAL = `# Shop
DB_URL="postgres://app:Quokka77pass@db.example.com/shop"
API_TOKEN=Wombat88token#tail99
MAIL_FROM = Numbat Shop
SESSION="Bilby55
second66line"
SAME=Echidna44
POOL=1
POOL=Potoroo33
`;
const SERVER = `DB_URL=postgres://app:Dunnart22pass@db.example.com/shop
API_TOKEN=
SAME=Echidna44
ONLY_HERE=Quoll11
SESSION=x
MAIL_FROM='Numbat Shop'
POOL=Potoroo33
`;
const VALUES = ["Quokka77", "Wombat88", "tail99", "Numbat", "Bilby55", "second66", "Echidna44", "Potoroo33", "Dunnart22", "Quoll11", "postgres://"];

const open = async (page: Page) => {
  await page.goto(URL_PATH);
  await page.locator('input[type="file"]').setInputFiles([
    { name: ".env", mimeType: "text/plain", buffer: Buffer.from(LOCAL) },
    { name: "server.env", mimeType: "text/plain", buffer: Buffer.from(SERVER) },
  ]);
  await expect(page.getByTestId("env-summary")).toBeVisible();
};
/** Everything a person, a screen reader or a script could find in the page: markup, fields, title, address, storage. */
const everything = (page: Page) =>
  page.evaluate(() => [document.documentElement.outerHTML, document.title, location.href, ...Array.from(document.querySelectorAll("input, textarea"), (field) => (field as HTMLInputElement).value), JSON.stringify(localStorage), JSON.stringify(sessionStorage), JSON.stringify(history.state)].join("\n"));
const expectHidden = async (page: Page) => {
  const all = await everything(page);
  for (const value of VALUES) expect(all, value).not.toContain(value);
};
const row = (page: Page, name: string) => page.getByRole("table", { name: "Names" }).getByRole("row", { name: new RegExp(`^${name}\\b`) });

test.describe("Compare .env Files", () => {
  test("compares by name, and no value is in the page while hidden", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    const messages: string[] = [];
    page.on("console", (message) => messages.push(message.text()));
    await open(page);
    await expect(page.getByTestId("env-summary")).toHaveText("1 missing in a file, 1 empty in a file, 2 with different values, 3 the same.");
    await expect(row(page, "ONLY_HERE")).toContainText("Missing");
    await expect(row(page, "API_TOKEN")).toContainText("Empty");
    await expect(row(page, "DB_URL")).toContainText("Value AValue B");
    await expect(row(page, "SAME")).toContainText("Same");
    const problems = page.getByTestId("env-problems");
    for (const text of ["API_TOKEN has a # in its value and no quotes.", "MAIL_FROM has a space beside the equals sign.", "POOL was there before. The last one counts."]) await expect(problems).toContainText(text);
    await expectHidden(page);

    // Shown only when asked, and gone again after that.
    const reveal = page.getByRole("switch", { name: "Show the values" });
    await reveal.check();
    await expect(row(page, "SAME")).toContainText("Echidna44");
    await reveal.uncheck();
    await expect(row(page, "SAME")).toContainText("Has a value");
    await expectHidden(page);
    expect(messages.join("\n")).not.toMatch(new RegExp(VALUES.join("|")));
    expect(tracker.external(baseURL!)).toEqual([]);
  });

  test("takes pasted text into the list and not onto the screen", async ({ page }) => {
    await page.goto(URL_PATH);
    const box = page.getByRole("textbox", { name: "Paste a file" });
    const paste = (text: string) =>
      box.evaluate((field, data) => {
        const transfer = new DataTransfer();
        transfer.setData("text/plain", data);
        field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
      }, text);
    await paste(LOCAL);
    await expect(page.getByText("Pasted text 1").first()).toBeVisible();
    await expect(box).toHaveValue("");
    await paste(SERVER);
    await expect(page.getByTestId("env-summary")).toContainText("1 missing in a file");
    await expectHidden(page);
    await box.fill("TYPED=1");
    await page.getByRole("button", { name: "Add this text" }).click();
    await expect(page.getByText("Pasted text 3").first()).toBeVisible();
    await expect(box).toHaveValue("");
  });

  test("saves a file with the names and comments and without values", async ({ page }) => {
    await open(page);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
    const text = await readFile(await download.path(), "utf8");
    expect(text).toBe("# Shop\nDB_URL=\nAPI_TOKEN=\nMAIL_FROM=\nSESSION=\nSAME=\nPOOL=\n\nONLY_HERE=\n");
    await page.getByRole("switch", { name: "Add 1 name that only other files have" }).uncheck();
    await expect(page.getByRole("textbox", { name: "File without values" })).not.toHaveValue(/ONLY_HERE/);
    await page.getByRole("combobox", { name: "Show" }).selectOption("different");
    await expect(page.getByRole("table", { name: "Names" }).getByRole("row")).toHaveCount(3);
    await expectHidden(page);
  });

  test("converts to JSON and Docker Compose only when asked, with a warning", async ({ page }) => {
    await open(page);
    await expect(page.getByText("This writes every value onto the screen.")).toBeVisible();
    await page.getByRole("button", { name: "Convert and show the values" }).click();
    await expect(page.getByText("The values are on the screen now. Do not share this text.")).toBeVisible();
    const output = page.getByRole("textbox", { name: "File with the values" });
    expect(JSON.parse(await output.inputValue())).toEqual({ DB_URL: "postgres://app:Quokka77pass@db.example.com/shop", API_TOKEN: "Wombat88token", MAIL_FROM: "Numbat Shop", SESSION: "Bilby55\nsecond66line", SAME: "Echidna44", POOL: "Potoroo33" });
    await page.getByRole("radiogroup", { name: "Form" }).locator("label", { hasText: "Docker Compose" }).click();
    await expect(output).toHaveValue(/^environment:\n {2}DB_URL: "postgres:\/\/app:Quokka77pass@db\.example\.com\/shop"\n/);
    await page.getByRole("button", { name: "Hide it" }).click();
    await expectHidden(page);
  });

  for (const theme of ["light", "dark"]) {
    test(`has no accessibility problems and fits a phone (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("tw-theme", t), theme);
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(URL_PATH);
      await page.getByRole("button", { name: "Try two sample files" }).click();
      await expect(page.getByTestId("env-summary")).toBeVisible();
      await page.getByRole("button", { name: "Convert and show the values" }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    });
  }
});
