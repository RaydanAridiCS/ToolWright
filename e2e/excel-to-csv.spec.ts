import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { expect, test, type Page } from "@playwright/test";
import { STYLES, workbook } from "../packages/core/tests/fixtures/xlsx";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/excel-to-csv";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const text = (value: string) => `<c t="inlineStr"><is><t>${value}</t></is></c>`;
const ORDERS = workbook({
  names: ["Orders", "Notes", "Archive"],
  states: ["", "", "hidden"],
  styles: STYLES,
  sheets: [
    `<row r="1">${text("name")}${text("date")}${text("total")}${text("note")}</row>` +
      `<row r="2">${text("Zanzibar Café")}<c s="1"><v>45351</v></c><c><v>1234.5</v></c>${text("=1+1")}</row>` +
      `<row r="4">${text("مرحبا")}<c s="1"><v>45352</v></c><c><f>SUM(C2:C3)</f></c>${text("a, b")}</row>`,
    `<row r="1">${text("second sheet")}</row>`,
    `<row r="1">${text("third sheet")}</row>`,
  ],
});

async function open(page: Page, name: string, bytes: Uint8Array) {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: XLSX, buffer: Buffer.from(bytes) });
}
async function download(page: Page, button: string | RegExp) {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const got = await waiting;
  return { name: got.suggestedFilename(), bytes: readFileSync(await got.path()) };
}

test.describe("Excel to CSV", () => {
  test("shows a sheet, warns about what can go wrong and saves it as CSV, TSV and JSON", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await open(page, "zanzibar.xlsx", ORDERS);

    await expect(page.getByTestId("sheet-size")).toHaveText("4 rows, 4 columns and 11 filled cells.");
    const preview = page.getByRole("region", { name: "Preview of the sheet" });
    await expect(preview.getByRole("cell", { name: "2024-02-29" })).toBeVisible();
    await expect(page.getByText("1 formula without a saved result")).toBeVisible();
    await expect(page.getByText(/these fields stay empty: C4/)).toBeVisible();
    await expect(page.getByText("1 text that can run as a formula")).toBeVisible();

    const csv = await download(page, "Download CSV");
    expect(csv.name).toBe("zanzibar-Orders.csv");
    expect(csv.bytes.toString("utf8")).toBe('\uFEFFname,date,total,note\r\nZanzibar Café,2024-02-29,1234.5,=1+1\r\n,,,\r\nمرحبا,2024-03-01,,"a, b"\r\n');

    await page.getByRole("button", { name: "Turn on the protection" }).click();
    await expect(preview.getByRole("cell", { name: "'=1+1" })).toBeVisible();
    await page.getByLabel("Separator").selectOption(";");
    await page.getByLabel("Dates").selectOption("dmy-dot");
    await page.getByRole("switch", { name: "Leave out empty rows" }).check();
    await page.getByRole("switch", { name: "Mark the file as UTF-8" }).uncheck();
    await expect(preview.getByRole("cell", { name: "01.03.2024" })).toBeVisible();
    expect((await download(page, "Download CSV")).bytes.toString("utf8")).toBe("name;date;total;note\r\nZanzibar Café;29.02.2024;1234.5;'=1+1\r\nمرحبا;01.03.2024;;a, b\r\n");

    await page.getByText("TSV", { exact: true }).click();
    const tsv = await download(page, "Download TSV");
    expect(tsv.name).toBe("zanzibar-Orders.tsv");
    expect(tsv.bytes.toString("utf8")).toContain("Zanzibar Café\t29.02.2024\t1234.5\t'=1+1\r\n");

    await page.getByText("JSON", { exact: true }).click();
    const json = await download(page, "Download JSON");
    expect(JSON.parse(json.bytes.toString("utf8"))).toEqual([
      { name: "Zanzibar Café", date: "29.02.2024", total: 1234.5, note: "=1+1" },
      { name: "مرحبا", date: "01.03.2024", total: null, note: "a, b" },
    ]);

    await expectKeptPrivate(page, ["zanzibar", "Zanzibar", "Orders"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    expect(tracker.containing("zanzibar")).toEqual([]);
  });

  test("changes sheets and saves all of them as a ZIP", async ({ page }) => {
    await page.goto(PATH);
    await open(page, "book.xlsx", ORDERS);
    const sheet = page.getByLabel("Sheet", { exact: true });
    await expect(sheet.locator("option")).toHaveText(["Orders", "Notes", "Archive (hidden)"]);
    await sheet.selectOption({ label: "Notes" });
    await expect(page.getByRole("cell", { name: "second sheet" })).toBeVisible();

    const zip = await download(page, "All 3 sheets as ZIP");
    expect(zip.name).toBe("book.zip");
    const files = unzipSync(new Uint8Array(zip.bytes));
    expect(Object.keys(files)).toEqual(["Orders.csv", "Notes.csv", "Archive.csv"]);
    expect(new TextDecoder().decode(files["Archive.csv"])).toBe("third sheet\r\n");
  });

  test("takes over a workbook from File Type Checker", async ({ page }) => {
    await page.goto("/tools/file-type-checker");
    await open(page, "orders", ORDERS);
    await page.getByRole("button", { name: "Open Excel to CSV, TSV & JSON with this file" }).click();
    await expect(page).toHaveURL(/\/tools\/excel-to-csv$/);
    await expect(page.getByText("orders.xlsx")).toBeVisible();
    await expect(page.getByTestId("sheet-size")).toContainText("4 rows");
  });

  test("refuses old, locked, wrong and dangerous files with a clear sentence", async ({ page }) => {
    await page.goto(PATH);
    const cases: [string, Uint8Array, RegExp][] = [
      ["notes.xlsx", Buffer.from("a,b\n1,2"), /This is not an Excel workbook/],
      ["empty.xlsx", new Uint8Array(0), /empty/],
      ["bomb.xlsx", workbook({ sheets: [" ".repeat(20 * 1024 * 1024)] }), /more than 100 times its size/],
      ["cut.xlsx", ORDERS.slice(0, ORDERS.length - 40), /damaged|not an Excel workbook/],
    ];
    for (const [name, bytes, message] of cases) {
      await open(page, name, bytes);
      await expect(page.locator("main").getByRole("alert"), name).toContainText(message);
      const remove = page.getByRole("button", { name: /remove/i });
      if (await remove.count()) await remove.click();
    }
    await open(page, "book.xlsx", ORDERS);
    await expect(page.getByTestId("sheet-size")).toBeVisible();
  });
});
