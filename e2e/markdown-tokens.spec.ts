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

  test("the Markdown section lists its tools", async ({ page }) => {
    await page.goto("/category/markdown");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Free Markdown tools for AI chats and docs");
    for (const name of ["AI Token Counter", "PDF to Markdown", "Word to Markdown", "Markdown to PDF", "Markdown to Word", "HTML to Markdown Converter", "CSV to Markdown Table", "Markdown Previewer"]) {
      await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
    }
  });
});
