import { expect, test, type Locator, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

// Chunks are blocked below, so the cache of the service worker must not answer for them.
test.use({ serviceWorkers: "block" });

const MARKER = "MARKER-private-input-71c4";

const dialog = (page: Page) => page.getByRole("dialog", { name: "Report a problem" });
const report = (page: Page) => dialog(page).getByLabel("Your report");
const issueUrl = async (page: Page) => new URL((await dialog(page).getByRole("link", { name: "Open a GitHub issue" }).getAttribute("href"))!);

/** Makes every render of a list whose first item has `key` fail, the way a fault in the site would, until it is repaired. */
async function breakList(page: Page, key: string) {
  await page.evaluate((name) => {
    const original = Array.prototype.map;
    Object.assign(window, { repairList: () => void (Array.prototype.map = original) });
    Array.prototype.map = function (this: unknown[], ...args: Parameters<typeof original>) {
      const first = this[0];
      if (first && typeof first === "object" && name in first) throw new Error("made-up-file.pdf broke this page");
      return original.apply(this, args);
    } as typeof original;
  }, key);
}

const repairList = (page: Page) => page.evaluate(() => (window as unknown as { repairList: () => void }).repairList());

/** The error text is not in the report until the box is ticked, and leaves again with the tick. */
async function expectErrorIsOptional(page: Page, text: string) {
  await expect(report(page)).not.toHaveValue(new RegExp(text));
  expect((await issueUrl(page)).href).not.toContain(text);
  expect(await dialog(page).getByRole("link", { name: "Send an email" }).getAttribute("href")).not.toContain(text);
  const box = dialog(page).getByRole("checkbox", { name: /Add the error text/ });
  await box.check();
  await expect(report(page)).toHaveValue(new RegExp(`Error text: .*${text}`));
  expect((await issueUrl(page)).searchParams.get("console")).toContain(text);
  await box.uncheck();
  await expect(report(page)).not.toHaveValue(new RegExp(text));
}

async function openWithKeyboard(page: Page, link: Locator) {
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(report(page)).toBeFocused();
}

test.describe("report a problem", () => {
  test("a report from a tool holds no tool input and no part of the address after #", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto("/tools/json-formatter");
    await page.getByRole("textbox").first().fill(`{"secret":"${MARKER}"}`);
    await expect.poll(() => new URL(page.url()).hash.length).toBeGreaterThan(10);
    const hash = new URL(page.url()).hash.slice(1);

    await page.getByRole("link", { name: "Report it" }).click();
    await expect(report(page)).toHaveValue(/Page: \/tools\/json-formatter\nTool: JSON Formatter & Validator\nBrowser: .+\nWindow: \d+ x \d+/);
    const text = await report(page).inputValue();
    const url = await issueUrl(page);
    for (const secret of [MARKER, hash, hash.replace(/^s=/, "")]) {
      expect(text).not.toContain(secret);
      expect(decodeURIComponent(url.href)).not.toContain(secret);
    }
    expect(url.origin + url.pathname).toBe("https://github.com/RaydanAridiCS/toolwright/issues/new");
    expect(url.searchParams.get("template")).toBe("bug_report.yml");
    expect(url.searchParams.get("tool")).toBe("/tools/json-formatter (JSON Formatter & Validator)");
    const mail = (await dialog(page).getByRole("link", { name: "Send an email" }).getAttribute("href"))!;
    expect(mail).toMatch(/^mailto:support@toolwright\.com\?subject=/);
    expect(decodeURIComponent(mail)).toContain("Page: /tools/json-formatter");
    for (const secret of [MARKER, hash, hash.replace(/^s=/, "")]) expect(decodeURIComponent(mail)).not.toContain(secret);
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET")).toEqual([]);
    // The work is still there.
    await dialog(page).getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("textbox").first()).toHaveValue(new RegExp(MARKER));
  });

  test("works with the keyboard, and what the visitor writes goes into the link", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    const link = page.getByRole("link", { name: "Report it" });
    await openWithKeyboard(page, link);
    await page.keyboard.type("I merged two made-up files.");
    expect((await issueUrl(page)).searchParams.get("steps")).toBe("I merged two made-up files.");
    const mail = dialog(page).getByRole("link", { name: "Send an email" });
    expect(decodeURIComponent((await mail.getAttribute("href"))!)).toContain("I merged two made-up files.");
    await page.keyboard.press("Tab");
    await expect(mail).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog(page).getByRole("link", { name: "Open a GitHub issue" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(link).toBeFocused();
  });

  test("a conversion page names its converter", async ({ page }) => {
    await page.goto("/convert/png-to-jpg");
    await page.getByRole("link", { name: "Report it" }).click();
    await expect(report(page)).toHaveValue(/Page: \/convert\/png-to-jpg\nTool: PNG to JPG/);
  });

  test("the message of a PDF tool leads to a report, without the file name unless it is asked for", async ({ page }) => {
    await page.goto("/tools/compress-pdf");
    await page.locator('input[type="file"]').first().setInputFiles({ name: "made-up-contract.pdf", mimeType: "application/pdf", buffer: Buffer.from("this is not a PDF") });
    await page.getByRole("alert").getByRole("link", { name: "Report this" }).click();
    await expect(report(page)).toHaveValue(/Tool: Compress PDF/);
    await expect(report(page)).not.toHaveValue(/made-up-contract/);
    await dialog(page).getByRole("checkbox", { name: /Add the error text/ }).check();
    await expect(report(page)).toHaveValue(/Error text: \S/);
  });

  test("a page that stops working offers the report next to Try again", async ({ page }) => {
    await page.goto("/tools");
    await breakList(page, "slug");
    await page.getByRole("searchbox").or(page.getByRole("textbox")).first().fill("pdf");
    await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await openWithKeyboard(page, page.getByRole("link", { name: "Report this problem" }));
    await expect(report(page)).toHaveValue(/Page: \/tools\n/);
    await expectErrorIsOptional(page, "made-up-file.pdf");
    await page.keyboard.press("Escape");
    await repairList(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^All \d+ tools$/ })).toBeVisible();
  });

  test("a crash of the whole layout shows our own page, in the visitor's theme, with the report", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript(() => localStorage.setItem("tw-theme", "dark"));
    await page.goto("/about");
    await breakList(page, "href");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    await expect(page.locator("html")).toHaveClass(/dark/);
    await openWithKeyboard(page, page.getByRole("link", { name: "Report this problem" }));
    await expect(report(page)).toHaveValue(/Page: \/about\n/);
    await expectErrorIsOptional(page, "made-up-file.pdf");
    await page.keyboard.press("Escape");
    await repairList(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "About Toolwright" })).toBeVisible();
  });

  test("a tool that does not load offers the report, but not when the visitor is offline", async ({ page, context, request }) => {
    const html = await (await request.get("/tools/case-converter")).text();
    await page.route("**/_next/static/**/*.js", (route) => (html.includes(new URL(route.request().url()).pathname) ? route.continue() : route.abort()));
    await page.goto("/tools/case-converter");
    const failed = page.getByRole("alert").filter({ hasText: "This tool failed to load" });
    await openWithKeyboard(page, failed.getByRole("link", { name: "Report this problem" }));
    await expect(report(page)).toHaveValue(/Tool: Case Converter/);
    await page.keyboard.press("Escape");

    await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
    await page.reload();
    await expect(failed).toContainText("You appear to be offline");
    await expect(failed.getByRole("link")).toHaveCount(0);
    await context.unrouteAll();
  });
});

test.describe("contact page", () => {
  test("has one way in for each reason, and the links reach it", async ({ page }) => {
    await page.goto("/contact");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 2 })).toHaveText(["Something is broken", "A tool is missing", "A security or privacy problem", "Work or anything else"]);
    for (const address of ["support@toolwright.com", "hello@toolwright.com"]) {
      await expect(main.getByRole("link", { name: address })).toHaveAttribute("href", `mailto:${address}`);
      await expect(main.getByRole("button", { name: `Copy ${address}` })).toBeVisible();
    }
    await expect(main.getByRole("link", { name: "Open the request board" })).toHaveAttribute("href", "/requests");
    await expect(main.getByRole("link", { name: "Report it privately on GitHub" })).toHaveAttribute("href", /\/security\/advisories\/new$/);
    await main.getByRole("link", { name: "Report a problem" }).click();
    await expect(report(page)).toHaveValue(/Page: \/contact\n/);
    await expect(report(page)).not.toHaveValue(/Tool:/);
    for (const path of ["/about", "/privacy", "/tools/does-not-exist"]) {
      await page.goto(path);
      await expect(page.getByRole("main").locator('a[href="/contact"]').first(), path).toBeVisible();
      await expect(page.getByRole("contentinfo").locator('a[href="/contact"]'), path).toHaveCount(1);
    }
  });

  test("the report link still works without JavaScript", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto("/tools/json-formatter");
    await page.getByRole("link", { name: "Report it" }).click();
    await expect(page).toHaveURL(/\/contact$/);
    await context.close();
  });
});
