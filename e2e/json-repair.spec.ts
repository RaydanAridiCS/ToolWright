import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { trackRequests } from "./helpers";

test("Repair fixes an AI answer that was cut off, lists each change and says that the end is missing", async ({ page, baseURL }) => {
  const tracker = trackRequests(page);
  await page.goto("/tools/json-formatter");
  await page.getByLabel("Action").selectOption("repair");
  await page.getByLabel("JSON", { exact: true }).fill("Here you go:\n\n```json\n{\n  'name': 'Ada',\n  \"active\": True\n  \"tags\": [\"x\", \"y\",],\n  \"note\": \"stops he");
  const result = page.getByLabel("Result", { exact: true });
  await expect(result).toHaveValue(/"note": "stops he"\n\}$/);
  expect(JSON.parse(await result.inputValue())).toEqual({ name: "Ada", active: true, tags: ["x", "y"], note: "stops he" });

  await expect(page.getByText("The text stops before the end.")).toBeVisible();
  const list = page.getByRole("region", { name: "What was changed" }).getByRole("listitem");
  await expect(list.filter({ hasText: "Removed the text and the code fence before the JSON · line 1" })).toBeVisible();
  await expect(list.filter({ hasText: "Changed single quotes to double quotes (2 times) · line 5" })).toBeVisible();
  await expect(list.filter({ hasText: "Changed True to true · line 6" })).toBeVisible();
  await expect(list.filter({ hasText: "Added a missing comma · line 7" })).toBeVisible();
  await expect(list.filter({ hasText: "Closed what was still open at the end: 1 text, 1 object · line 8" })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);

  // Two readings: it stops and says where.
  await page.getByLabel("JSON", { exact: true }).fill('{"a": "He said "hi" to me"}');
  await expect(page.getByText(/A quote ends the text here, but 'h' follows/)).toBeVisible();
  await expect(page.getByRole("region", { name: "What was changed" })).toHaveCount(0);
  expect(tracker.external(baseURL!)).toEqual([]);
});
