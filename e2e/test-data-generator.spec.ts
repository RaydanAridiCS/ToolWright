import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const URL_PATH = "/tools/test-data-generator";
const columns = (page: Page) => page.getByTestId("columns").locator("> li");
const preview = (page: Page) => page.getByTestId("preview");
const save = async (page: Page) => {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Download/ }).click();
  const download = await waiting;
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), "utf8") };
};

test("makes the same file again from the shared link", async ({ page, context }) => {
  const requests = trackRequests(page);
  await page.goto(URL_PATH);
  await expect(preview(page)).toContainText('"id": 1');
  await page.getByRole("button", { name: "New seed" }).click();
  await page.getByRole("textbox", { name: "Rows" }).fill("50");
  await columns(page).nth(1).getByRole("textbox", { name: "Name" }).fill("customer");
  const first = await save(page);
  const rows = JSON.parse(first.text) as Record<string, unknown>[];
  expect(first.name).toBe("test-data.json");
  expect(rows).toHaveLength(50);
  expect(Object.keys(rows[0]!)).toEqual(["id", "customer", "email", "phone", "created_at", "total", "status"]);
  expect(rows.every(({ email }) => /@example\.(com|net|org)$/.test(String(email)))).toBe(true);

  await expect(page).toHaveURL(/#/);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(columns(other).nth(1).getByRole("textbox", { name: "Name" })).toHaveValue("customer");
  expect((await save(other)).text).toBe(first.text);
  expect(requests.external(new URL(page.url()).origin)).toEqual([]);
});

test("reads a CREATE TABLE statement and writes SQL for the chosen database", async ({ page }) => {
  await page.goto(URL_PATH);
  await page.getByText("Start from a JSON sample or a CREATE TABLE statement").click();
  await page.getByRole("textbox", { name: "JSON sample or CREATE TABLE statement" }).fill("CREATE TABLE shop.users (id serial PRIMARY KEY, last_name varchar(40), role varchar(9) CHECK (role IN ('it''s me', 'admin')), active boolean)");
  await page.getByRole("button", { name: "Guess the columns" }).click();
  await expect(page.getByText("4 columns found.")).toBeVisible();
  await expect(columns(page)).toHaveCount(4);
  await page.getByText("SQL", { exact: true }).click();
  await expect(preview(page)).toContainText('INSERT INTO "shop"."users" ("id", "last_name", "role", "active") VALUES');
  await expect(preview(page)).toContainText("'it''s me'");
  await page.getByRole("combobox", { name: "Database" }).selectOption("sqlserver");
  await expect(preview(page)).toContainText("INSERT INTO [shop].[users]");
  await expect(page).not.toHaveURL(/CREATE/);
  await page.getByRole("textbox", { name: "JSON sample or CREATE TABLE statement" }).fill("select 1");
  await page.getByRole("button", { name: "Guess the columns" }).click();
  await expect(page.getByText("There is no CREATE TABLE statement")).toBeVisible();
});

test("adds, moves and removes columns, and says what is wrong", async ({ page }) => {
  await page.goto(URL_PATH);
  await page.getByRole("button", { name: "Add a column" }).click();
  const added = columns(page).nth(7);
  await added.getByRole("textbox", { name: "Name" }).fill("email");
  await expect(added.getByText("Another column has this name.")).toBeVisible();
  await expect(preview(page)).toBeHidden();
  await added.getByRole("textbox", { name: "Name" }).fill("score");
  await added.getByRole("combobox", { name: "Type" }).selectOption("number");
  await added.getByRole("textbox", { name: "From" }).fill("9");
  await added.getByRole("textbox", { name: "To" }).fill("7");
  await expect(added.getByText("From is larger than To.")).toBeVisible();
  await added.getByRole("textbox", { name: "To" }).fill("9");
  await expect(preview(page)).toContainText('"score": 9');
  await page.getByRole("button", { name: "Move score up" }).click();
  await expect(columns(page).nth(6).getByRole("textbox", { name: "Name" })).toHaveValue("score");
  await page.getByRole("button", { name: "Remove score" }).click();
  await expect(columns(page)).toHaveCount(7);
  await page.getByRole("textbox", { name: "Rows" }).fill("100001");
  await expect(page.getByText("The number of rows must be from 1 to 100,000.")).toBeVisible();
});

test("makes 100,000 rows without a long pause", async ({ page }) => {
  await page.goto(URL_PATH);
  await page.getByRole("textbox", { name: "Rows" }).fill("100000");
  await page.getByText("CSV", { exact: true }).click();
  await expect(preview(page)).toContainText("id,name,email");
  await page.evaluate(() => {
    const watch = { longest: 0, last: performance.now() };
    (window as unknown as { watch: typeof watch }).watch = watch;
    setInterval(() => {
      const now = performance.now();
      watch.longest = Math.max(watch.longest, now - watch.last);
      watch.last = now;
    }, 5);
  });
  await expect(page.getByRole("button", { name: "Download 100,000 rows", exact: true })).toBeVisible();
  const { text } = await save(page);
  expect(text.trimEnd().split("\r\n")).toHaveLength(100_001);
  expect(text.trimEnd().split("\r\n").at(-1)).toMatch(/^100000,/);
  const longest = await page.evaluate(() => (window as unknown as { watch: { longest: number } }).watch.longest);
  test.info().annotations.push({ type: "longest pause", description: `${Math.round(longest)} ms` });
  // Generous, because the computer that runs the tests may be busy. In one go it takes several times as long.
  expect(longest).toBeLessThan(400);
  await expect(page.getByText("100,000 rows saved as test-data.csv")).toBeVisible();
});

test("a broken link does no harm, and the page has no accessibility problem", async ({ page }) => {
  await page.goto(URL_PATH);
  await page.getByText("SQL", { exact: true }).click();
  await expect(preview(page)).toContainText("INSERT INTO");
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations).toEqual([]);
  await page.goto("about:blank");
  await page.goto(`${URL_PATH}#s=not-a-setting`);
  await expect(columns(page)).toHaveCount(7);
});
