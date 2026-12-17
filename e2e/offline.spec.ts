import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

async function pdfWithText(text: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([300, 200]).drawText(text, { x: 20, y: 100, size: 18 });
  return Buffer.from(await doc.save());
}

/** Playwright Firefox's setOffline(true) still reaches localhost, so nothing there proves that a page was saved. */
const firefoxReachesLocalhost = "Playwright Firefox still reaches localhost when setOffline(true) is active.";

/** The paths the service worker has saved, pages and files together. */
const savedPaths = (page: Page) =>
  page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) if (name.startsWith("toolwright-")) for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname + new URL(request.url).search);
    return paths;
  });

/** Waits until the worker has finished saving a page: the page itself and the list of files it used. */
async function waitUntilSaved(page: Page, path: string) {
  await expect
    .poll(
      () =>
        page.evaluate(async (wanted) => {
          const lists = (await caches.keys()).find((name) => name.startsWith("toolwright-lists-"));
          const list = lists ? await (await caches.open(lists)).match(wanted) : undefined;
          if (!list) return false;
          // Everything the page has loaded so far has to be on the list.
          const files = new Set((await list.json()) as string[]);
          return performance
            .getEntriesByType("resource")
            .map((entry) => new URL(entry.name))
            .filter((url) => url.origin === location.origin && url.pathname.startsWith("/_next/static/") && url.pathname.endsWith(".js"))
            .every((url) => files.has(url.pathname));
        }, path),
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function useBase64Offline(page: Page, context: BrowserContext) {
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Base64 Encode & Decode" })).toBeVisible();
  await page.getByLabel("Input", { exact: true }).fill("offline");
  await expect(page.getByLabel("Output")).toHaveValue("b2ZmbGluZQ==");
  await context.setOffline(false);
}

test.describe("offline support", () => {
  test("a tool you have opened keeps working without a network", async ({ page, context }) => {
    await page.goto("/tools/base64-encoder");
    await page.getByLabel("Input", { exact: true }).fill("online");
    await expect(page.getByLabel("Output")).toHaveValue("b25saW5l");

    // Wait for the service worker to take control and finish caching what the page used.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.waitForLoadState("networkidle");
    await useBase64Offline(page, context);
  });

  test("a tool opened directly on the very first visit is saved, without a second visit", async ({ page, context, browserName }) => {
    test.skip(browserName === "firefox", firefoxReachesLocalhost);
    await page.goto("/tools/base64-encoder");
    await expect(page.getByLabel("Input", { exact: true })).toBeVisible();
    await waitUntilSaved(page, "/tools/base64-encoder");
    await useBase64Offline(page, context);
  });

  test("a tool reached by clicking links inside the site is saved", async ({ page, context, browserName }) => {
    test.skip(browserName === "firefox", firefoxReachesLocalhost);
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.evaluate(() => ((window as { stillHere?: boolean }).stillHere = true));
    await page.getByRole("main").getByRole("link", { name: /tools/i }).first().click();
    await page.waitForURL(/\/tools/);
    await page.goto("/tools");
    await page.getByRole("main").getByRole("link", { name: "Base64 Encode & Decode" }).click();
    await page.waitForURL("**/tools/base64-encoder");
    await expect(page.getByLabel("Input", { exact: true })).toBeVisible();
    await waitUntilSaved(page, "/tools/base64-encoder");
    await useBase64Offline(page, context);
  });

  test("a tool that loads a worker on first use says so, and works offline after that", async ({ page, context, browserName }) => {
    test.skip(browserName === "firefox", firefoxReachesLocalhost);
    await page.goto("/tools/pdf-to-text");
    await expect(page.getByText("Works offline after first use")).toBeVisible();
    await waitUntilSaved(page, "/tools/pdf-to-text");
    const file = { name: "sample.pdf", mimeType: "application/pdf", buffer: await pdfWithText("Saved for later") };
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page.getByText(/Saved for later/).first()).toBeVisible();
    await waitUntilSaved(page, "/tools/pdf-to-text");

    await context.setOffline(true);
    await page.reload();
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page.getByText(/Saved for later/).first()).toBeVisible();
    await context.setOffline(false);
  });

  test("saves no API answers, no addresses with a query and nothing that was typed", async ({ page }) => {
    await page.goto("/tools/base64-encoder");
    await page.getByLabel("Input", { exact: true }).fill("CANARY-offline-3391");
    await waitUntilSaved(page, "/tools/base64-encoder");
    await page.goto("/tools?q=CANARY-offline-3391");
    await page.goto("/requests");
    await page.waitForLoadState("networkidle");
    const saved = await savedPaths(page);
    expect(saved.filter((path) => path.startsWith("/api/") || path.includes("?") || path.includes("CANARY"))).toEqual([]);
    expect(saved).toContain("/tools/base64-encoder");
  });

  test("two tools with a background worker both work, one after the other", async ({ page }) => {
    // Every worker starts from one shared script, with its own name after the "#". The saved copy must not keep that part.
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.goto("/tools/javascript-formatter");
    await page.getByRole("textbox", { name: "JavaScript", exact: true }).fill("let a=1");
    await expect(page.locator("main textarea").nth(1)).toHaveValue("let a = 1;\n");
    await page.goto("/tools/ai-token-counter");
    await page.locator("main textarea").first().fill("Two small words");
    await expect(page.getByText(/^3$/).first()).toBeVisible();
    await page.goto("/tools/svg-optimizer");
    await page.locator('input[type="file"]').first().setInputFiles({ name: "a.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><!-- note --><rect width="10" height="10"/></svg>') });
    await expect(page.getByRole("button", { name: /Download/ }).first()).toBeEnabled();
  });

  test("a page opened from a share link is saved without the input in the link", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.goto("/tools/base64-encoder#s=CANARY-offline-7702");
    await waitUntilSaved(page, "/tools/base64-encoder");
    const addresses = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) urls.push(request.url, (await cache.match(request))!.url);
      }
      return urls;
    });
    expect(addresses.length).toBeGreaterThan(10);
    expect(addresses.filter((url) => url.includes("#") || url.includes("CANARY"))).toEqual([]);
    // "/offline.html" is added by address; every other saved response carries none.
    expect(addresses.filter((_, i) => i % 2 === 1 && addresses[i] !== "").map((url) => new URL(url).pathname)).toEqual(["/offline.html"]);
  });

  test("a new version of the worker removes the caches of older versions and saves the open page again", async ({ page }) => {
    await page.goto("/offline.html");
    await page.evaluate(async () => {
      await (await caches.open("toolwright-pages-v1")).put("/tools/base64-encoder", new Response("<h1>Old page</h1>", { headers: { "content-type": "text/html" } }));
      await (await caches.open("toolwright-static-v1")).put("/_next/static/old.js", new Response("old"));
      await (await caches.open("something-else")).put("/mine", new Response("not ours"));
    });
    await page.goto("/tools/base64-encoder");
    await waitUntilSaved(page, "/tools/base64-encoder");
    const names = await page.evaluate(() => caches.keys());
    expect(names.filter((name) => name.endsWith("-v1"))).toEqual([]);
    expect(names).toContain("something-else");
    expect(await savedPaths(page)).not.toContain("/_next/static/old.js");
  });

  test("pages that were never opened fall back to the offline page, in the visitor's theme", async ({ page, context, browserName }) => {
    test.skip(browserName === "firefox", firefoxReachesLocalhost);
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.evaluate(() => localStorage.setItem("tw-theme", "dark"));
    await context.setOffline(true);
    await page.goto("/tools/hash-generator").catch(() => {});
    await expect(page.getByRole("heading", { name: /offline/i })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(18, 17, 13)"); // --background, dark
    await context.setOffline(false);
    await page.getByRole("link", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Hash/ })).toBeVisible();
  });
});
