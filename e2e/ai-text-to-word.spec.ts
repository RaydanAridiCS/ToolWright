import { expect, test, type Page } from "@playwright/test";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/ai-text-to-word";

const ANSWER = `## 🚀 Trip plan

Two days in **Lisbon**, see [the map](https://example.com/map?utm_source=chatgpt.com)【3†source】 and [1].

- Morning
  - Coffee
- Evening

| Item | Price |
|:-----|------:|
| Tram | 3 |

\`\`\`
echo "[1]   “x” 🎉"
\`\`\`
`;

const PLAIN = ["Trip plan", "", "Two days in Lisbon, see the map (https://example.com/map) and.", "", "- Morning", "  - Coffee", "- Evening", "", "Item  Price", "Tram      3", "", 'echo "[1]   “x” 🎉"'].join("\n");

const readClipboard = (page: Page) =>
  page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const read = async (type: string) => (item!.types.includes(type) ? (await item!.getType(type)).text() : "");
    return { html: await read("text/html"), text: (await read("text/plain")).replace(/\r\n/g, "\n") };
  });

test.describe("AI Text to Word and Email", () => {
  test("copies an answer formatted and plain, without citations, emoji and tracking tags", async ({ page, context, browserName, baseURL }) => {
    test.skip(browserName !== "chromium", "clipboard permissions differ");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await page.getByLabel("AI answer", { exact: true }).fill(ANSWER);
    await page.getByRole("switch", { name: "Remove emoji" }).click();

    const preview = page.getByRole("article", { name: "Formatted result" });
    await expect(preview.getByRole("heading", { name: "Trip plan" })).toBeVisible();
    await expect(page.getByTestId("changes").getByRole("listitem")).toHaveText([/2\s*citation marks removed/, /1\s*emoji removed/, /1\s*link without its tracking tags/]);

    await page.getByRole("button", { name: "Copy formatted" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    const rich = await readClipboard(page);
    expect(rich.text).toBe(PLAIN);
    const seen = await page.evaluate((html) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const text = (selector: string) => Array.from(doc.querySelectorAll(selector), (e) => e.textContent);
      return {
        heading: text("h2"),
        bold: text("strong"),
        link: doc.querySelector("a")?.getAttribute("href"),
        nested: text("ul ul > li"),
        cells: text("table tr > *"),
        border: doc.querySelector("table")?.getAttribute("border"),
        code: text("pre code"),
        scripts: doc.querySelectorAll("script").length,
      };
    }, rich.html);
    expect(seen).toEqual({
      heading: ["Trip plan"],
      bold: ["Lisbon"],
      link: "https://example.com/map",
      nested: ["Coffee"],
      cells: ["Item", "Price", "Tram", "3"],
      border: "1",
      code: ['echo "[1]   “x” 🎉"'],
      scripts: 0,
    });

    await expect(page.getByRole("button", { name: "Copy formatted" })).toBeVisible(); // "Copied" is gone again
    await page.getByRole("button", { name: "Copy plain" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    const plain = await readClipboard(page);
    expect(plain).toEqual({ html: "", text: PLAIN });

    await expectKeptPrivate(page, ["Lisbon", "Trip plan"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
  });

  test("reads text that was copied with its formatting", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions differ");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(PATH);
    await page.evaluate(async () => {
      const blob = (type: string, data: string) => new Blob([data], { type });
      const html = "<h2>Plan</h2><p>Some <b>bold</b> words</p><ul><li>One</li><li>Two</li></ul>";
      await navigator.clipboard.write([new ClipboardItem({ "text/html": blob("text/html", html), "text/plain": blob("text/plain", "Plan\nSome bold words\nOne\nTwo") })]);
    });
    const box = page.getByLabel("AI answer", { exact: true });
    await box.click();
    await page.keyboard.press("ControlOrMeta+V");
    await expect(box).toHaveValue("## Plan\n\nSome **bold** words\n\n- One\n- Two");
    await box.fill("");
    await page.getByRole("button", { name: "Paste" }).click();
    await expect(box).toHaveValue("## Plan\n\nSome **bold** words\n\n- One\n- Two");
  });

  test("says so when the browser refuses formatted text, and the plain text still works", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Clipboard.prototype, "write", { value: () => Promise.reject(new DOMException("no", "NotAllowedError")) });
      document.execCommand = () => false;
    });
    await page.goto(PATH);
    await page.getByLabel("AI answer", { exact: true }).fill("**Hello**");
    await page.getByRole("button", { name: "Copy formatted" }).click();
    await expect(page.getByText("Your browser does not allow formatted text on the clipboard here.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy plain" })).toBeEnabled();
  });

  test("shows hostile text as text", async ({ page }) => {
    await page.goto(PATH);
    const dialogs: string[] = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await page.getByLabel("AI answer", { exact: true }).fill('<img src=x onerror=alert(1)> [click](javascript:alert(2)) <form action="https://example.com"><input name="p"></form> `<script>alert(3)</script>`');
    const preview = page.getByRole("article", { name: "Formatted result" });
    await expect(preview.locator("code")).toHaveText("<script>alert(3)</script>");
    await expect(preview.locator("img, form, input, script, a")).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });
});
