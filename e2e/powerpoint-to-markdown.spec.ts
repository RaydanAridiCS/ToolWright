import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { samplePptx } from "../packages/tools/tests/fixtures/pptx";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

test.describe("PowerPoint to Markdown", () => {
  test("converts a .pptx in the browser under the production CSP, follows the options and sends nothing", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const requests = trackRequests(page), cspErrors: string[] = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) cspErrors.push(message.text()); });
    await page.goto("/tools/powerpoint-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({ name: "launch.pptx", mimeType: PPTX, buffer: Buffer.from(samplePptx()) });
    const output = page.getByRole("textbox", { name: "Markdown", exact: true });
    await expect(output).toHaveValue(/^## Slide 1: Launch plan/);
    const markdown = await output.inputValue();
    expect(markdown).toContain("## Slide 2: Goals & risks\n\n- Grow **signups** by 20%\n   - In every region\n- Read [the brief](https://example.com/brief)\n1. Hire two engineers\n2. Open the Berlin office");
    expect(markdown).toContain("| Market | Target |\n| --- | --- |\n| Germany | 1,200 |");
    expect(markdown).toContain("> **Notes:** Mention the private figure 98765.");
    expect(markdown).not.toContain("Backup numbers");
    await expect(page.getByText("1 hidden slide left out.", { exact: false })).toBeVisible();
    await expect(page.getByTestId("markdown-tokens")).toHaveText(/^\d+$/);

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .md", exact: true }).click()]);
    expect(download.suggestedFilename()).toBe("launch.md");
    expect(await readFile((await download.path())!, "utf8")).toBe(markdown);

    await page.getByRole("switch", { name: /Speaker notes/ }).click();
    await page.getByRole("switch", { name: /Slide numbers in headings/ }).click();
    await page.getByRole("switch", { name: /Hidden slides/ }).click();
    await expect(output).toHaveValue(/^## Launch plan/);
    await expect(output).not.toHaveValue(/98765/);
    await expect(output).toHaveValue(/## Backup numbers\n$/);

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

  test("explains what to do with an old .ppt file", async ({ page }) => {
    await page.goto("/tools/powerpoint-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({ name: "old.ppt", mimeType: "application/vnd.ms-powerpoint", buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) });
    await expect(page.getByRole("alert").filter({ hasText: "old .ppt" })).toContainText("save it as .pptx");
  });
});
