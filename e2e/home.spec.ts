import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { encodeWav } from "../packages/core/src/audio-trimmer";
import { samplePptx } from "../packages/tools/tests/fixtures/pptx";
import { trackRequests } from "./helpers";

async function pdfWithPages(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([300, 400]);
  return Buffer.from(await doc.save());
}

test.describe("home page", () => {
  test("shows the headline, the toolbox ledger and the drawers", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Toolwright/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Do the job\.\s*Keep the data\./);
    await expect(page.getByRole("heading", { name: "The toolbox" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Drawers" })).toBeVisible();
    await expect(page.getByRole("link", { name: /JSON Formatter/ }).first()).toBeVisible();
  });

  test("has no eyebrow chip above the headline and no gradient, glow or blur anywhere on the page", async ({ page }) => {
    await page.goto("/");
    // Nothing but layout sits between the header and the headline.
    const above = await page.evaluate(() => {
      const h1 = document.querySelector("h1")!;
      const hero = h1.closest("section")!;
      return Array.from(hero.querySelectorAll("*")).filter((el) => (el.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && !el.contains(h1) && (el.textContent ?? "").trim() !== "").map((el) => el.tagName);
    });
    expect(above).toEqual([]);
    const offenders = await page.evaluate(() =>
      Array.from(document.querySelectorAll("*")).flatMap((el) => {
        const cs = getComputedStyle(el);
        const bad: string[] = [];
        if (cs.backgroundImage.includes("gradient")) bad.push("gradient");
        if (cs.backdropFilter !== "none" && cs.backdropFilter !== "") bad.push("backdrop-filter");
        if (cs.filter.includes("blur")) bad.push("blur");
        return bad.map((b) => `${el.tagName}.${(el as HTMLElement).className}: ${b}`);
      }),
    );
    expect(offenders).toEqual([]);
  });

  test("the universal drop box detects files and text locally, hands off two PDFs straight into Merge PDF, and uploads nothing", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto("/");

    // Pasting JSON detects JSON immediately without writing to the URL.
    const pasteBox = page.getByLabel(/Or paste text, JSON, code or a link/i);
    await pasteBox.fill('{"name":"Toolwright","uploads":0}');
    await expect(page.getByText("Valid JSON detected.")).toBeVisible();
    const suggestions = page.getByRole("list", { name: "Suggested tools" });
    await expect(suggestions.getByRole("link", { name: /JSON Formatter/ })).toHaveAttribute("href", "/tools/json-formatter");
    expect(new URL(page.url()).hash).toBe("");
    await page.getByRole("button", { name: "Clear detected input" }).click();

    // Dropping two PDFs detects a 2-PDF batch, suggests Merge PDF first, and hands both files straight into Merge PDF.
    const intake = page.getByLabel("Drop or choose any file");
    await intake.setInputFiles([
      { name: "first.pdf", mimeType: "application/pdf", buffer: await pdfWithPages(2) },
      { name: "second.pdf", mimeType: "application/pdf", buffer: await pdfWithPages(3) },
    ]);
    await expect(page.getByText("PDF · 2 FILES")).toBeVisible();
    await suggestions.getByRole("button", { name: /Merge PDF/ }).click();

    await expect(page).toHaveURL(/\/tools\/merge-pdf$/);
    await expect(page.getByRole("button", { name: /Merge 2 PDFs \(5 pages\)/ })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /Merge 2 PDFs \(5 pages\)/ }).click();
    await expect(page.getByText("Done! Your file is ready.")).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]);
    expect(download.suggestedFilename()).toBe("merged.pdf");
    expect((await PDFDocument.load(await readFile((await download.path())!))).getPageCount()).toBe(5);

    expect(new URL(page.url()).hash).toBe("");
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET" && !r.url().includes("/_next/"))).toEqual([]);
  });

  test("a recording and a presentation are known by their content, without an ending, and open already loaded", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    const intake = page.getByLabel("Drop or choose any file");
    const first = page.getByRole("list", { name: "Suggested tools" }).getByRole("button").first();

    await page.goto("/");
    const tone = Float32Array.from({ length: 16_000 }, (_, i) => Math.sin(i / 6) * 0.4);
    await intake.setInputFiles({ name: "recording", mimeType: "", buffer: Buffer.from(encodeWav([tone], 16_000, 16)) });
    await expect(page.getByText("WAV AUDIO", { exact: true })).toBeVisible();
    await expect(first).toContainText("Audio Trimmer");
    await first.click();
    await expect(page).toHaveURL(/\/tools\/audio-trimmer$/);
    await expect(page.getByText("0:01.00 · 16,000 Hz · Mono")).toBeVisible({ timeout: 15_000 });

    await page.goto("/");
    await intake.setInputFiles({ name: "talk", mimeType: "", buffer: Buffer.from(samplePptx()) });
    await expect(page.getByText("POWERPOINT PRESENTATION", { exact: true })).toBeVisible();
    await expect(first).toContainText("PowerPoint to Markdown");
    await first.click();
    await expect(page).toHaveURL(/\/tools\/powerpoint-to-markdown$/);
    await expect(page.getByRole("textbox", { name: "Markdown", exact: true })).toHaveValue(/## Slide 1/, { timeout: 15_000 });

    expect(tracker.external(baseURL!)).toEqual([]);
  });

  test("typing into the drop box keeps the text, the focus and the box in place while the suggestions change", async ({ page }) => {
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 780 });
      await page.goto("/");
      const box = page.getByLabel(/Or paste text, JSON, code or a link/i);
      const first = page.getByRole("list", { name: "Suggested tools" }).getByRole("listitem").first();
      const announcement = page.getByTestId("intake-announcement");
      await expect(announcement).toHaveText("");
      await box.click();
      const place = () => box.evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
      const top = await place();
      for (const [text, tool] of [
        ["The quick brown fox jumps over the dog.", "Word Counter"],
        ["#1b1a15", "Color Converter"],
        ["https://example.com/page?utm_source=mail", "URL Parser"],
      ] as const) {
        await box.pressSequentially(text, { delay: 5 });
        await expect(box).toHaveValue(text);
        await expect(box).toBeFocused();
        await expect(first).toContainText(tool);
        await expect(announcement).toContainText(`starting with ${tool}`);
        expect(await place()).toBe(top);
        await page.getByRole("button", { name: "Clear detected input" }).click();
        await expect(box).toHaveValue("");
        await expect(box).toBeFocused();
        await expect(first).toBeHidden();
      }
      expect(new URL(page.url()).hash).toBe("");
    }
  });

  test("the footer credits the maintainer, and the GitHub links point at the public repository", async ({ page }) => {
    await page.goto("/");
    const credit = page.getByRole("contentinfo").getByRole("link", { name: "raydan.dev" });
    await expect(credit).toHaveAttribute("href", "https://raydan.dev");
    await expect(page.getByRole("contentinfo")).toContainText("Developed and maintained by raydan.dev");
    await expect(page.getByRole("contentinfo")).not.toContainText("Bricolage");
    for (const link of await page.getByRole("link", { name: /GitHub/ }).all()) await expect(link).toHaveAttribute("href", "https://github.com/RaydanAridiCS/toolwright");
  });

  test("the network ledger reads 0 outside requests, in the hero bench and the footer", async ({ page }) => {
    await page.goto("/");
    const readouts = page.getByTestId("outside-requests");
    await expect(readouts.first()).toHaveText("0");
    expect(await readouts.count()).toBeGreaterThanOrEqual(2);
    for (const readout of await readouts.all()) await expect(readout).toHaveText("0");
  });

  test("'Try to make it leak' shows the browser refusing, and the counter stays at zero", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Try to make it leak" }).click();
    await expect(page.getByText("Blocked.")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Nothing left your device." })).toContainText("connect-src");
    await expect(page.getByTestId("outside-requests").first()).toHaveText("0");
  });

  test("the request log lists this page's real files", async ({ page }) => {
    await page.goto("/");
    const log = page.getByRole("region", { name: "Requests made by this page" });
    await expect(log.getByText("this site").first()).toBeVisible();
    await expect(log.getByText("outside")).toHaveCount(0);
  });

  test("the ticket really adds your idea to the request board", async ({ page }) => {
    const idea = `Compare two JSON files ${Date.now()}`;
    await page.goto("/");
    await page.getByLabel("What should we build?").fill(idea);
    await page.getByRole("button", { name: "Add to the board" }).click();
    await expect(page.getByText("to the board, with your vote")).toBeVisible();
    await expect(page).toHaveURL(/[/]$/);
    await page.getByRole("link", { name: "See the board" }).click();
    await expect(page).toHaveURL(/[/]requests$/);
    await expect(page.getByRole("listitem").filter({ hasText: idea })).toBeVisible();
  });

  test("an empty ticket just opens the request board", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Add to the board" }).click();
    await expect(page).toHaveURL(/[/]requests$/);
  });

  test("has structured data and a canonical URL", async ({ page }) => {
    await page.goto("/");
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const types = blocks.flatMap((b) => [JSON.parse(b) as { "@type": string } | { "@type": string }[]].flat()).map((x) => x["@type"]);
    expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite", "FAQPage"]));
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /toolwright\.com\/?$/);
  });

  test("keyboard: skip link jumps to main content", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard only");
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  });
});

test.describe("search palette", () => {
  test("opens with Ctrl+K, filters, and opens a tool with Enter", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard shortcut");
    await page.goto("/");
    await page.keyboard.press("Control+k");
    const input = page.getByPlaceholder(/Search \d+ tools/);
    await expect(input).toBeVisible();
    await input.fill("merge pdf");
    await expect(page.getByRole("option", { name: /Merge PDF/ })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/tools\/merge-pdf$/);
    await expect(page.getByRole("heading", { level: 1, name: "Merge PDF" })).toBeVisible();
  });

  test("opens from the hero button and with the / key, and closes with Escape", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /^Search/ }).first().click();
    await expect(page.getByPlaceholder(/Search \d+ tools/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByPlaceholder(/Search \d+ tools/)).toBeHidden();
  });

  test("suggests requesting a tool when nothing matches", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /^Search/ }).first().click();
    await page.getByPlaceholder(/Search \d+ tools/).fill("zzzzqqq");
    await expect(page.getByText(/No tools match/)).toBeVisible();
    await page.getByRole("button", { name: "Request it" }).click();
    await expect(page).toHaveURL(/\/requests$/);
  });
});

test.describe("theme", () => {
  test("cycles light → dark → system and remembers the choice", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    await expect(html).not.toHaveClass(/dark/);
    const toggle = page.getByRole("button", { name: /theme/i });
    await toggle.click(); // → dark
    await expect(html).toHaveClass(/dark/);
    await page.reload();
    await expect(html).toHaveClass(/dark/);
    await toggle.click(); // → system (the OS is light here)
    await expect(toggle).toHaveAccessibleName(/Match system theme/);
    await expect(html).not.toHaveClass(/dark/);
  });

  test("first-time visitors get light paper even when their OS prefers dark", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe("rgb(244, 240, 230)"); // paper #f4f0e6
  });

  test("'match system' follows the OS, with no flash of the wrong theme", async ({ page, browserName }) => {
    // Playwright Firefox resets colour-scheme emulation on navigation, so THEME_INIT_SCRIPT sees light on initial load.
    test.skip(browserName === "firefox", "Playwright Firefox ignores emulated colour-scheme across navigation.");
    await page.addInitScript(() => localStorage.setItem("tw-theme", "system"));
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/dark/);
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe("rgb(18, 17, 13)"); // ink #12110d
  });
});

test.describe("static pages", () => {
  for (const [path, heading] of [
    ["/privacy", "How privacy works"],
    ["/about", "About Toolwright"],
    ["/contribute", "Contribute"],
    ["/contact", "Contact"],
    ["/your-data", "Your data in this browser"],
    ["/tools", /^All \d+ tools$/],
    ["/requests", "Request a tool"],
  ] as const) {
    test(`${path} renders`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    });
  }

  test("unknown pages show the friendly 404", async ({ page }) => {
    const response = await page.goto("/tools/does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: /isn.t in the workshop/ })).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "Search tools" }).click();
    await page.getByPlaceholder(/Search \d+ tools…$/).fill("merge pdf");
    await expect(page.getByRole("option", { name: /Merge PDF/ })).toBeVisible();
  });

  test("sitemap, robots and manifest are served", async ({ request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBe(true);
    const xml = await sitemap.text();
    expect(xml).toContain("/tools/json-formatter");
    expect((xml.match(/<url>/g) ?? []).length).toBeGreaterThan(70);
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Sitemap:");
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({ short_name: "Toolwright", display: "standalone" });
    const icon = await request.get("/icons/512");
    expect(icon.headers()["content-type"]).toContain("image/png");
  });
});
