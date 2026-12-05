import { describe, expect, it } from "vitest";
import { emptyGrid, formatMarkdownTable, parseMarkdownTable, parsePastedCells, type TableGrid } from "../src/markdown-table";

const GRID: TableGrid = {
  header: ["Plan", "Seats", "Note"],
  rows: [["Free", "1", "Try it"], ["Team", "25", "a|b"]],
  align: ["left", "right", "center"],
};

describe("markdown tables", () => {
  it("writes a compact table with alignment markers and escaped pipes", () => {
    expect(formatMarkdownTable(GRID)).toBe(["| Plan | Seats | Note |", "| :-- | --: | :-: |", "| Free | 1 | Try it |", "| Team | 25 | a\\|b |"].join("\n"));
  });

  it("lines the columns up with spaces when asked", () => {
    expect(formatMarkdownTable(GRID, { pad: true })).toBe([
      "| Plan | Seats |  Note  |",
      "| :--- | ----: | :----: |",
      "| Free |     1 | Try it |",
      "| Team |    25 |  a\\|b  |",
    ].join("\n"));
  });

  it("reads a table back, with alignment, escaped pipes and line breaks", () => {
    const text = "Intro text\n\n| Plan | Seats | Note |\n|:--|--:|:-:|\n| Free | 1 | one<br>two |\n| Team | 25 | a\\|b |\n\nAfter";
    expect(parseMarkdownTable(text)).toEqual({ header: ["Plan", "Seats", "Note"], rows: [["Free", "1", "one\ntwo"], ["Team", "25", "a|b"]], align: ["left", "right", "center"] });
    expect(parseMarkdownTable(formatMarkdownTable(GRID, { pad: true }))).toEqual(GRID);
  });

  it("explains when there is no table, and makes an empty grid", () => {
    expect(() => parseMarkdownTable("just text")).toThrow(/No Markdown table/);
    expect(emptyGrid(2, 2)).toEqual({ header: ["Column 1", "Column 2"], rows: [["", ""], ["", ""]], align: ["none", "none"] });
    expect(formatMarkdownTable(emptyGrid(1, 2))).toBe("| Column 1 | Column 2 |\n| --- | --- |\n|  |  |");
  });

  it("reads cells pasted from a spreadsheet", () => {
    expect(parsePastedCells("a\tb\r\nc\td\r\n")).toEqual([["a", "b"], ["c", "d"]]);
    expect(parsePastedCells("one value")).toBeNull();
  });
});
