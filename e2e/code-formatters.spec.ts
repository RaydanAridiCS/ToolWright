import { expect, test } from "@playwright/test";
import { appAlert, trackRequests } from "./helpers";

test.describe("HTML, CSS and JavaScript formatters and minifiers", () => {
  test("HTML Formatter formats, minifies with byte delta, reports syntax errors with position and keeps code out of URL", async ({
    page,
    baseURL,
    request,
  }) => {
    for (const path of ["/tools/html-formatter", "/tools/css-formatter", "/tools/javascript-formatter"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
    }

    const tracker = trackRequests(page);
    await page.goto("/tools/html-formatter");

    const input = page.getByRole("textbox", { name: "HTML", exact: true });
    const output = page.getByRole("textbox", { name: "Result", exact: true });

    await input.fill("<div><!-- note --><h1>Hi</h1><pre>  keep   space </pre></div>");
    await expect(output).toHaveValue(/<h1>Hi<\/h1>/, { timeout: 20_000 });
    await expect(page.getByTestId("code-size-summary")).toContainText("bytes in");
    expect(page.url()).not.toContain("#");

    await page.getByLabel("Action").selectOption("minify");
    await expect(output).toHaveValue("<div><h1>Hi</h1><pre>  keep   space </pre></div>", { timeout: 20_000 });
    await expect(page.getByTestId("code-size-summary")).toContainText("saved");

    await input.fill("<div>\n  <span>broken</div>");
    await expect(appAlert(page)).toContainText(/HTML syntax error \(Line \d+, column \d+\)/, { timeout: 20_000 });
    expect(tracker.external(baseURL!)).toEqual([]);
  });

  test("CSS Formatter formats, minifies structurally and reports syntax errors with position", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto("/tools/css-formatter");

    const input = page.getByRole("textbox", { name: "CSS", exact: true });
    const output = page.getByRole("textbox", { name: "Result", exact: true });

    await input.fill("/* card */ .card{margin-top:8px;margin-right:8px;margin-bottom:8px;margin-left:8px;color:#ffffff;}");
    await expect(output).toHaveValue(/margin-top: 8px;/, { timeout: 20_000 });
    expect(page.url()).not.toContain("#");

    await page.getByLabel("Action").selectOption("minify");
    await expect(output).toHaveValue(".card{margin:8px;color:#fff}", { timeout: 20_000 });
    await expect(page.getByTestId("code-size-summary")).toContainText("saved");

    await input.fill(".card {\n  color: red;\n");
    await expect(appAlert(page)).toContainText(/CSS syntax error \(Line \d+, column \d+\)/, { timeout: 20_000 });
    expect(tracker.external(baseURL!)).toEqual([]);
  });

  test("JavaScript Formatter formats with quote option, minifies without eval or mangling by default, and reports syntax errors", async ({
    page,
    baseURL,
  }) => {
    const tracker = trackRequests(page);
    const violations: string[] = [];
    page.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && violations.push(m.text()));
    await page.goto("/tools/javascript-formatter");

    const input = page.getByRole("textbox", { name: "JavaScript", exact: true });
    const output = page.getByRole("textbox", { name: "Result", exact: true });

    await input.fill('export function addTax(unitPrice){/* tax */ const label="total"; return unitPrice * 1.1;}');
    await page.getByLabel("Quotes").selectOption("single");
    await expect(output).toHaveValue(/const label = 'total';/, { timeout: 20_000 });
    expect(page.url()).not.toContain("#");

    await page.getByLabel("Action").selectOption("minify");
    await expect(output).toHaveValue(/export function addTax\(unitPrice\)/, { timeout: 20_000 });
    await expect(page.getByTestId("code-size-summary")).toContainText("saved");

    await input.fill("const x = 1;\nfunction broken( {\n  return x;\n}");
    await expect(appAlert(page)).toContainText(/JavaScript syntax error \(Line \d+, column \d+\)/, { timeout: 20_000 });
    expect(violations).toEqual([]);
    expect(tracker.external(baseURL!)).toEqual([]);
  });
});
