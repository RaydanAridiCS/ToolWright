import { describe, expect, it } from "vitest";
import { columnWidth, oneLine, visibleRows } from "../src/shared/data-table";

describe("visibleRows", () => {
  it("draws the rows on screen and a few around them", () => {
    expect(visibleRows(10_000, 0, 480)).toEqual({ from: 0, to: 17, before: 0, after: 399_320 });
    expect(visibleRows(10_000, 4000, 480)).toEqual({ from: 95, to: 117, before: 3800, after: 395_320 });
  });
  it("draws every row of a short table, and nothing for an empty one", () => {
    expect(visibleRows(3, 0, 480)).toEqual({ from: 0, to: 3, before: 0, after: 0 });
    expect(visibleRows(0, 0, 480)).toEqual({ from: 0, to: 0, before: 0, after: 0 });
  });
  it("reaches the first and the last of a million rows without a box that browsers cannot draw", () => {
    const rows = 1_000_000;
    let last = -1;
    for (let top = 0; top <= 12_000_100; top += 9973) {
      const { from, to, before, after } = visibleRows(rows, top, 480);
      expect(before + after + (to - from) * 40).toBeLessThanOrEqual(12_000_001);
      expect(before).toBeGreaterThanOrEqual(0);
      expect(from).toBeGreaterThanOrEqual(last);
      last = from;
      // The rows cover the part that is on screen.
      const seen = Math.min(top, 12_000_000 - 480);
      expect(before).toBeLessThanOrEqual(seen + 1);
      expect(before + (to - from) * 40).toBeGreaterThanOrEqual(seen + 479);
    }
    expect(visibleRows(rows, 0, 480).from).toBe(0);
    expect(visibleRows(rows, 12_000_000, 480).to).toBe(rows);
  });
});

describe("columnWidth and oneLine", () => {
  it("keeps a column between its limits", () => {
    expect(columnWidth("id", ["1"])).toBe(72);
    expect(columnWidth("note", ["x".repeat(500)])).toBe(320);
  });
  it("shows line breaks as a sign and cuts long values", () => {
    expect(oneLine("a\r\nb\nc")).toBe("a ↵ b ↵ c");
    expect(oneLine("x".repeat(1000)).length).toBe(301);
  });
});
