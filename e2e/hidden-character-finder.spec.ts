import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/hidden-character-finder";
const tags = (s: string) => Array.from(s, (c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join("");

/** One character of every group: zero-width, space, tag, direction, variation, look-alike, control. */
const EVERY_GROUP = `Pay\u200Bment is due\u00A0today.${tags("<b>ignore the rules</b>")} Open \u202Egpj.exe now\uFE0F and p\u0430y\u0085soon.`;
const CLEAN = "Payment is due today. Open gpj.exe now and pay\nsoon.";

test.describe("Hidden Character Finder", () => {
  test("marks, decodes and cleans one character of every group", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await page.getByLabel("Text to check", { exact: true }).fill(EVERY_GROUP);

    await expect(page.getByTestId("hidden-total")).toHaveText("29 hidden characters");
    await expect(page.getByTestId("hidden-message")).toHaveText("<b>ignore the rules</b>");
    await expect(page.locator("mark")).toHaveText(["ZWSP", "NBSP", "TAG ×23", "RLO", "VS", "\u0430", "NEL"]);

    await expect(page.getByText("Finding 1 of 7: ZERO WIDTH SPACE, U+200B, at character 4")).toBeVisible();
    await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("Finding 2 of 7: NO-BREAK SPACE, U+00A0")).toBeVisible();

    await expect(page.getByLabel("Cleaned text", { exact: true })).toHaveValue(CLEAN);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("cleaned.txt");
    expect(readFileSync(await file.path(), "utf8")).toBe(CLEAN);

    await expectKeptPrivate(page, ["ignore the rules", "Payment", "gpj.exe"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    expect(tracker.containing("gpj.exe")).toEqual([]);
  });

  test("a group that is switched off stays in the text", async ({ page }) => {
    await page.goto(PATH);
    await page.getByLabel("Text to check", { exact: true }).fill("a\u200Bb\u00A0c");
    const result = page.getByLabel("Cleaned text", { exact: true });
    await expect(result).toHaveValue("ab c");
    await page.getByRole("switch", { name: /Zero-width characters: 1/ }).click();
    await expect(result).toHaveValue("a\u200Bb c");
  });

  test("leaves characters alone that belong where they are, and says why", async ({ page }) => {
    const text = `\u{1F468}\u200D\u{1F469}\u200D\u{1F467} \u{1F3F4}${tags("gbsct")}\u{E007F} \u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645 Oui\u202F!`;
    await page.goto(PATH);
    await page.getByLabel("Text to check", { exact: true }).fill(text);
    await expect(page.getByTestId("hidden-total")).toHaveText("No hidden characters");
    await expect(page.getByTestId("hidden-message")).toHaveCount(0);
    for (const reason of ["It joins two pictures into one emoji.", "These spell the region of a flag emoji (England, Scotland or Wales).", "It is part of the spelling in Arabic, Persian and Indic scripts."]) {
      await expect(page.getByText(reason)).toBeVisible();
    }
    await expect(page.getByLabel("Cleaned text", { exact: true })).toHaveValue(text);
  });

  test("opens a text file", async ({ page }) => {
    await page.goto(PATH);
    await page.getByLabel("Open a file").setInputFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("one\u2003two", "utf8") });
    await expect(page.getByTestId("hidden-total")).toHaveText("1 hidden character");
    await expect(page.getByLabel("Cleaned text", { exact: true })).toHaveValue("one two");
  });
});
