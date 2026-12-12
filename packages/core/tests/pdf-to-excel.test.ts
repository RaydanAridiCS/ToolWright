import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  buildXlsxWorkbook,
  canMergeTables,
  classifyCellValue,
  columnLetter,
  extractPdfTables,
  mergeExtractedTables,
  sanitizeSheetName,
  sliceRowsByColumns,
  tableToCsv,
} from "../src/pdf-to-excel";
import { groupWordPieces, type WordPage, type WordPiece } from "../src/word-layout";
import { readItems } from "./pdf-read-back";

const piece = (text: string, left: number, baseline: number, size = 10, bold = false, width?: number): WordPiece => ({
  text,
  left,
  baseline,
  size,
  bold,
  width: width ?? text.length * size * 0.55,
});

/** Generate a real 2-page statement PDF with a continuing table, right-aligned amounts, leading-zero IDs and 16-digit account numbers. */
async function generateMultiPageStatementPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const drawRow = (
    page: ReturnType<PDFDocument["addPage"]>,
    y: number,
    cols: [string, string, string, string],
    isHeader: boolean,
  ) => {
    const font = isHeader ? bold : regular;
    const size = 10;
    page.drawText(cols[0], { x: 48, y, size, font });
    page.drawText(cols[1], { x: 140, y, size, font });
    page.drawText(cols[2], { x: 290, y, size, font });
    // Right-align column 4 at x = 540
    const amountWidth = font.widthOfTextAtSize(cols[3], size);
    page.drawText(cols[3], { x: 540 - amountWidth, y, size, font });
  };

  const p1 = doc.addPage([595, 842]);
  p1.drawText("Monthly Statement", { x: 48, y: 780, size: 16, font: bold });
  drawRow(p1, 730, ["Date", "Account ID", "Ref", "Amount"], true);
  drawRow(p1, 710, ["2026-12-01", "4532019482716394", "00481", "12.50"], false);
  drawRow(p1, 690, ["2026-12-02", "4532019482716394", "00482", "1234.50"], false);

  const p2 = doc.addPage([595, 842]);
  drawRow(p2, 760, ["Date", "Account ID", "Ref", "Amount"], true);
  drawRow(p2, 740, ["2026-12-03", "4532019482716394", "00483", "-45.00"], false);
  drawRow(p2, 720, ["2026-12-04", "4532019482716394", "00484", "$99.95"], false);

  return doc.save();
}

async function pdfBytesToWordPages(bytes: Uint8Array): Promise<WordPage[]> {
  const doc = await PDFDocument.load(bytes);
  const pages: WordPage[] = [];
  for (let i = 0; i < doc.getPageCount(); i++) {
    const { width, height } = doc.getPage(i).getSize();
    const items = await readItems(bytes, i + 1);
    const pieces: WordPiece[] = items.map((item) => ({
      text: item.str,
      left: item.x,
      baseline: height - item.y,
      width: item.width,
      size: 10,
      bold: item.str === "Date" || item.str === "Account ID" || item.str === "Ref" || item.str === "Amount",
    }));
    pages.push({ width, height, rows: groupWordPieces(pieces), images: [] });
  }
  return pages;
}

describe("PDF tables to CSV and Excel", () => {
  it("detects right-aligned columns and sparse rows in a generated 2-page PDF statement, merges pages, and exports valid .xlsx and CSV", async () => {
    const pdfBytes = await generateMultiPageStatementPdf();
    const pages = await pdfBytesToWordPages(pdfBytes);

    const tables = extractPdfTables(pages);
    expect(tables).toHaveLength(2);
    expect(tables[0]!.pageNumber).toBe(1);
    expect(tables[1]!.pageNumber).toBe(2);
    expect(canMergeTables(tables[0]!, tables[1]!)).toBe(true);

    const merged = mergeExtractedTables(tables[0]!, tables[1]!, { dropRepeatedHeader: true });
    expect(merged.pageNumber).toBe(1);
    expect(merged.endPageNumber).toBe(2);

    const grid = sliceRowsByColumns(merged.rawRows, merged.columnBounds);
    expect(grid).toEqual([
      ["Date", "Account ID", "Ref", "Amount"],
      ["2026-12-01", "4532019482716394", "00481", "12.50"],
      ["2026-12-02", "4532019482716394", "00482", "1234.50"],
      ["2026-12-03", "4532019482716394", "00483", "-45.00"],
      ["2026-12-04", "4532019482716394", "00484", "$99.95"],
    ]);

    // Build real .xlsx and inspect the XML inside the ZIP.
    const xlsx = buildXlsxWorkbook([{ name: "Statement: Dec/2026?", rows: grid }]);
    const unzipped = unzipSync(xlsx);
    expect(Object.keys(unzipped)).toEqual(
      expect.arrayContaining([
        "[Content_Types].xml",
        "_rels/.rels",
        "xl/workbook.xml",
        "xl/_rels/workbook.xml.rels",
        "xl/styles.xml",
        "xl/worksheets/sheet1.xml",
      ]),
    );

    const sheetXml = strFromU8(unzipped["xl/worksheets/sheet1.xml"]!);
    // Leading-zero ref, 16-digit account ID, ISO date, and currency string MUST stay inline strings.
    expect(sheetXml).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">2026-12-01</t></is></c>');
    expect(sheetXml).toContain('<c r="B2" t="inlineStr"><is><t xml:space="preserve">4532019482716394</t></is></c>');
    expect(sheetXml).toContain('<c r="C2" t="inlineStr"><is><t xml:space="preserve">00481</t></is></c>');
    expect(sheetXml).toContain('<c r="D5" t="inlineStr"><is><t xml:space="preserve">$99.95</t></is></c>');
    // Plain short numbers become numeric cells.
    expect(sheetXml).toContain('<c r="D2" t="n"><v>12.5</v></c>');
    expect(sheetXml).toContain('<c r="D4" t="n"><v>-45</v></c>');

    // CSV with dot decimal vs comma decimal separator.
    const dotCsv = tableToCsv(grid, { decimalSeparator: "." });
    expect(dotCsv).toContain("2026-12-01,4532019482716394,00481,12.50");
    const commaCsv = tableToCsv(grid, { decimalSeparator: "," });
    expect(commaCsv).toContain("2026-12-01;4532019482716394;00481;12,50");
    expect(commaCsv).toContain("2026-12-04;4532019482716394;00484;$99.95");
  });

  it("handles sparse rows with blank cells and updates output when column boundaries move", () => {
    const page: WordPage = {
      width: 612,
      height: 792,
      images: [],
      rows: groupWordPieces([
        piece("Code", 48, 100, 10, true),
        piece("Description", 140, 100, 10, true),
        piece("Note", 340, 100, 10, true),
        piece("Total", 480, 100, 10, true),
        piece("001", 48, 120),
        piece("Widget A", 140, 120),
        // Blank Note cell on row 1
        piece("15.00", 480, 120),
        piece("002", 48, 140),
        piece("Widget B", 140, 140),
        piece("Rush", 340, 140),
        piece("25.00", 480, 140),
      ]),
    };

    const tables = extractPdfTables([page]);
    expect(tables).toHaveLength(1);
    const t = tables[0]!;
    expect(sliceRowsByColumns(t.rawRows, t.columnBounds)).toEqual([
      ["Code", "Description", "Note", "Total"],
      ["001", "Widget A", "", "15.00"],
      ["002", "Widget B", "Rush", "25.00"],
    ]);

    // Removing the first divider merges Code + Description into one column.
    const mergedBounds = t.columnBounds.slice(1);
    expect(sliceRowsByColumns(t.rawRows, mergedBounds)[1]).toEqual(["001 Widget A", "", "15.00"]);
  });

  it("applies strict cell fidelity rules for IDs, leading zeros, dates and currencies", () => {
    expect(classifyCellValue("00481")).toEqual({ kind: "string", value: "00481" });
    expect(classifyCellValue("0123456789")).toEqual({ kind: "string", value: "0123456789" });
    expect(classifyCellValue("123456789012")).toEqual({ kind: "string", value: "123456789012" });
    expect(classifyCellValue("2026-12-12")).toEqual({ kind: "string", value: "2026-12-12" });
    expect(classifyCellValue("01/02/2026")).toEqual({ kind: "string", value: "01/02/2026" });
    expect(classifyCellValue("$12.50")).toEqual({ kind: "string", value: "$12.50" });
    expect(classifyCellValue("12.50")).toEqual({ kind: "number", value: 12.5 });
    expect(classifyCellValue("-0.75")).toEqual({ kind: "number", value: -0.75 });
    expect(classifyCellValue("0")).toEqual({ kind: "number", value: 0 });
  });

  it("sanitizes sheet names, computes column letters and rejects empty exports", () => {
    expect(columnLetter(0)).toBe("A");
    expect(columnLetter(25)).toBe("Z");
    expect(columnLetter(26)).toBe("AA");

    const used = new Set<string>();
    expect(sanitizeSheetName("Sales: Q1/Q2*?[2026]", used)).toBe("Sales Q1 Q2 2026");
    expect(sanitizeSheetName("Sales: Q1/Q2*?[2026]", used)).toBe("Sales Q1 Q2 2026 (2)");
    expect(sanitizeSheetName("A".repeat(50), used).length).toBeLessThanOrEqual(31);

    expect(() => buildXlsxWorkbook([])).toThrow(/at least one table/i);
    expect(tableToCsv([])).toBe("");
  });
});
