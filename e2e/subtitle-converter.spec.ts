import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const open = (page: Page, name: string, content: string | Buffer) =>
  page.getByLabel("Drop an SRT or WebVTT file, or click to browse").setInputFiles({ name, mimeType: "text/plain", buffer: typeof content === "string" ? Buffer.from(content) : content });
const save = async (page: Page) => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download / }).click()]);
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), "utf8") };
};
const choose = (page: Page, group: string, option: string) => page.getByRole("radiogroup", { name: group }).locator("label", { hasText: option }).click();

const SRT = "1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i>\r\nTom & Jerry\r\n\r\n2\r\n01:20:03,004 --> 01:20:05,000\r\nمرحبا، كيف الحال؟\r\n\r\n";

test.describe("Subtitle Converter and Shifter", () => {
  test("converts to WebVTT and back without losing a time or a line", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto("/tools/subtitle-converter");
    await open(page, "film.srt", SRT);
    await expect(page.getByTestId("summary")).toHaveText("2 subtitles in SRT, from 00:00:01,000 to 01:20:05,000");
    const vtt = await save(page);
    expect(vtt).toEqual({ name: "film.vtt", text: "WEBVTT\n\n00:00:01.000 --> 00:00:02.500\n<i>Hello</i>\nTom &amp; Jerry\n\n01:20:03.004 --> 01:20:05.000\nمرحبا، كيف الحال؟\n" });

    await page.getByRole("button", { name: "Remove film.srt" }).click();
    await open(page, "film.vtt", vtt.text);
    await expect(page.getByTestId("summary")).toContainText("2 subtitles in WebVTT");
    expect(await save(page)).toEqual({ name: "film.srt", text: SRT });
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(page.url()).toMatch(/\/tools\/subtitle-converter$/);
  });

  test("shifts, warns below zero, stretches between two points, and takes changes back", async ({ page }) => {
    await page.goto("/tools/subtitle-converter");
    await open(page, "film.srt", SRT);
    const start = page.getByRole("textbox", { name: "Start of subtitle 1" });
    await page.getByRole("textbox", { name: "Seconds later, or earlier with a minus" }).fill("-1.5");
    await page.getByRole("button", { name: "Shift", exact: true }).click();
    await expect(start).toHaveValue("-00:00:00,500");
    await expect(page.getByText("1 subtitle would start before 00:00:00")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download WebVTT" })).toBeDisabled();
    await page.getByRole("button", { name: "Undo: shift by -1.5 s" }).click();
    await expect(start).toHaveValue("00:00:01,000");

    await choose(page, "How to move the times", "Stretch between two points");
    await page.getByRole("group", { name: "Point 1" }).getByRole("textbox", { name: "Should start at" }).fill("00:01:10");
    await page.getByRole("group", { name: "Point 2" }).getByRole("textbox", { name: "Should start at" }).fill("01:20:00");
    await page.getByRole("button", { name: "Stretch", exact: true }).click();
    await expect(start).toHaveValue("00:01:10,000");
    await expect(page.getByRole("textbox", { name: "Start of subtitle 2" })).toHaveValue("01:20:00,000");
    await page.getByRole("group", { name: "Point 2" }).getByRole("textbox", { name: "Should start at" }).fill("10");
    await expect(page.getByText("These two points cannot both fit.")).toBeVisible();
  });

  test("finds and repairs problems, and edits text and times in the list", async ({ page }) => {
    await page.goto("/tools/subtitle-converter");
    await page.getByRole("button", { name: "Try a sample" }).click();
    const found = page.getByRole("list", { name: "What was found" });
    await expect(found.getByRole("listitem")).toHaveText([
      "1 wrong or missing number in the file. The download is numbered anew.",
      /^1 starts before the one above ends/,
      /^1 has no words/,
      /^1 is shorter than 1 s/,
      /^3 have more than 20 characters a second/,
      /^1 has a line with more than 42 characters/,
    ]);
    await found.getByRole("button", { name: "End each one where the next starts" }).click();
    await expect(page.getByRole("textbox", { name: "End of subtitle 1" })).toHaveValue("00:00:03,200");
    await found.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByTestId("summary")).toContainText("4 subtitles");

    // The row stays in the list while it is being repaired.
    await found.getByRole("button", { name: "Show what is shorter than 1 s" }).click();
    const list = page.getByRole("list", { name: "List of subtitles" });
    await expect(list.getByRole("listitem")).toHaveCount(1);
    const end = list.getByRole("textbox", { name: "End of subtitle 3" });
    await end.fill("abc");
    await end.press("Enter");
    await expect(end).toHaveAttribute("aria-invalid", "true");
    await end.fill("8");
    await end.press("Enter");
    await expect(end).toHaveValue("00:00:08,000");
    await list.getByRole("textbox", { name: "Text of subtitle 3" }).fill("مرحبا");
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await list.getByRole("button", { name: "Add a subtitle after subtitle 3" }).click();
    await list.getByRole("textbox", { name: "Text of subtitle 4" }).fill("New line");

    await choose(page, "Save as", "Plain text");
    expect(await save(page)).toEqual({ name: "subtitles.txt", text: "Welcome back to the workshop.\nToday we fix a clock that runs two seconds late.\nمرحبا\nNew line\nFirst we open the case and look at every single wheel inside it.\n" });
    await choose(page, "Save as", "SRT");
    expect((await save(page)).text).toContain("3\r\n00:00:06,000 --> 00:00:08,000\r\nمرحبا\r\n\r\n4\r\n00:00:08,000 --> 00:00:09,500\r\nNew line\r\n");
  });

  test("lists what SRT cannot hold before it is left out", async ({ page }) => {
    await page.goto("/tools/subtitle-converter");
    await page.getByRole("textbox", { name: "Subtitles, pasted" }).fill("WEBVTT\n\nSTYLE\n::cue { color: red }\n\n00:01.000 --> 00:02.500 line:0\n<v Ada>Hi</v>\n\n00:03.000 --> 00:04.500 line:0\nYes\n");
    await expect(page.getByTestId("losses").getByRole("listitem")).toHaveText(["1 block with styles, such as ::cue { color: red }", "2 places on the screen, such as line:0", "1 speaker name, such as Ada"]);
    expect((await save(page)).text).toBe("1\r\n00:00:01,000 --> 00:00:02,500\r\nHi\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,500\r\nYes\r\n\r\n");
  });

  test("reads an old Arabic file after its letters are chosen", async ({ page }) => {
    await page.goto("/tools/subtitle-converter");
    await open(page, "old.srt", Buffer.concat([Buffer.from("1\r\n00:00:01,000 --> 00:00:02,500\r\n"), Buffer.from([0xe3, 0xd1, 0xcd, 0xc8, 0xc7]), Buffer.from("\r\n\r\n")]));
    const text = page.getByRole("textbox", { name: "Text of subtitle 1" });
    await expect(text).toHaveValue("ãÑÍÈÇ");
    await page.getByRole("radio", { name: "Arabic مرحبا" }).check();
    await expect(text).toHaveValue("مرحبا");
    expect((await save(page)).text).toBe("WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nمرحبا\n");
  });

  test("a subtitle file from the home page opens here", async ({ page }) => {
    await page.goto("/");
    await page.locator('input[type="file"]').first().setInputFiles({ name: "film.srt", mimeType: "application/x-subrip", buffer: Buffer.from(SRT) });
    await page.getByRole("link", { name: /Subtitle Converter/ }).or(page.getByRole("button", { name: /Subtitle Converter/ })).first().click();
    await expect(page.getByTestId("summary")).toContainText("2 subtitles in SRT");
  });

  test("a long film stays quick: 5,000 subtitles in pages of 50", async ({ page }) => {
    const time = (s: number) => new Date(s * 1000).toISOString().slice(11, 19);
    await page.goto("/tools/subtitle-converter");
    await open(page, "long.srt", Array.from({ length: 5000 }, (_, i) => `${i + 1}\n${time(i * 3)},000 --> ${time(i * 3 + 2)},000\nLine ${i + 1}\n\n`).join(""));
    const list = page.getByRole("list", { name: "List of subtitles" });
    await expect(list.getByRole("listitem")).toHaveCount(50);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("textbox", { name: "Text of subtitle 51" })).toHaveValue("Line 51");
    await page.getByRole("searchbox", { name: "Search" }).fill("line 4999");
    await expect(list.getByRole("listitem")).toHaveCount(1);
    const text = page.getByRole("textbox", { name: "Text of subtitle 4,999" });
    await text.focus();
    const started = Date.now();
    await page.keyboard.type(" and twenty more keys");
    await expect(text).toHaveValue(/twenty more keys/);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  for (const theme of ["light", "dark"]) {
    test(`has no accessibility problems and fits a phone (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("tw-theme", t), theme);
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto("/tools/subtitle-converter");
      await page.getByRole("button", { name: "Try a sample" }).click();
      await choose(page, "How to move the times", "Stretch between two points");
      await expect(page.getByRole("group", { name: "Point 2" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    });
  }
});
