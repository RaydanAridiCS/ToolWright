import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const open = async (page: Page, name: string, text: string | Buffer) => page.getByLabel("Drop the file, or click to browse").setInputFiles({ name, mimeType: "text/csv", buffer: typeof text === "string" ? Buffer.from(text) : text });
const rows = (page: Page) => page.getByRole("table", { name: "Rows" });
const ids = (page: Page) => rows(page).locator("tbody tr[aria-rowindex] td:nth-child(2)");
const columns = (page: Page) => page.getByRole("table", { name: "Columns" });
const save = async (page: Page) => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download / }).click()]);
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), "utf8") };
};

const LIST = 'id;name;note;sum\r\n007; Ada ;;1,5\r\n012;"Linus; T.";;12,25\r\n007;Ada;;1,5\r\n;;;\r\n1-2;"two\r\nlines";;9\r\n';

test.describe("CSV Viewer and Cleaner", () => {
  test("cleans step by step, takes a step back, and downloads what is shown", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto("/tools/csv-viewer");
    await open(page, "list.csv", LIST);
    await expect(page.getByText("5 rows, 4 columns")).toBeVisible();
    await expect(ids(page)).toHaveText(["007", "012", "007", "", "1-2"]);

    await page.getByRole("button", { name: "Remove duplicate rows" }).click();
    await expect(page.getByText("There are no duplicate rows.")).toBeVisible();
    await page.getByRole("button", { name: "Take off spaces around values" }).click();
    const steps = page.getByRole("list", { name: "Clean-up steps" });
    await expect(steps).toContainText("Spaces taken off in 1 row");
    await page.getByRole("button", { name: "Remove duplicate rows" }).click();
    await expect(steps).toContainText("1 duplicate row removed, compared by the whole row");
    await page.getByRole("button", { name: "Remove empty rows" }).click();
    await page.getByRole("button", { name: "Remove empty columns" }).click();
    await expect(steps).toContainText("1 empty column removed: note");
    await expect(ids(page)).toHaveText(["007", "012", "1-2"]);

    // Without the spaces step, the two rows with Ada are different again.
    await steps.getByRole("button", { name: "Undo: Spaces taken off in 1 row" }).click();
    await expect(steps).toContainText("0 duplicate rows removed");
    await expect(ids(page)).toHaveText(["007", "012", "007", "1-2"]);

    await rows(page).getByRole("button", { name: "sum" }).click();
    await expect(ids(page)).toHaveText(["007", "007", "1-2", "012"]);
    await rows(page).getByRole("button", { name: "sum" }).click();
    await expect(rows(page).getByRole("columnheader", { name: "sum" })).toHaveAttribute("aria-sort", "descending");
    await expect(ids(page)).toHaveText(["012", "1-2", "007", "007"]);

    await page.getByRole("button", { name: "Add a filter" }).click();
    await page.getByRole("combobox", { name: "Filter 1, column" }).selectOption("sum");
    await page.getByRole("combobox", { name: "Filter 1, test" }).selectOption("is more than");
    await page.getByRole("textbox", { name: "Filter 1, value" }).fill("8,5");
    await expect(page.getByTestId("row-count")).toHaveText("2 of 4 rows");
    await columns(page).getByRole("button", { name: "Move sum up" }).click();
    await expect(columns(page).getByRole("button", { name: "Move sum up" })).toBeFocused();
    await expect(rows(page).getByRole("columnheader")).toHaveText(["Line", "id", "sum", "name"]);

    expect(await save(page)).toEqual({ name: "list-clean.csv", text: '\uFEFFid;sum;name\r\n012;12,25;"Linus; T."\r\n1-2;9;"two\r\nlines"\r\n' });
    await columns(page).getByRole("switch", { name: "name" }).uncheck();
    await page.getByRole("combobox", { name: "Separator of the download" }).selectOption("Tab");
    await page.getByRole("switch", { name: "Mark the file as UTF-8" }).uncheck();
    expect(await save(page)).toEqual({ name: "list-clean.tsv", text: "id\tsum\r\n012\t12,25\r\n1-2\t9\r\n" });

    expect(tracker.external(baseURL!)).toEqual([]);
    expect(page.url()).toMatch(/\/tools\/csv-viewer$/);
  });

  test("names the rows with a problem and shows only those, and reads letters that are not UTF-8", async ({ page }) => {
    await page.goto("/tools/csv-viewer");
    // "name" and "city" in Arabic as Windows-1256, then a short row and a row with another separator.
    await open(page, "old.csv", Buffer.concat([Buffer.from([0xc7, 0xd3, 0xe3]), Buffer.from(",city,n\nAda,London,1\nLinus,2\nGrace;New York;3\n")]));
    await expect(page.getByText("1 row with too few fields: line 3.")).toBeVisible();
    await expect(page.getByText("1 row with another separator: line 4.")).toBeVisible();
    await page.getByRole("combobox", { name: "Letters, file" }).selectOption("Arabic");
    await expect(rows(page).getByRole("columnheader").nth(1)).toHaveText("اسم");
    await page.getByRole("switch", { name: "Only rows with a problem" }).check();
    await expect(ids(page)).toHaveText(["Linus", "Grace;New York;3"]);
    await page.getByRole("button", { name: "Line 4, show the whole row" }).click();
    await expect(page.getByTestId("whole-row")).toContainText("Grace;New York;3");
  });

  test("the facts are about the rows that are shown", async ({ page }) => {
    await page.goto("/tools/csv-viewer");
    await page.getByRole("button", { name: "Try a sample file" }).click();
    const score = columns(page).getByRole("row", { name: /score/ });
    await expect(score.getByRole("cell")).toHaveText(["", "5", "2", "4", "9", "104"]);
    await page.getByRole("searchbox", { name: "Search" }).fill("LONDON");
    await expect(page.getByTestId("row-count")).toHaveText("3 of 7 rows");
    await expect(score.getByRole("cell")).toHaveText(["", "3", "0", "2", "9", "91.5"]);
    await page.getByRole("searchbox", { name: "Search" }).fill("nobody");
    await expect(page.getByText("No row fits the search and the filters.")).toBeVisible();
  });

  test("works with the keyboard", async ({ page }) => {
    await page.goto("/tools/csv-viewer");
    await page.getByRole("button", { name: "Try a sample file" }).click();
    await rows(page).getByRole("button", { name: "name" }).focus();
    await page.keyboard.press("Enter");
    await expect(rows(page).getByRole("columnheader", { name: "name" })).toHaveAttribute("aria-sort", "ascending");
    await expect(ids(page).first()).toHaveText("007");
    await expect(rows(page).getByRole("button", { name: "name" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(rows(page).getByRole("columnheader", { name: "name" })).toHaveAttribute("aria-sort", "descending");
    await columns(page).getByRole("button", { name: "Move name up" }).focus();
    await page.keyboard.press("Enter");
    // It is the first column now, so the focus goes to the button that still does something.
    await expect(columns(page).getByRole("button", { name: "Move name down" })).toBeFocused();
    await expect(rows(page).getByRole("columnheader").nth(1)).toHaveText("name");
  });

  test("a CSV file from the home page opens here", async ({ page }) => {
    await page.goto("/");
    await page.locator('input[type="file"]').first().setInputFiles({ name: "people.csv", mimeType: "text/csv", buffer: Buffer.from("id,name\n007,Ada\n") });
    await page.getByRole("link", { name: /CSV Viewer and Cleaner/ }).or(page.getByRole("button", { name: /CSV Viewer and Cleaner/ })).first().click();
    await expect(page).toHaveURL(/\/tools\/csv-viewer$/);
    await expect(ids(page)).toHaveText(["007"]);
  });

  for (const theme of ["light", "dark"]) {
    test(`the table has no accessibility problems and fits a phone (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("tw-theme", t), theme);
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto("/tools/csv-viewer");
      await page.getByRole("button", { name: "Try a sample file" }).click();
      await page.getByRole("button", { name: "Remove duplicate rows" }).click();
      await page.getByRole("button", { name: "Take off spaces around values" }).click();
      await page.getByRole("button", { name: "Add a filter" }).click();
      await page.getByRole("button", { name: /^Line 2,/ }).click();
      await expect(page.getByTestId("whole-row")).toBeVisible();
      await expect(columns(page)).not.toContainText("…");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    });
  }

  test("100,000 rows open and sort without freezing the page, and come back unchanged", async ({ page }) => {
    test.setTimeout(90_000);
    const text = `id,name,city,sum\r\n${Array.from({ length: 100_000 }, (_, i) => `${String((i * 7919) % 100_000).padStart(6, "0")},Name ${i},City ${i % 50},${i % 1000}.50`).join("\r\n")}\r\n`;
    await page.goto("/tools/csv-viewer");
    await page.evaluate(() => {
      const w = window as unknown as { longest: number };
      w.longest = 0;
      let last = performance.now();
      const tick = () => {
        const now = performance.now();
        w.longest = Math.max(w.longest, now - last);
        last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await open(page, "large.csv", text);
    await expect(page.getByTestId("row-count")).toHaveText("100,000 rows", { timeout: 30_000 });
    await page.getByRole("switch", { name: "Mark the file as UTF-8" }).uncheck();
    expect((await save(page)).text === text).toBe(true);
    await rows(page).getByRole("button", { name: "id" }).click();
    await expect(ids(page).nth(1)).toHaveText("000001", { timeout: 30_000 });
    await page.getByRole("region", { name: "Rows" }).focus();
    await page.keyboard.press("End");
    await expect(rows(page)).toContainText("099999");
    // Another order starts at the top again.
    await rows(page).getByRole("button", { name: "id" }).click();
    await expect(ids(page).first()).toHaveText("099999", { timeout: 30_000 });
    await expect(rows(page).locator('tr[aria-rowindex="2"]')).toBeVisible();
    expect(await rows(page).getByRole("row").count()).toBeLessThan(60);
    expect(await page.evaluate(() => (window as unknown as { longest: number }).longest)).toBeLessThan(1500);
  });
});
