import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test.describe("AI token counting", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("counts o200k tokens in a worker under the production CSP, without sending the text anywhere", async ({ page, baseURL }) => {
    const requests = trackRequests(page);
    const cspErrors: string[] = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) cspErrors.push(message.text()); });
    await page.goto("/tools/ai-token-counter");
    const secret = "hello world PRIVATE-PROMPT-9137";
    await page.getByRole("textbox", { name: "Your text" }).fill("hello world");
    await expect(page.getByTestId("token-count")).toHaveText("2");
    await page.getByRole("textbox", { name: "Your text" }).fill(secret);
    await expect(page.getByTestId("token-count")).not.toHaveText(/^(2|Counting…)$/);
    await expect(page.getByText("200K tokens")).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.all.filter((r) => r.method() !== "GET" || (r.postData() ?? "").includes("PRIVATE-PROMPT"))).toEqual([]);
    expect(cspErrors).toEqual([]);
  });

  test("HTML to Markdown shows the measured token saving", async ({ page }) => {
    await page.goto("/tools/html-to-markdown");
    await page.getByRole("button", { name: /sample/i }).first().click();
    const panel = page.getByRole("region", { name: "AI tokens" });
    await expect(panel.getByText("Saved")).toBeVisible();
    await expect(panel).toContainText(/\d+ \(\d+%\)/);
    await expect(panel).toContainText("o200k");
  });

  test("JSON to Markdown Table writes the table and compares its tokens with the minified JSON", async ({ page }) => {
    await page.goto("/tools/json-to-markdown");
    await page.getByRole("textbox", { name: "JSON", exact: true }).fill('{"data":[{"name":"Ada","team":{"city":"London"},"commits":412},{"name":"Linus","team":{"city":"Portland"},"commits":1290}]}');
    await expect(page.getByRole("textbox", { name: "Markdown table" })).toHaveValue("| name | team.city | commits |\n| --- | --- | ---: |\n| Ada | London | 412 |\n| Linus | Portland | 1290 |");
    await expect(page.getByText('2 rows and 3 columns, read from the "data" list.')).toBeVisible();
    const panel = page.getByRole("region", { name: "AI tokens" });
    await expect(panel).toContainText("JSON (minified)");
    await expect(panel).toContainText(/\d+ \(\d+%\)/);
  });

  test("Clean Text for AI rejoins copied PDF text, lists what it removed and counts the tokens", async ({ page }) => {
    await page.goto("/tools/clean-text-for-ai");
    await page.getByRole("textbox", { name: "Copied text" }).fill(["Report 2025", "The company grew in every region during the year, helped by", "strong demand for its products and a careful approach to costs.", "Page 1 of 3", "Report 2025", "Risks include currency movements and supply chain delays", "in the second half.", "Page 2 of 3", "Report 2025"].join("\n"));
    await expect(page.getByRole("textbox", { name: "Cleaned text" })).toHaveValue("The company grew in every region during the year, helped by strong demand for its products and a careful approach to costs.\nRisks include currency movements and supply chain delays in the second half.");
    await expect(page.getByText("3 repeated lines removed, 2 page numbers removed", { exact: false })).toBeVisible();
    const panel = page.getByRole("region", { name: "AI tokens" });
    await expect(panel.getByText("Saved")).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  });

  test("Markdown Table Generator builds a table from the grid and from pasted spreadsheet cells", async ({ page, browserName }) => {
    await page.goto("/tools/markdown-table-generator");
    await page.getByRole("button", { name: "Start empty" }).click();
    await page.getByRole("textbox", { name: "Header of column 1" }).fill("Name");
    await page.getByLabel("Alignment of column 2").selectOption("right");
    if (browserName === "firefox") {
      // Firefox drops clipboardData on synthetic ClipboardEvent paste events, so test the grid with typed cells.
      await page.getByRole("textbox", { name: "Row 1, column 1" }).fill("Ada");
      await page.getByRole("textbox", { name: "Row 1, column 2" }).fill("36");
      await page.getByRole("switch", { name: /Line up the columns/ }).click();
      await expect(page.getByRole("textbox", { name: "Markdown table" })).toHaveValue("| Name | Column 2 | Column 3 |\n| --- | --: | --- |\n| Ada | 36 |  |\n|  |  |  |\n|  |  |  |");
    } else {
      // Cells copied from a spreadsheet arrive as tab-separated lines.
      await page.getByRole("textbox", { name: "Row 1, column 1" }).evaluate((input) => {
        const data = new DataTransfer();
        data.setData("text/plain", "Ada\t36\nLinus\t54\nGrace\t85\nAlan\t41\n");
        input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      });
      await page.getByRole("switch", { name: /Line up the columns/ }).click();
      await expect(page.getByRole("textbox", { name: "Markdown table" })).toHaveValue("| Name | Column 2 | Column 3 |\n| --- | --: | --- |\n| Ada | 36 |  |\n| Linus | 54 |  |\n| Grace | 85 |  |\n| Alan | 41 |  |");
    }
    await page.getByRole("button", { name: "Edit an existing table" }).click();
    await page.getByRole("textbox", { name: "Markdown table to edit" }).fill("| A | B |\n|:-:|---|\n| x\\|y | 2 |");
    await page.getByRole("button", { name: "Load table" }).click();
    await expect(page.getByRole("textbox", { name: "Row 1, column 1" })).toHaveValue("x|y");
    await expect(page.getByRole("textbox", { name: "Markdown table" })).toHaveValue("| A | B |\n| :-: | --- |\n| x\\|y | 2 |");
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  });

  test("the Markdown section lists its tools", async ({ page }) => {
    await page.goto("/category/markdown");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Free Markdown tools for AI chats and docs");
    for (const name of ["AI Token Counter", "PDF to Markdown", "Word to Markdown", "Markdown to PDF", "Markdown to Word", "JSON to Markdown Table", "Clean Text for AI", "Markdown Table Generator", "Image to Markdown", "PowerPoint to Markdown", "HTML to Markdown Converter", "CSV to Markdown Table", "Markdown Previewer"]) {
      await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
    }
  });
});
