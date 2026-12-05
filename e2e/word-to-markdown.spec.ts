import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { sampleDocx } from "../packages/tools/tests/fixtures/docx";
import { trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

test.describe("Word to Markdown", () => {
  test("converts a .docx in the browser under the production CSP, shows the token saving and sends nothing", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const requests = trackRequests(page), cspErrors: string[] = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) cspErrors.push(message.text()); });
    await page.goto("/tools/word-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({ name: "report.docx", mimeType: DOCX, buffer: Buffer.from(sampleDocx()) });
    const output = page.getByRole("textbox", { name: "Markdown", exact: true });
    await expect(output).toHaveValue(/# Quarterly report/);
    const markdown = await output.inputValue();
    expect(markdown).toContain("Revenue grew in **every region** and the private figure is 98765. See [the details](https://example.com/details) and *notes*.");
    expect(markdown).toMatch(/- Faster start-up\n- Smaller downloads/);
    expect(markdown).toMatch(/\| \*\*Item\*\* \| \*\*Amount\*\* \|/);
    const tokens = page.getByRole("region", { name: "AI tokens" });
    await expect(tokens).toContainText(/Saved\s*\d+ \(\d+%\)/);

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .md", exact: true }).click()]);
    expect(download.suggestedFilename()).toBe("report.md");
    expect(await readFile((await download.path())!, "utf8")).toBe(markdown);

    await page.getByRole("switch", { name: /Keep links/ }).click();
    await expect(output).toHaveValue(/See the details and/);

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

  test("explains that an old .doc file must be saved as .docx", async ({ page }) => {
    await page.goto("/tools/word-to-markdown");
    await page.locator('input[type="file"]').setInputFiles({ name: "old.doc", mimeType: "application/msword", buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) });
    await expect(page.getByRole("alert").filter({ hasText: "save it as .docx" })).toBeVisible();
  });
});
