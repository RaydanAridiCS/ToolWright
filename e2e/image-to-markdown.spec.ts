import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** A document drawn in the browser: a title, a sub-heading, a paragraph, a bulleted list, a numbered list and a table. */
async function documentImage(page: Page): Promise<Buffer> {
  const uri = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1400;
    canvas.height = 820;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "white";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = "black";
    c.font = "bold 52px Arial"; c.fillText("Quarterly Report", 80, 110);
    c.font = "36px Arial"; c.fillText("Sales Overview", 80, 190);
    c.font = "24px Arial";
    c.fillText("Revenue grew in every region, and the private figure is 98765.", 80, 250);
    c.fillText("• Faster delivery times", 100, 316);
    c.fillText("• Lower shipping costs", 100, 350);
    c.fillText("1. Review the budget", 100, 406);
    c.fillText("2. Hire two engineers", 100, 440);
    [["Region", "Sales", "Growth"], ["North", "1,200", "12%"], ["South", "950", "8%"], ["West", "2,310", "15%"]].forEach((row, r) =>
      row.forEach((cell, col) => { c.font = r === 0 ? "bold 24px Arial" : "24px Arial"; c.fillText(cell, 100 + col * 300, 526 + r * 40); }));
    return canvas.toDataURL("image/png");
  });
  return Buffer.from(uri.split(",")[1]!, "base64");
}

test.describe("Image to Markdown", () => {
  test.setTimeout(120_000);

  test("rebuilds headings, lists and a table from an image, under the production CSP, sending nothing", async ({ page, baseURL }) => {
    const requests = trackRequests(page);
    const cspErrors: string[] = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) cspErrors.push(message.text()); });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/tools/image-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({ name: "report.png", mimeType: "image/png", buffer: await documentImage(page) });
    await page.getByRole("button", { name: "Convert to Markdown" }).click();
    const output = page.getByRole("textbox", { name: "Markdown", exact: true });
    await expect(output).toHaveValue(/# Quarterly Report/, { timeout: 90_000 });
    const markdown = await output.inputValue();
    expect(markdown).toContain("## Sales Overview");
    expect(markdown).toMatch(/- Faster delivery times\n- Lower shipping costs/);
    expect(markdown).toMatch(/1\. Review the budget\n2\. Hire two engineers/);
    expect(markdown).toContain("| Region | Sales | Growth |");
    expect(markdown).toContain("| North | 1,200 | 12% |");
    await expect(page.getByTestId("markdown-tokens")).toHaveText(/^\d+$/);

    expect(requests.external(baseURL!)).toEqual([]);
    expect(requests.containing("98765")).toEqual([]);
    expect(requests.all.filter((request) => request.method() !== "GET" && !request.url().includes("/_next/"))).toEqual([]);
    expect(cspErrors).toEqual([]);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("takes a screenshot pasted onto the page", async ({ page, browserName }) => {
    test.skip(browserName === "firefox", "Firefox drops clipboardData on synthetic ClipboardEvent paste events.");
    await page.goto("/tools/image-to-markdown");
    const png = (await documentImage(page)).toString("base64");
    // The listener is attached once the page has hydrated, so paste until it is picked up.
    await expect(async () => {
      await page.evaluate((base64) => {
        const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
        const data = new DataTransfer();
        data.items.add(new File([bytes], "image.png", { type: "image/png" }));
        document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      }, png);
      await expect(page.getByText("pasted-screenshot.png")).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByRole("img", { name: "The image to convert" })).toBeVisible();
  });
});
