import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const URL_PATH = "/tools/har-viewer";
// Invented values, put together at run time, so no scanner takes this file for a leak.
const mixed = (n: number, from = 0) => "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0u1V2w3X4y5Z6".repeat(3).slice(from, from + n);
const SESSION = `s%3A${mixed(32)}`;
const BEARER = `eyJ${mixed(20)}.eyJ${mixed(30)}.${mixed(43)}`;
const LINK_TOKEN = `tok-${mixed(24, 7)}`;

const list = (pairs: Record<string, string>) => Object.entries(pairs).map(([name, value]) => ({ name, value }));
const entry = (url: string, { ask = {}, status = 200, type = "application/json", text = "", size = 10, time = 20 } = {}) => ({
  startedDateTime: "2026-12-22T08:00:00.000Z",
  time,
  request: { method: "GET", url, httpVersion: "HTTP/2", cookies: [], headers: list(ask), queryString: [...new URL(url).searchParams].map(([name, value]) => ({ name, value })), headersSize: -1, bodySize: 0 },
  response: { status, statusText: "", httpVersion: "HTTP/2", cookies: [], headers: list({ "content-type": type }), content: { size, mimeType: type, text }, redirectURL: "", headersSize: -1, bodySize: -1 },
  cache: {},
  timings: { send: 1, wait: 18, receive: 1 },
});
const HAR = {
  log: {
    version: "1.2",
    creator: { name: "Test", version: "1" },
    entries: [
      entry("https://shop.example.com/", { ask: { cookie: `sid=${SESSION}` }, type: "text/html", size: 5000, text: `<img src="https://outside.example/x.png" onerror="document.title='run'"><script>var s="${SESSION}"</script>` }),
      entry("https://api.example.com/me", { ask: { authorization: `Bearer ${BEARER}` }, text: `{"access_token":"${BEARER}","name":"Ann"}`, time: 900 }),
      entry(`https://files.example.com/a.pdf?token=${LINK_TOKEN}&page=2`, { ask: { referer: `https://shop.example.com/?token=${LINK_TOKEN}` }, type: "application/pdf", status: 404 }),
      entry("https://stats.example.org/collect"),
    ],
  },
};
const open = async (page: Page, content: string, name = "support.har") => {
  await page.goto(URL_PATH);
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(content) });
};
const count = (page: Page) => page.getByTestId("request-count");
const cleaned = async (page: Page) => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download cleaned file" }).click()]);
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), "utf8") };
};

test.describe("HAR Viewer and Cleaner", () => {
  test("saves a file without the cookie, the bearer token and the token in the address", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await open(page, JSON.stringify(HAR));
    await expect(count(page)).toHaveText("4 requests");
    await expect(page.getByText("Found: 1 cookie, 1 header, 1 part of an address and 1 value in a body.")).toBeVisible();
    await page.getByRole("button", { name: "Clean the file" }).click();
    const result = page.getByTestId("clean-result");
    await expect(result).toContainText("The new file was read again and is a valid HAR file.");
    await expect(result).toContainText("The new file was searched for all 3 hidden values, and none is left.");
    const file = await cleaned(page);
    expect(file.name).toBe("support-clean.har");
    for (const value of [SESSION, decodeURIComponent(SESSION), BEARER, LINK_TOKEN]) expect(file.text).not.toContain(value);
    const { log } = JSON.parse(file.text) as typeof HAR;
    expect(log.entries).toHaveLength(4);
    expect(log.entries[0]!.request.headers[0]!.value).toMatch(/^sid=HIDDEN_\d+$/);
    expect(log.entries[2]!.request.url).toMatch(/^https:\/\/files\.example\.com\/a\.pdf\?token=HIDDEN_\d+&page=2$/);
    expect(JSON.parse(log.entries[1]!.response.content.text)).toMatchObject({ name: "Ann" });

    // The page neither ran nor loaded anything of the recording, and nothing of it went out or into the address.
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(await page.title()).not.toBe("run");
    expect(page.url()).toMatch(/\/tools\/har-viewer$/);
  });

  test("removes with the name, keeps what has to stay, leaves out a host, and opens the result", async ({ page }) => {
    await open(page, JSON.stringify(HAR));
    await page.getByRole("radiogroup", { name: "What was found" }).locator("label", { hasText: "Remove" }).click();
    await page.getByRole("switch", { name: "Hide address token" }).uncheck();
    await page.getByRole("switch", { name: "stats.example.org" }).check();
    await page.getByRole("button", { name: "Clean the file" }).click();
    await expect(page.getByTestId("clean-result")).toContainText("3 requests, 1 left out");
    const { text } = await cleaned(page);
    expect(text).toContain(LINK_TOKEN);
    expect(text).not.toContain("stats.example.org");
    expect(text).not.toContain("authorization");
    expect(text).not.toContain(SESSION);

    // Another choice takes the old result away.
    await page.getByRole("switch", { name: "Leave out the text of all bodies" }).check();
    await expect(page.getByRole("button", { name: "Download cleaned file" })).toHaveCount(0);
    await page.getByRole("button", { name: "Clean the file" }).click();
    await page.getByRole("button", { name: "Open it here" }).click();
    await expect(page.getByText("support-clean.har")).toBeVisible();
    await expect(count(page)).toHaveText("3 requests");
    await expect(page.getByText("Found: 1 part of an address.")).toBeVisible();
  });

  test("filters, sorts and shows one request as text, with its cURL command", async ({ page, context, browserName }) => {
    if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, JSON.stringify(HAR));
    const table = page.getByRole("table", { name: "Requests" });
    await page.getByRole("searchbox", { name: "Search" }).fill("example.com");
    await expect(count(page)).toHaveText("3 of 4 requests");
    await page.getByRole("combobox", { name: "Status" }).selectOption("failed");
    await expect(count(page)).toHaveText("1 of 4 requests");
    await expect(table).toContainText("404");
    await page.getByRole("combobox", { name: "Status" }).selectOption("all");
    await page.getByRole("searchbox", { name: "Search" }).fill("");
    await expect(count(page)).toHaveText("4 requests");
    await page.getByRole("button", { name: "Time" }).click();
    await expect(table.getByRole("row").nth(1)).toContainText("api.example.com/me");

    await page.getByRole("button", { name: "Request 1, show it" }).click();
    const details = page.getByTestId("request-details");
    await expect(details).toContainText(`<img src="https://outside.example/x.png"`);
    await expect(details.locator("img, iframe")).toHaveCount(0);
    await page.getByRole("button", { name: "Request 2, show it" }).click();
    await expect(details).toContainText('"name":"Ann"');
    if (browserName === "chromium") {
      await page.getByRole("button", { name: "Copy as cURL" }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText().then((text) => text.replaceAll("\r\n", "\n")))).toBe(`curl 'https://api.example.com/me' \\\n  -H 'authorization: Bearer ${BEARER}'`);
    }
  });

  test("says why a file cannot be opened, and when nothing was found", async ({ page }) => {
    await open(page, '{"a":1}', "other.json");
    await expect(page.getByText("This is not a HAR file: it has no list of requests.")).toBeVisible();
    await open(page, JSON.stringify(HAR).slice(0, -30));
    await expect(page.getByText("This file stops or breaks in the middle. Export the HAR file again.")).toBeVisible();
    await open(page, JSON.stringify({ log: { entries: [entry("https://example.com/")] } }));
    await expect(page.getByText("No cookie, authorization header or known kind of token was found.")).toBeVisible();
    await expect(page.getByText("such as log.version, log.creator")).toBeVisible();
  });

  for (const theme of ["light", "dark"]) {
    test(`has no accessibility problems and fits a phone (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("tw-theme", t), theme);
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(URL_PATH);
      await page.getByRole("button", { name: "Try a sample file" }).click();
      await expect(count(page)).toHaveText("8 requests");
      await page.getByRole("button", { name: "Request 4, show it" }).click();
      await expect(page.getByTestId("request-details")).toBeVisible();
      await page.getByRole("button", { name: "Clean the file" }).click();
      await expect(page.getByTestId("clean-result")).toContainText("none is left");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    });
  }
});
