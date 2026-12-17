import { createHash } from "node:crypto";
import { strToU8, zipSync } from "fflate";
import { expect, test } from "@playwright/test";
import { expectKeptPrivate, makePng, trackRequests } from "./helpers";

const PATH = "/tools/file-type-checker";
const PROGRAM = (() => {
  const out = Buffer.alloc(400);
  out.write("MZ", 0, "latin1");
  out.writeUInt32LE(128, 60);
  out.write("PE\0\0", 128, "latin1");
  return out;
})();
const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj");
const bin = "application/octet-stream";

test.describe("File Type Checker", () => {
  test("names each file, marks the tricks and keeps everything on the page", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await expect(page.getByText("This is not a virus scan")).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles([
      { name: "zanzibar.pdf.exe", mimeType: bin, buffer: PROGRAM },
      { name: "zanzibar\u202Egpj.scr", mimeType: bin, buffer: PROGRAM },
      { name: "zanzibar-scan", mimeType: bin, buffer: PDF },
      { name: "zanzibar.docx", mimeType: bin, buffer: Buffer.from(zipSync({ "[Content_Types].xml": strToU8("x"), "word/document.xml": strToU8("x"), "word/vbaProject.bin": strToU8("x") })) },
      { name: "zanzibar.xyz", mimeType: bin, buffer: Buffer.from(Array.from({ length: 300 }, (_, i) => (i * 151 + 7) % 256)) },
    ]);

    await expect(page.getByTestId("file-type")).toHaveText(["Windows program", "Windows program", "PDF document", "Word document with macros", "Unknown"]);
    const rows = page.getByRole("list", { name: "Checked files" }).locator(":scope > li");
    await expect(rows.nth(0)).toContainText("The name has two endings");
    await expect(rows.nth(1)).toContainText('It can look like "zanzibarrcs.jpg", but the real ending is .scr.');
    await expect(page.getByTestId("file-name").nth(1)).toHaveText("zanzibar[U+202E]gpj.scr");
    await expect(rows.nth(2)).toContainText("The name has no ending. The usual one is .pdf.");
    await expect(rows.nth(2)).toContainText("25 50 44 46 2D 31 2E 37");
    await expect(rows.nth(3)).toContainText("It contains macros");
    await expect(rows.nth(4)).toContainText("so it gives no answer");
    await expect(page.getByTestId("file-sha").nth(2)).toHaveText(createHash("sha256").update(PDF).digest("hex"));

    await expectKeptPrivate(page, ["zanzibar"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    expect(tracker.containing("zanzibar")).toEqual([]);
  });

  test("saves a copy with the right ending and hands the file to the fitting tool", async ({ page }) => {
    await page.goto(PATH);
    await page.locator('input[type="file"]').setInputFiles([{ name: "holiday", mimeType: bin, buffer: await makePng(page, 40, 30) }]);
    await expect(page.getByTestId("file-type")).toHaveText("PNG image");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save with .png" }).click();
    expect((await download).suggestedFilename()).toBe("holiday.png");
    await page.getByRole("button", { name: "Open Image Compressor with this file" }).click();
    await expect(page).toHaveURL(/\/tools\/image-compressor$/);
    await expect(page.getByText("holiday.png").first()).toBeVisible();
  });

  test("removes files again", async ({ page }) => {
    await page.goto(PATH);
    await page.locator('input[type="file"]').setInputFiles([{ name: "a.pdf", mimeType: bin, buffer: PDF }, { name: "b.txt", mimeType: bin, buffer: Buffer.from("Hello Ann") }]);
    await expect(page.getByTestId("file-type")).toHaveText(["PDF document", "Plain text"]);
    await page.getByRole("button", { name: "Remove a.pdf" }).click();
    await expect(page.getByTestId("file-type")).toHaveText(["Plain text"]);
    await page.getByRole("button", { name: "Remove all" }).click();
    await expect(page.getByRole("list", { name: "Checked files" })).toHaveCount(0);
  });
});
