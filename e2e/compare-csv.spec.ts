import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const open = async (page: Page, side: "old" | "new", name: string, text: string | Buffer) =>
  page.getByLabel(`Drop the ${side} file, or click to browse`).setInputFiles({ name, mimeType: "text/csv", buffer: typeof text === "string" ? Buffer.from(text) : text });
const table = (page: Page) => page.getByRole("table", { name: "Differences" });

const OLD = 'id,name,note\r\n007,Ada,"first\r\nsecond"\r\n012,Linus,x\r\n015,Grace,y\r\n';
const NEW = "note;id;since;name\ny;015;2024;Grace\nx;012;2025;Linus T.\nz;020;2026;Alan\n";

test.describe("Compare Two CSV Files", () => {
  test("matches rows by key across another order, a new column and another separator, and downloads the result", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto("/tools/compare-csv");
    await open(page, "old", "old.csv", OLD);
    await expect(page.getByText("3 rows, 3 columns")).toBeVisible();
    await open(page, "new", "new.csv", NEW);
    await expect(page.getByTestId("csv-result")).toHaveText("3 rows are different");
    await expect(page.getByRole("combobox", { name: "Match rows by, column 1" })).toHaveValue("id");
    await expect(page.getByText("Only in the new file: since")).toBeVisible();
    await expect(table(page).getByRole("row", { name: /~? ?changed 012 .*Linus changed to Linus T\./ })).toBeVisible();
    await expect(table(page).getByRole("row", { name: /removed/ })).toContainText("007");

    await page.getByRole("button", { name: "Old line 2" }).click();
    expect(await page.getByTestId("whole-row").innerText()).toContain("first\nsecond");

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as CSV" }).click()]);
    expect(download.suggestedFilename()).toBe("differences.csv");
    expect(await readFile(await download.path(), "utf8")).toBe(
      '\uFEFFChange,Line in old file,Line in new file,id,note,since,name,name (old)\r\nremoved,2,,007,"first\r\nsecond",,Ada,\r\nchanged,4,3,012,x,2025,Linus T.,Linus\r\nadded,,4,020,z,2026,Alan,\r\n',
    );
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(page.url()).toMatch(/\/tools\/compare-csv$/);
  });

  test("reports repeated keys, and takes a second column into the key", async ({ page }) => {
    await page.goto("/tools/compare-csv");
    await page.getByRole("textbox", { name: "Old file, pasted rows" }).fill("order,item,n\n1,a,5\n1,b,6\n2,a,7");
    await page.getByRole("textbox", { name: "New file, pasted rows" }).fill("order,item,n\n1,a,5\n1,b,9\n2,a,7");
    await expect(page.getByText("Match rows by", { exact: true })).toBeVisible();
    const key = page.getByRole("group", { name: "Match rows by" });
    await expect(key.getByRole("combobox")).toHaveCount(1);
    await key.getByRole("combobox").selectOption("order");
    await expect(page.getByText("1 key comes more than once")).toBeVisible();
    await expect(page.getByText("1 (2 in the old file, 2 in the new)", { exact: false })).toBeVisible();
    await key.getByRole("button", { name: "Add a column" }).click();
    await expect(page.getByText("1 key comes more than once")).toBeHidden();
    await expect(page.getByTestId("csv-result")).toHaveText("1 row is different");
    await expect(table(page).getByRole("row", { name: /6 changed to 9/ })).toBeVisible();
  });

  test("the settings and the filter change what counts as different", async ({ page }) => {
    await page.goto("/tools/compare-csv");
    await page.getByRole("button", { name: "Try two sample files" }).click();
    await expect(page.getByTestId("csv-result")).toHaveText("3 rows are different");
    await expect(table(page).getByRole("columnheader")).toHaveCount(7);
    await page.getByRole("switch", { name: "Show all columns" }).uncheck();
    await expect(table(page).getByRole("columnheader")).toHaveText(["Row", "Change", "id", "plan", "city"]);
    await page.locator("label", { hasText: "Removed 1" }).click();
    await expect(table(page).getByRole("row")).toHaveCount(2);
    await expect(table(page)).toContainText("Alan Turing");
    await page.getByRole("switch", { name: "Ignore the order of rows" }).uncheck();
    await expect(page.getByTestId("csv-result")).toHaveText("4 rows are different");
    await page.getByRole("combobox", { name: "Separator, old file" }).selectOption("|");
    await expect(page.getByText("no column in common")).toBeVisible();
  });

  test("a changed row does not make the page wider than a phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/tools/compare-csv");
    await page.getByRole("button", { name: "Try two sample files" }).click();
    await expect(table(page).getByRole("row")).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  for (const theme of ["light", "dark"]) {
    test(`the result has no accessibility problems (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("tw-theme", t), theme);
      await page.goto("/tools/compare-csv");
      await page.getByRole("button", { name: "Try two sample files" }).click();
      await page.getByRole("button", { name: /^Line 2/ }).click();
      await expect(page.getByTestId("whole-row")).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    });
  }

  test("100,000 rows on each side stay usable: only visible rows are drawn, and the last one can be reached", async ({ page }) => {
    test.setTimeout(90_000);
    const make = (change: boolean) => `id,name,city,sum\n${Array.from({ length: 100_000 }, (_, i) => `${String(i).padStart(6, "0")},Name ${i},City ${i % 50},${change && i % 2 ? i + 1 : i}`).join("\n")}`;
    await page.goto("/tools/compare-csv");
    await open(page, "old", "old.csv", make(false));
    await open(page, "new", "new.csv", make(true));
    await expect(page.getByTestId("csv-result")).toHaveText("50,000 rows are different", { timeout: 45_000 });
    await expect(table(page)).toContainText("000001");
    expect(await table(page).getByRole("row").count()).toBeLessThan(60);
    const region = page.getByRole("region", { name: "Differences" });
    await region.focus();
    await page.keyboard.press("End");
    await expect(table(page)).toContainText("099999");
    expect(await table(page).getByRole("row").count()).toBeLessThan(60);
  });
});
