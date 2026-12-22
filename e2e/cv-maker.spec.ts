import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { openPdfForRead } from "../packages/core/tests/pdf-reader";
import { trackRequests } from "./helpers";

const URL_PATH = "/tools/cv-maker";
const DRAFT = "tw-cv-draft";
const save = async (page: Page, button: string) => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
};
/** The text of every page in the order in which the file holds it, without spaces. */
async function textOf(bytes: Buffer): Promise<string[]> {
  const doc = await openPdfForRead(new Uint8Array(bytes));
  const count = (await PDFDocument.load(bytes)).getPageCount();
  const pages: string[] = [];
  for (let i = 1; i <= count; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    pages.push(items.map((item) => ("str" in item ? item.str : "")).join("").replace(/\s+/g, ""));
  }
  await doc.destroy();
  return pages;
}
const inOrder = (text: string, parts: string[]) => {
  const places = parts.map((part) => text.indexOf(part.replace(/\s+/g, "")));
  expect(places.every((at) => at >= 0), `${parts.filter((_, i) => places[i]! < 0)} missing`).toBe(true);
  expect(places).toEqual([...places].sort((a, b) => a - b));
};
const status = (page: Page) => page.getByTestId("cv-status");
const pick = (page: Page, group: string, option: string) => page.getByRole("radiogroup", { name: group }).locator("label", { hasText: option }).click();

test.describe("CV Maker", () => {
  test("turns the form into a PDF with the text in reading order, and keeps nothing", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(URL_PATH);
    await expect(page.getByText("This page keeps nothing. If you close or reload it, everything that you have not saved is lost.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeDisabled();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Test Person");
    await page.getByRole("textbox", { name: "Email" }).fill("test@example.com");
    const job = page.getByRole("group", { name: "Work 1" });
    await job.getByRole("textbox", { name: "Job" }).fill("Clock repairer");
    await job.getByRole("textbox", { name: "Employer and place" }).fill("Tower Workshop");
    await job.getByRole("textbox", { name: "From" }).fill("2020");
    await job.getByRole("textbox", { name: "To", exact: true }).fill("2024");
    await job.getByRole("textbox", { name: "What you did" }).fill("Repaired 40 clocks\nTrained two people");
    await page.getByRole("textbox", { name: "Skills, one group per line" }).fill("Patience");
    await expect(status(page)).toContainText("1 page");
    await expect(page.getByRole("img", { name: "Page 1 of 1 of the PDF" })).toBeVisible();

    // Typed right before the click: the file has it, although the picture is still the one before.
    await page.getByRole("textbox", { name: "Skills, one group per line" }).fill("Patience\nBrass");
    const pdf = await save(page, "Download PDF");
    expect(pdf.name).toBe("Test-Person-CV.pdf");
    const [text] = await textOf(pdf.bytes);
    inOrder(text!, ["Test Person", "test@example.com", "Work experience", "Clock repairer", "Tower Workshop", "2020 – 2024", "Repaired 40 clocks", "Trained two people", "Skills", "Patience", "Brass"]);
    for (const none of ["Summary", "Education", "Languages", "Links"]) expect(text).not.toContain(none);

    expect(tracker.external(baseURL!)).toEqual([]);
    expect(page.url()).toMatch(/\/tools\/cv-maker$/);
    expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT)).toBeNull();
  });

  test("moves, renames and leaves out sections, also with the keyboard", async ({ page }) => {
    await page.goto(URL_PATH);
    await page.getByRole("button", { name: "Try a sample" }).click();
    const up = page.getByRole("button", { name: "Move Skills up" });
    await up.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Enter");
    // At the top there is no way up, so the focus goes to the button beside it.
    await expect(up).toBeDisabled();
    await expect(page.getByRole("button", { name: "Move Skills down" })).toBeFocused();
    await expect(page.getByText("Skills is now number 1 of 7.")).toBeAttached();
    await page.getByRole("textbox", { name: "Heading of Skills, or empty for none" }).fill("What I can do");
    await page.getByRole("switch", { name: "Print Education" }).uncheck();
    await expect(page.getByRole("textbox", { name: "Heading of Education, or empty for none" })).toHaveCount(0);
    const [text] = await textOf((await save(page, "Download PDF")).bytes);
    inOrder(text!, ["Mira Talvane", "What I can do", "Cataloguing", "mira@example.com", "Summary", "Work experience", "Languages"]);
    expect(text).not.toContain("Degreeinlibraryscience");
  });

  test("saves the CV to a file and opens it again, and takes back what replaced a CV", async ({ page }) => {
    await page.goto(URL_PATH);
    await page.getByRole("button", { name: "Try a sample" }).click();
    const name = page.getByRole("textbox", { name: "Name", exact: true });
    await pick(page, "Paper", "Letter");
    await pick(page, "Layout", "Classic");
    const file = await save(page, "Save to go on later");
    expect(file.name).toBe("Mira-Talvane-CV.json");

    await page.getByRole("button", { name: "Empty all fields" }).click();
    await expect(name).toHaveValue("");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(name).toHaveValue("Mira Talvane");

    await page.reload();
    await expect(name).toHaveValue("");
    const input = page.getByLabel("Open a saved CV file");
    await input.setInputFiles({ name: "cv.json", mimeType: "application/json", buffer: file.bytes });
    await expect(name).toHaveValue("Mira Talvane");
    await expect(page.getByRole("radio", { name: "Letter" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Classic" })).toBeChecked();
    await input.setInputFiles({ name: "other.json", mimeType: "application/json", buffer: Buffer.from('{"a":1}') });
    await expect(page.getByText("This is not a CV that was saved with this page.")).toBeVisible();
    await expect(name).toHaveValue("Mira Talvane");
  });

  test("keeps a draft only after it was asked to, and deletes it", async ({ page }) => {
    const draft = () => page.evaluate((key) => localStorage.getItem(key), DRAFT);
    await page.goto(URL_PATH);
    const name = page.getByRole("textbox", { name: "Name", exact: true });
    await name.fill("Test Person");
    expect(await draft()).toBeNull();
    await page.getByRole("switch", { name: "Keep a draft in this browser" }).check();
    await name.fill("Test Person Two");
    await expect.poll(draft).toContain("Test Person Two");
    await page.reload();
    await expect(name).toHaveValue("Test Person Two");
    await expect(page.getByText("A draft is kept in this browser, and nowhere else.")).toBeVisible();
    await page.getByRole("button", { name: "Delete the draft" }).click();
    expect(await draft()).toBeNull();
    await name.fill("Test Person Three");
    await page.waitForTimeout(300);
    expect(await draft()).toBeNull();
  });

  test("sets an Arabic CV of two pages from right to left", async ({ page }) => {
    await page.goto(URL_PATH);
    await page.getByRole("button", { name: "Sample in Arabic" }).click();
    for (let i = 3; i <= 9; i++) {
      await page.getByRole("button", { name: "Add a job" }).click();
      const job = page.getByRole("group", { name: `Work ${i}` });
      await job.getByRole("textbox", { name: "Job" }).fill(`وظيفة رقم ${i}`);
      await job.getByRole("textbox", { name: "What you did" }).fill("النقطة الأولى\nالنقطة الثانية\nالنقطة الثالثة");
    }
    await expect(status(page)).toContainText("2 pages", { timeout: 20_000 });
    await expect(page.getByRole("img", { name: "Page 2 of 2 of the PDF" })).toBeVisible();
    const pdf = await save(page, "Download PDF");
    expect(pdf.name).toBe("ليان-السروجي-CV.pdf");
    const pages = await textOf(pdf.bytes);
    expect(pages).toHaveLength(2);
    inOrder(pages.join(""), ["ليان السروجي", "layan@example.com", "+1 555 0100", "الخبرة العملية", "أمينة مكتبة أولى", "وظيفة رقم 3", "وظيفة رقم 9", "التعليم", "المهارات", "اللغات", "روابط"]);
  });

  test("names letters that it cannot print, and hands the PDF to another tool", async ({ page }) => {
    await page.goto(URL_PATH);
    const name = page.getByRole("textbox", { name: "Name", exact: true });
    await name.fill("山田");
    await expect(page.getByText("Your CV has characters that cannot be printed: 山 田.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeDisabled();
    await name.fill("Test Person");
    await expect(status(page)).toContainText("1 page");
    await page.getByRole("button", { name: "Compress", exact: true }).click();
    await expect(page).toHaveURL(/\/tools\/compress-pdf/);
    await expect(page.getByText("Test-Person-CV.pdf")).toBeVisible();
  });

  for (const theme of ["light", "dark"]) {
    test(`has no accessibility problems and fits a phone (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("tw-theme", t), theme);
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(URL_PATH);
      await page.getByRole("button", { name: "Try a sample" }).click();
      await expect(status(page)).toContainText("1 page");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    });
  }
});
