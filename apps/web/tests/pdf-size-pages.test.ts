import { describe, expect, it } from "vitest";
import { MM, resizePlacement, SHEET_SIZES, type ResizeFit, type SheetSizeId } from "@toolwright/core/pdf-layout";
import { PDF_SIZE_PAIRS, getPdfSizePair } from "@toolwright/tools";
import { edge, percent, settingsBlocks, sizesTable } from "../src/lib/pdf-size-tables";

/** The numbers on the paper-size pages, checked against the code that resizes the PDF. */

const place = (from: SheetSizeId, to: SheetSizeId, fit: ResizeFit = "fit", marginMm = 0) => resizePlacement(SHEET_SIZES[from], SHEET_SIZES[to], fit, marginMm * MM);
const text = (slug: string) => JSON.stringify(getPdfSizePair(slug));
const mm = (points: number) => Math.abs(points / MM);

describe("tables", () => {
  it("gives the sizes in millimetres and inches", () => {
    expect(sizesTable(getPdfSizePair("letter-to-a4-pdf")!).rows).toEqual([
      ["Now: US Letter", "216 × 279 mm", "8.5 × 11 in"],
      ["After: A4", "210 × 297 mm", "8.27 × 11.69 in"],
    ]);
  });

  it("works out the scale, the empty strips and what is cut off for each setting", () => {
    const rows = (slug: string) => settingsBlocks(getPdfSizePair(slug)!).flatMap((b) => (b.type === "table" ? b.rows : []));
    expect(rows("letter-to-a4-pdf")).toEqual([
      ["Fit", "97.3%", "Meets the edge", "12.6 mm empty on each"],
      ["Fill", "106.3%", "9.7 mm cut off each", "Meets the edge"],
      ["Keep size", "100.0%", "2.9 mm cut off each", "8.8 mm empty on each"],
    ]);
    expect(rows("a3-to-a4-pdf")[0]).toEqual(["Fit", "70.7%", "Meets the edge", "Meets the edge"]);
  });

  it("lists every other paper for a page that takes any size", () => {
    const table = sizesTable(getPdfSizePair("pdf-to-a4")!);
    expect(table.rows.map((r) => r[0])).toEqual(["US Letter", "A3", "A5", "US Legal", "Tabloid"]);
    for (const row of table.rows) expect(row).toHaveLength(table.head.length);
  });

  it("says when to pick each setting, with numbers only when the starting paper is known", () => {
    expect(settingsBlocks(getPdfSizePair("pdf-to-a4")!).map((b) => b.type)).toEqual(["ul"]);
    expect(settingsBlocks(getPdfSizePair("a3-to-a4-pdf")!).map((b) => b.type)).toEqual(["table", "ul"]);
  });

  it("names a gap, a cut and an exact edge", () => {
    expect(edge(10 * MM)).toBe("10.0 mm empty on each");
    expect(edge(-10 * MM)).toBe("10.0 mm cut off each");
    expect(edge(0.01 * MM)).toBe("Meets the edge");
  });

  it("every table row has a cell for each heading", () => {
    for (const pair of PDF_SIZE_PAIRS) for (const table of [sizesTable(pair), ...settingsBlocks(pair)]) if (table.type === "table") for (const row of table.rows) expect(row, pair.slug).toHaveLength(table.head.length);
  });
});

describe("numbers written in the text", () => {
  it("the Fit scale of each pair is the real one", () => {
    for (const pair of PDF_SIZE_PAIRS) if (pair.from) expect(pair.answer, pair.slug).toContain(percent(place(pair.from, pair.to).scale));
  });

  it("A3 to A4", () => {
    const { scale } = place("a3", "a4");
    expect((12 * scale).toFixed(1)).toBe("8.5");
    expect((8 * scale).toFixed(1)).toBe("5.7");
    expect(Math.round(20 * scale)).toBe(14);
    expect(Math.round(place("a4", "a3").scale * 100)).toBe(141);
    expect(percent(place("a3", "a4", "fill").scale)).toBe(percent(scale));
    // "Trim 210 mm" leaves half of a landscape A3 sheet, which is one A4 page.
    expect(Math.round(mm(SHEET_SIZES.a3.height) - 210)).toBe(Math.round(mm(SHEET_SIZES.a4.width)));
    for (const s of ["70.7%", "8.5 pt", "5.7 pt", "14 mm", "141%", "210 mm"]) expect(text("a3-to-a4-pdf")).toContain(s);
  });

  it("A4 to A5", () => {
    const { scale, y } = place("a4", "a5");
    expect(mm(y)).toBeLessThan(0.5);
    expect(mm(y).toFixed(1)).toBe("0.3");
    expect((12 * scale).toFixed(1)).toBe("8.5");
    expect(Math.round(10 * scale)).toBe(7);
    expect(Math.round(14 * scale)).toBe(10);
    expect(Math.round(place("a4", "a5", "fit", 10).scale * 100)).toBe(61);
    expect(mm(place("a4", "a5", "none").x).toFixed(1)).toBe("31.0");
    expect(mm(place("a4", "a5", "none").y).toFixed(1)).toBe("43.5");
    expect(Math.round(place("a5", "a4").scale * 100)).toBe(141);
    for (const s of ["0.3 mm", "8.5 pt", "about 7 pt", "about 10 pt", "61%", "31 mm", "43.5 mm", "141%"]) expect(text("a4-to-a5-pdf")).toContain(s);
  });

  it("Letter to A4", () => {
    const { scale, y } = place("letter", "a4");
    expect(mm(y).toFixed(1)).toBe("12.6");
    expect((12 * scale).toFixed(1)).toBe("11.7");
    expect(Math.round(25.4 * scale)).toBe(25);
    expect(Math.round(25.4 * scale + mm(y))).toBe(37);
    const fill = place("letter", "a4", "fill");
    expect(percent(fill.scale)).toBe("106.3%");
    expect(Math.ceil(mm(fill.x))).toBe(10);
    expect(mm(place("letter", "a4", "none").x).toFixed(1)).toBe("2.9");
    expect(Math.round(mm(SHEET_SIZES.letter.width - SHEET_SIZES.a4.width))).toBe(6);
    expect(Math.round(mm(SHEET_SIZES.letter.height - SHEET_SIZES.a4.height))).toBe(18);
    const legal = place("legal", "a4");
    expect(percent(legal.scale)).toBe("83.5%");
    expect(Math.round(mm(legal.x))).toBe(15);
    for (const s of ["12.6 mm", "11.7 pt", "about 25 mm", "about 37 mm", "106.3%", "almost 10 mm", "2.9 mm", "6 mm wider", "18 mm shorter", "83.5%", "about 15 mm"]) expect(text("letter-to-a4-pdf")).toContain(s);
  });

  it("A4 to Letter", () => {
    const { scale, x } = place("a4", "letter");
    expect(mm(x).toFixed(1)).toBe("9.2");
    expect((12 * scale).toFixed(1)).toBe("11.3");
    expect(Math.round(20 * scale + mm(x))).toBe(28);
    const fill = place("a4", "letter", "fill");
    expect(percent(fill.scale)).toBe("102.8%");
    expect(Math.round(mm(fill.y))).toBe(13);
    expect(mm(place("a4", "letter", "none").y).toFixed(1)).toBe("8.8");
    for (const s of ["9.2 mm", "11.3 pt", "28 mm", "102.8%", "about 13 mm", "8.8 mm"]) expect(text("a4-to-letter-pdf")).toContain(s);
  });
});
