import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const CANARY = "CANARY-do-not-leak-7781";

/** The text must not be in the address, the title or anything the browser stores. */
async function expectNoTrace(page: Page, path: string) {
  await page.waitForTimeout(700); // shareable tools write to the address 400 ms after a change
  expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe(path);
  const kept = await page.evaluate(() => [document.title, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), JSON.stringify(history.state)].join("\n"));
  expect(kept).not.toContain(CANARY);
}

const box = (page: Page) => page.getByLabel(/Or paste text, JSON, code or a link/i);
const suggestion = (page: Page, name: RegExp) => page.getByRole("list", { name: "Suggested tools" }).getByRole("link", { name });

test("text pasted on the home page is in the tool after one click, then goes on to the next tool, and leaves no trace", async ({ page, baseURL }) => {
  const tracker = trackRequests(page);
  await page.goto("/");
  await box(page).fill(`{"id":1,"note":"${CANARY}"}`);
  await suggestion(page, /JSON Formatter/).click();
  await expect(page).toHaveURL(/\/tools\/json-formatter$/);
  await expect(page.getByRole("textbox", { name: "JSON", exact: true })).toHaveValue(`{"id":1,"note":"${CANARY}"}`);
  const result = page.getByRole("textbox", { name: "Result", exact: true });
  await expect(result).toHaveValue(`{\n  "id": 1,\n  "note": "${CANARY}"\n}`);
  await expectNoTrace(page, "/tools/json-formatter");

  await page.getByRole("button", { name: "Convert to CSV" }).click();
  await expect(page).toHaveURL(/\/tools\/json-csv-converter$/);
  await expect(page.getByRole("textbox", { name: "Input", exact: true })).toHaveValue(`{\n  "id": 1,\n  "note": "${CANARY}"\n}`);
  await expect(page.getByRole("textbox", { name: "Output", exact: true })).toHaveValue(new RegExp(`1,${CANARY}`));
  await expectNoTrace(page, "/tools/json-csv-converter");

  expect(tracker.containing(CANARY)).toEqual([]);
  expect(tracker.external(baseURL!)).toEqual([]);
});

test("a JWT from the home page reaches the decoder only, and the text is handed over once", async ({ page }) => {
  await page.goto("/");
  await box(page).fill("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature");
  await suggestion(page, /JWT Decoder/).click();
  await expect(page).toHaveURL(/\/tools\/jwt-decoder$/);
  await expect(page.getByText('"sub": "1234567890"')).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await page.goBack();
  await page.goForward();
  await expect(page).toHaveURL(/\/tools\/jwt-decoder$/);
  await expect(page.getByRole("textbox", { name: "Encoded token", exact: true })).toHaveValue("");
});

test("a timestamp, a checksum and email headers open in their own tools, and a UUID is named without a wrong tool", async ({ page }) => {
  await page.goto("/");
  await box(page).fill("1760875200");
  await suggestion(page, /Unix Timestamp Converter/).click();
  await expect(page).toHaveURL(/\/tools\/timestamp-converter$/);
  await expect(page.getByText("2025-10-19T12:00:00.000Z").first()).toBeVisible();
  await expectNoTrace(page, "/tools/timestamp-converter");

  await page.goto("/");
  await box(page).fill("9e107d9d372bb6826bd81d3542a419d6  fox.txt");
  await suggestion(page, /Hash Generator/).click();
  await expect(page.getByLabel("Compare with a known hash")).toHaveValue("9e107d9d372bb6826bd81d3542a419d6");
  await page.locator('input[type="file"]').setInputFiles({ name: "fox.txt", mimeType: "text/plain", buffer: Buffer.from("The quick brown fox jumps over the lazy dog") });
  await expect(page.getByText("Match: MD5")).toBeVisible();

  await page.goto("/");
  await box(page).fill(`From: Ann <ann@example.com>\nTo: bob@example.com\nSubject: ${CANARY}\nDate: Tue, 1 Dec 2026 10:00:07 +0000`);
  await suggestion(page, /Email Header Analyzer/).click();
  await expect(page.getByRole("textbox", { name: "Email headers" })).toHaveValue(new RegExp(CANARY));
  await expectNoTrace(page, "/tools/email-header-analyzer");

  await page.goto("/");
  await box(page).fill("3f2504e0-4f89-41d3-9a0c-0305e82c3301");
  await expect(page.getByText(/Looks like a UUID, version 4\. No tool here/).first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Suggested tools" })).toBeHidden();
});

test("CSV opens in the CSV direction, and SVG markup opens in the SVG tools", async ({ page }) => {
  await page.goto("/");
  await box(page).fill("name,age\nAda,36");
  await suggestion(page, /JSON ↔ CSV/).click();
  await expect(page.getByRole("textbox", { name: "Output", exact: true })).toHaveValue(/"name": "Ada"/);

  await page.goto("/");
  await box(page).fill('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
  await suggestion(page, /SVG Optimizer/).click();
  await expect(page).toHaveURL(/\/tools\/svg-optimizer$/);
  await expect(page.getByText("pasted.svg").first()).toBeVisible();
});

test("HTML to Markdown passes its result to the preview, and URL Parser passes the address to URL Cleaner", async ({ page }) => {
  await page.goto("/tools/html-to-markdown");
  await page.getByRole("textbox", { name: "HTML", exact: true }).fill("<h1>Carried title</h1><p>Body</p>");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page).toHaveURL(/\/tools\/markdown-preview$/);
  await expect(page.getByRole("heading", { name: "Carried title" })).toBeVisible();

  await page.goto("/tools/url-parser");
  await page.getByRole("textbox", { name: "URL", exact: true }).fill("https://example.com/a?id=7&utm_source=mail");
  await page.getByRole("button", { name: "Remove tracking" }).click();
  await expect(page.getByRole("textbox", { name: "Clean URLs", exact: true })).toHaveValue("https://example.com/a?id=7");
});

test("a suggestion opened in a new tab starts empty", async ({ page, context }) => {
  await page.goto("/");
  await box(page).fill("Just some plain words");
  const [tab] = await Promise.all([context.waitForEvent("page"), suggestion(page, /Word Counter/).click({ modifiers: ["ControlOrMeta"] })]);
  await expect(tab.getByRole("textbox", { name: "Your text" })).toHaveValue("");
  await suggestion(page, /Word Counter/).click();
  await expect(page.getByRole("textbox", { name: "Your text" })).toHaveValue("Just some plain words");
});
