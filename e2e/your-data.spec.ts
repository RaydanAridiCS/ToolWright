import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { sampleCv, serializeCv } from "../packages/core/src/cv";
import { createDefaultInvoice, serializeInvoiceJson } from "../packages/core/src/invoice-generator";
import { trackRequests } from "./helpers";

const CODE = "made-up-board-code-0123456789";
const MARKER = "Invented Customer 5b2e";
const DRAFT = serializeInvoiceJson({ ...createDefaultInvoice("2026-01-31"), notes: MARKER });
const VALUES: Record<string, string> = {
  "tw-theme": "dark",
  "tw-favorites": '["merge-pdf","json-formatter"]',
  "tw-recents": '["word-counter"]',
  "tw-currency": "EUR",
  "tw-token": CODE,
  "tw-invoice-draft": DRAFT,
  "tw-cv-draft": serializeCv(sampleCv("english")),
};

const row = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });
const localValues = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));

/** Everything the site can store: the seven values, and a language file the way the text recognition engine keeps it. */
async function fill(page: Page) {
  await page.evaluate(async (values) => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("keyval-store");
      request.onupgradeneeded = () => request.result.createObjectStore("keyval");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const write = request.result.transaction("keyval", "readwrite");
        write.objectStore("keyval").put(new Uint8Array(2_000_000).fill(7), "./eng.traineddata");
        write.oncomplete = () => {
          request.result.close();
          resolve();
        };
      };
    });
  }, VALUES);
}

const everythingStored = (page: Page) =>
  page.evaluate(async () => {
    const names = (await caches.keys()).sort();
    const languages = await new Promise<number[]>((resolve) => {
      const request = indexedDB.open("keyval-store");
      let missing = false;
      request.onupgradeneeded = () => {
        missing = true;
        request.transaction!.abort();
      };
      request.onerror = () => resolve([]);
      request.onsuccess = () => {
        const all = request.result.transaction("keyval").objectStore("keyval").getAll();
        all.onsuccess = () => {
          request.result.close();
          resolve(missing ? [] : all.result.map((v: Uint8Array) => v.length * 1000 + (v[5] ?? 0)));
        };
      };
    });
    const files: string[] = [];
    for (const name of names) for (const request of await (await caches.open(name)).keys()) files.push(`${name} ${new URL(request.url).pathname}`);
    return { local: localStorage.length, session: sessionStorage.length, databases: (await indexedDB.databases()).map((d) => d.name), languages, caches: names, files: files.sort() };
  });

const saved = (page: Page, path: string) => expect.poll(() => page.evaluate(async (p) => Boolean(await caches.match(p)), path), { timeout: 20_000 }).toBe(true);

async function openFile(page: Page, content: string | Buffer, name = "toolwright-data.json") {
  await page.getByLabel("Open a file saved on this page").setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(content) });
}

test.describe("your data in this browser", () => {
  test("moves everything to another browser with a file, and sends nothing", async ({ page, browser, baseURL }) => {
    await page.goto("/about");
    await fill(page);
    const tracker = trackRequests(page);
    await page.goto("/your-data");
    await expect(row(page, "Favorite tools")).toContainText("2 tools");
    await row(page, "Favorite tools").getByRole("button", { name: "View Favorite tools" }).click();
    await expect(row(page, "Favorite tools")).toContainText("Merge PDF");
    await row(page, "Invoice draft").getByRole("button", { name: "View Invoice draft" }).click();
    await expect(row(page, "Invoice draft")).toContainText(MARKER);

    // The three private items are not ticked to begin with, and say why.
    const code = page.getByRole("switch", { name: /Request board code/ });
    const draft = page.getByRole("switch", { name: /Invoice draft/ });
    await expect(code).not.toBeChecked();
    await expect(draft).not.toBeChecked();
    const cv = page.getByRole("switch", { name: /CV draft/ });
    await expect(cv).not.toBeChecked();
    await expect(page.getByText("The file is not encrypted")).toBeVisible();
    await code.check();
    await draft.check();
    await cv.check();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save to a file" }).click()]);
    expect(download.suggestedFilename()).toBe("toolwright-data.json");
    const content = readFileSync(await download.path(), "utf8");
    expect(content).toContain(MARKER);

    const other = await (await browser.newContext({ baseURL })).newPage();
    const otherTracker = trackRequests(other);
    await other.goto("/your-data");
    await expect(row(other, "Theme")).toContainText("Nothing stored");
    await openFile(other, content);
    await expect(other.getByText("In this file")).toBeFocused();
    expect(await localValues(other)).toEqual({});
    await other.getByRole("button", { name: "Add", exact: true }).click();
    await expect(other.getByText(/^Added from the file:/)).toBeVisible();
    expect(await localValues(other)).toEqual(VALUES);
    await expect(other.locator("html")).toHaveClass(/dark/);
    await other.goto("/");
    await expect(other.getByRole("heading", { name: "Favorites" })).toBeVisible();

    for (const t of [tracker, otherTracker]) {
      expect(t.external(baseURL!)).toEqual([]);
      expect(t.containing(MARKER)).toEqual([]);
      expect(t.containing(CODE)).toEqual([]);
      expect(t.all.filter((r) => r.method() !== "GET")).toEqual([]);
    }
    expect(page.url()).not.toContain("#");
    await other.context().close();
  });

  test("each item can be deleted, and Undo puts exactly the same back", async ({ page }) => {
    await page.goto("/tools/word-counter");
    await saved(page, "/tools/word-counter");
    await fill(page);
    await page.goto("/your-data");
    await page.waitForLoadState("networkidle");
    const before = await everythingStored(page);
    expect(before.files.some((file) => file.endsWith(" /tools/word-counter"))).toBe(true);

    await expect(row(page, "Pages saved for offline use")).toContainText(/\d+ pages?, \d+ files/);
    await expect(row(page, "Text recognition languages")).toContainText("1 file, 1.9 MB");
    for (const name of ["Theme", "Favorite tools", "Recently used tools", "Currency", "Request board code", "Invoice draft", "CV draft", "Pages saved for offline use", "Text recognition languages"]) {
      await row(page, name).getByRole("button", { name: `Delete ${name}` }).click();
      await expect(row(page, name), name).toContainText("Deleted");
      await expect(row(page, name).getByRole("button", { name: /^Undo/ }), name).toBeFocused();
    }
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    expect(await everythingStored(page)).toEqual({ local: 0, session: 0, databases: [], languages: [], caches: [], files: [] });
    for (const name of ["Text recognition languages", "Pages saved for offline use", "CV draft", "Invoice draft", "Request board code", "Currency", "Recently used tools", "Favorite tools", "Theme"]) {
      await row(page, name).getByRole("button", { name: /^Undo/ }).press("Enter");
      await expect(row(page, name).getByRole("button", { name: `Delete ${name}` }), name).toBeFocused();
    }
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(await localValues(page)).toEqual(VALUES);
    const after = await everythingStored(page);
    expect(after.files).toEqual(expect.arrayContaining(before.files));
    expect(after.languages).toEqual(before.languages);
  });

  test("Delete everything asks once, then leaves nothing behind", async ({ page }) => {
    await page.goto("/tools/word-counter");
    await saved(page, "/tools/word-counter");
    await fill(page);
    await page.goto("/tools/json-formatter"); // still being saved when the visitor leaves it
    await page.waitForTimeout(700);
    await page.goto("/your-data");
    const start = page.getByRole("button", { name: "Delete everything" });
    await start.click();
    const keep = page.getByRole("button", { name: "Keep it" });
    await expect(keep).toBeFocused();
    await keep.click();
    await expect(start).toBeFocused();
    expect((await everythingStored(page)).local).toBe(Object.keys(VALUES).length);
    await start.click();
    await page.getByRole("button", { name: "Yes, delete it all" }).click();
    await expect(page.getByText(/^Everything on the list was deleted/)).toBeFocused();
    await expect(page.getByText("Nothing is stored in this browser.")).toBeVisible();
    expect(await everythingStored(page)).toEqual({ local: 0, session: 0, databases: [], languages: [], caches: [], files: [] });
    await expect(start).toBeDisabled();
  });

  test("other open tabs follow a delete", async ({ page, context }) => {
    await page.goto("/about");
    await fill(page);
    const home = await context.newPage();
    await home.goto("/");
    await expect(home.getByRole("heading", { name: "Favorites" })).toBeVisible();
    await expect(home.locator("html")).toHaveClass(/dark/);
    const invoice = await context.newPage();
    await invoice.goto("/tools/invoice-generator");
    const remember = invoice.getByRole("switch", { name: /Remember draft/ });
    await expect(remember).toBeChecked();

    await page.goto("/your-data");
    for (const name of ["Theme", "Favorite tools", "Recently used tools", "Invoice draft"]) await row(page, name).getByRole("button", { name: `Delete ${name}` }).click();
    await expect(home.getByRole("heading", { name: "Favorites" })).toHaveCount(0);
    await expect(home.locator("html")).not.toHaveClass(/dark/);
    await expect(home.getByRole("button", { name: /^Light theme/ })).toBeVisible();
    await expect(remember).not.toBeChecked();
    // The invoice stays on that screen, but a change there does not bring the saved copy back.
    await invoice.getByRole("textbox", { name: /notes/i }).first().fill("Another made-up note");
    await invoice.waitForTimeout(300);
    expect(await page.evaluate(() => localStorage.getItem("tw-invoice-draft"))).toBeNull();
  });

  test("a broken, huge or hostile file changes nothing", async ({ page }) => {
    await page.goto("/your-data");
    await page.evaluate(() => localStorage.setItem("tw-favorites", '["merge-pdf"]'));
    const make = (items: unknown, extra: object = {}) => JSON.stringify({ app: "toolwright", version: 1, items, ...extra });
    const cases: [string | Buffer, RegExp][] = [
      ["", /not made by/],
      ["{", /not made by/],
      [Buffer.from([0, 255, 254, 1, 2, 3]), /not made by/],
      [make({ theme: "dark" }, { version: 99 }), /newer version/],
      [make({ theme: "dark", favorites: "x" }), /“Favorite tools” in this file is damaged/],
      [make({ favorites: ["not-a-tool"] }), /nothing in this file/],
      [`{"app":"toolwright","version":1,"items":{"__proto__":{"theme":"dark"}}}`, /nothing in this file/],
      ["[".repeat(300_000), /not made by/],
      [Buffer.alloc(5 * 1024 * 1024, 32), /is larger than 4 MB/],
    ];
    for (const [content, message] of cases) {
      await openFile(page, content);
      const alert = page.getByRole("alert").filter({ hasText: message });
      await expect(alert).toContainText("Nothing was changed.");
      await expect(page.getByText("In this file", { exact: true })).toHaveCount(0);
      expect(await localValues(page)).toEqual({ "tw-favorites": '["merge-pdf"]' });
    }
    // Text in a file stays text.
    let ran = false;
    page.on("dialog", (dialog) => {
      ran = true;
      void dialog.dismiss();
    });
    const draft = JSON.parse(DRAFT) as { data: { notes: string } };
    draft.data.notes = "<img src=x onerror=alert(1)>";
    await openFile(page, make({ invoiceDraft: draft }));
    await page.getByText("Invoice draft: 1 draft").click();
    await expect(page.getByText("<img src=x onerror=alert(1)>")).toBeVisible();
    expect(ran).toBe(false);
  });

  test("Replace says what it overwrites, and leaves the rest alone", async ({ page }) => {
    await page.goto("/your-data");
    await page.evaluate((values) => Object.entries(values).forEach(([key, value]) => localStorage.setItem(key, value)), VALUES);
    await page.reload();
    await openFile(page, JSON.stringify({ app: "toolwright", version: 1, items: { favorites: ["word-counter", "gone-tool"], boardCode: "another-made-up-code" } }));
    await expect(page.getByText("1 entry in the lists of tools did not match")).toBeVisible();
    await expect(page.getByText(/overwrites what is here: Favorite tools, Request board code\. Votes given with the code/)).toBeVisible();
    await page.getByRole("button", { name: "Replace", exact: true }).click();
    await expect(page.getByText("Replaced with the file: Favorite tools, Request board code.")).toBeVisible();
    expect(await localValues(page)).toEqual({ ...VALUES, "tw-favorites": '["word-counter"]', "tw-token": "another-made-up-code" });
  });

  test("works when storage is blocked or full", async ({ page }) => {
    await page.addInitScript(() => {
      const limit = (window as unknown as { full?: boolean }) ?? {};
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (limit.full && key === "tw-token") throw new DOMException("full", "QuotaExceededError");
        write.call(this, key, value);
      };
    });
    await page.goto("/your-data");
    await page.evaluate(() => {
      localStorage.setItem("tw-theme", "light");
      (window as unknown as { full?: boolean }).full = true;
    });
    await openFile(page, JSON.stringify({ app: "toolwright", version: 1, items: { theme: "dark", boardCode: CODE } }));
    await page.getByRole("button", { name: "Replace", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "storage is full or blocked. Nothing was changed." })).toBeVisible();
    expect(await localValues(page)).toEqual({ "tw-theme": "light" });

    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });
    await page.goto("/your-data");
    await expect(page.getByText("This browser blocks storage for this site")).toBeVisible();
  });

  test("the page lists exactly what the privacy page lists", async ({ page }) => {
    await page.goto("/your-data");
    const names = page.getByRole("main").getByRole("list").first().getByRole("heading", { level: 3 });
    await expect(names).toHaveCount(9);
    const here = await names.allTextContents();
    await page.goto("/privacy");
    expect(await page.getByTestId("stored-items").locator("strong").allTextContents()).toEqual(here.map((name) => `${name}.`));
  });
});
