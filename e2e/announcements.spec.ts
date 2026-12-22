import { expect, test, type Page } from "@playwright/test";

/** Records what each live region gives a screen reader, from the moment the region is on the page. */
async function listen(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const log: string[] = [];
    const seen = new WeakMap<Element, string>();
    const spoken = (el: Element) => {
      const copy = el.cloneNode(true) as Element;
      for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
      return (copy.textContent ?? "").trim();
    };
    const read = (first: boolean) => {
      for (const el of document.querySelectorAll('main [aria-live="polite"], main [role="status"]:not([aria-live="off"])')) {
        const text = spoken(el);
        const before = seen.get(el);
        seen.set(el, text);
        if (first || text === before) continue;
        // A region that arrives with its text is what screen readers miss.
        if (before === undefined && text) log.push(`MISSED ${text}`);
        else if (text) log.push(text);
      }
    };
    read(true);
    new MutationObserver(() => read(false)).observe(document.querySelector("main")!, { subtree: true, childList: true, characterData: true, attributes: true });
    (window as unknown as { heard: string[] }).heard = log;
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}

test("a result that comes back is announced once, label and value together", async ({ page }) => {
  await page.goto("/tools/loan-calculator");
  await expect(page.getByTestId("payment")).toHaveText("$1,580.17");
  const heard = await listen(page);
  const amount = page.getByLabel("Loan amount");
  await amount.fill("");
  await expect(page.getByTestId("payment")).toHaveCount(0);
  await amount.fill("100000");
  await expect(page.getByTestId("payment")).toHaveText("$632.07");
  await expect.poll(heard).toEqual(["Payment per period$632.07"]);
  await amount.fill("200000");
  await expect.poll(heard).toEqual(["Payment per period$632.07", "Payment per period$1,264.14"]);
});

test("a note that appears is announced once", async ({ page }) => {
  await page.goto("/tools/word-counter");
  await page.getByLabel("Limit (optional)").fill("4");
  const heard = await listen(page);
  await page.getByRole("textbox", { name: "Your text" }).fill("one two three");
  await expect(page.getByText("1 word left")).toBeVisible();
  await expect.poll(async () => (await heard()).filter((t) => t.includes("1 word left"))).toHaveLength(1);
  expect((await heard()).filter((t) => t.startsWith("MISSED"))).toEqual([]);
});

test("the count of outside requests has one live region on a page", async ({ page }) => {
  for (const path of ["/", "/tools/json-formatter"]) {
    await page.goto(path);
    await expect(page.getByTestId("outside-requests").first()).toHaveText("0");
    await expect(page.locator('[aria-live="polite"]').filter({ hasText: "Outside requests" })).toHaveCount(1);
  }
});
