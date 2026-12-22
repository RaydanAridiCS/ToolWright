import { describe, expect, it } from "vitest";
import { cleanTable, columnFacts, compareValues, numberStyle, problemLines, queryRows, readNumber, sortRows, tableRows, type TableQuery } from "../src/csv-clean";
import { readCsv, writeCsv } from "../src/csv-table";

const ALL: TableQuery = { search: "", searchIn: [], filters: [], sort: null };
const point = () => "point" as const;
const column = (values: string[]) => values.map((v) => [v]);
const sorted = (values: string[], descending = false, style: "point" | "comma" = "point") => sortRows(column(values), values.map((_, i) => i), 0, descending, style).map((i) => values[i]);

describe("cleanTable", () => {
  const table = readCsv('id,name,note\n007, Ada ,\n,,\n007,Ada,\n012,"Linus\n",\n012,Linus,\n', { header: true });

  it("does nothing without steps", () => {
    const { rows, lines, columns } = cleanTable(table, []);
    expect(rows).toEqual(table.rows);
    expect(lines).toEqual([2, 3, 4, 5, 7]);
    expect(columns).toEqual([0, 1, 2]);
  });

  it("does each step in order and counts the rows that it changed", () => {
    const steps = [{ type: "duplicates", columns: [] }, { type: "trim" }, { type: "empty-rows" }, { type: "duplicates", columns: [] }, { type: "empty-columns" }] as const;
    const { rows, lines, columns, results } = cleanTable(table, steps);
    expect(results).toEqual([
      { type: "duplicates", rows: 0, columns: [] },
      { type: "trim", rows: 2, columns: [] },
      { type: "empty-rows", rows: 1, columns: [] },
      { type: "duplicates", rows: 2, columns: [] },
      { type: "empty-columns", rows: 0, columns: [2] },
    ]);
    expect(rows).toEqual([["007", "Ada", ""], ["012", "Linus", ""]]);
    expect(lines).toEqual([2, 5]);
    expect(columns).toEqual([0, 1]);
  });

  it("leaves the first table as it was, so that a step can be undone", () => {
    const copy = structuredClone(table);
    cleanTable(table, [{ type: "trim" }, { type: "duplicates", columns: [0] }, { type: "empty-columns" }]);
    expect(table).toEqual(copy);
  });

  it("finds duplicates by chosen columns and keeps the first row", () => {
    const { rows, results } = cleanTable(readCsv("id,v\n1,a\n1,b\n2,a", { header: true }), [{ type: "duplicates", columns: [0] }]);
    expect(rows).toEqual([["1", "a"], ["2", "a"]]);
    expect(results[0]?.rows).toBe(1);
  });

  it("does not mix up values that look alike when they are joined", () => {
    const rows = [["ab", "c"], ["a", "bc"], ["1:a", ""], ["", "1:a"], ["7"], ["7", ""]];
    const { rows: left } = cleanTable({ header: null, columns: ["x", "y"], rows, lines: [1, 2, 3, 4, 5, 6] }, [{ type: "duplicates", columns: [] }]);
    // A row that is one field short is the same as a row with an empty field.
    expect(left).toEqual(rows.slice(0, 5));
  });

  it("takes spaces from the names too, and counts that row", () => {
    const { header, results } = cleanTable(readCsv(" id ,v\n1,2", { header: true }), [{ type: "trim" }]);
    expect(header).toEqual(["id", "v"]);
    expect(results[0]?.rows).toBe(1);
  });

  it("treats 007 and 7 as different values", () => {
    expect(cleanTable(readCsv("a,b\n007,x\n7,x", { header: true }), [{ type: "duplicates", columns: [] }]).results[0]?.rows).toBe(0);
  });
});

describe("tableRows", () => {
  it("writes the shown rows and columns with the names of the file, and no names that the file does not have", () => {
    const table = readCsv("a, a,\n1,2,3\n4", { header: true });
    expect(table.columns).toEqual(["a", "a (2)", "Column 3"]);
    expect(writeCsv(tableRows(table, [1, 0], [2, 1, 0]), ";")).toBe(';" a";a\r\n;;4\r\n3;2;1\r\n');
    expect(writeCsv(tableRows(readCsv("1,2\n3,4", { header: false }), [0, 1], [0]), ",")).toBe("1\r\n3\r\n");
  });
});

describe("numbers in a column", () => {
  it("reads both ways of writing numbers and nothing else", () => {
    expect(["1,234.5", "-3", "+07", "1e3", "12.5"].map((v) => readNumber(v, "point"))).toEqual([1234.5, -3, 7, 1000, 12.5]);
    expect(["1.234,5", "12,5", "-3"].map((v) => readNumber(v, "comma"))).toEqual([1234.5, 12.5, -3]);
    for (const text of ["", "1-2", "12,34.5", "1.2.3", "0x10", "12 kg", "2026-01-31", "Infinity", "."]) expect(readNumber(text, "point")).toBeNaN();
  });

  it("finds the style that fits the column", () => {
    expect(numberStyle(column(["1,5", "2,25", "n/a"]), 0, ",")).toBe("comma");
    expect(numberStyle(column(["1.5", "2.25"]), 0, ";")).toBe("point");
    expect(numberStyle(column(["1,234", "1,234.5"]), 0, ";")).toBe("point");
    // Both read "1,234". The separator of the file decides.
    expect(numberStyle(column(["1,234"]), 0, ";")).toBe("comma");
    expect(numberStyle(column(["1,234"]), 0, ",")).toBe("point");
  });
});

describe("sortRows", () => {
  it("puts numbers by size first, then texts, then empty values", () => {
    expect(sorted(["b", "10", "", "9", "007", "a", "-1"])).toEqual(["-1", "007", "9", "10", "a", "b", ""]);
    expect(sorted(["b", "10", "", "9", "007", "a", "-1"], true)).toEqual(["b", "a", "10", "9", "007", "-1", ""]);
    expect(sorted(["1,5", "12,25", "2"], false, "comma")).toEqual(["1,5", "2", "12,25"]);
  });
  it("orders texts as people read them, and dates that start with the year", () => {
    expect(sorted(["item 10", "Zebra", "item 2", "étage", "eta", "2026-01-02", "2025-12-31"])).toEqual(["2025-12-31", "2026-01-02", "eta", "étage", "item 2", "item 10", "Zebra"]);
  });
  it("keeps rows with equal values in their order, both ways", () => {
    const rows = [["b", "1"], ["a", "2"], ["b", "3"], ["a", "4"], ["1", "5"], ["1.0", "6"]];
    const order = rows.map((_, i) => i);
    expect(sortRows(rows, order, 0, false, "point").map((i) => rows[i]?.[1])).toEqual(["5", "6", "2", "4", "1", "3"]);
    expect(sortRows(rows, order, 0, true, "point").map((i) => rows[i]?.[1])).toEqual(["1", "3", "2", "4", "5", "6"]);
  });
  it("agrees with a plain sort by compareValues on random columns", () => {
    let seed = 5;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pool = ["", " ", "1", "01", "2.5", "1,000", "a", "A", "á", "b 2", "b 10", "2026-01-01", "-4", "x\ny", "é", "z"];
    for (let round = 0; round < 300; round++) {
      const values = Array.from({ length: 1 + random(40) }, () => pool[random(pool.length)] as string);
      const expected = values.map((v, i) => ({ v, i })).sort((a, b) => compareValues(a.v, b.v, "point") || a.i - b.i);
      expect(sortRows(column(values), values.map((_, i) => i), 0, false, "point")).toEqual(expected.map((e) => e.i));
    }
  });
});

describe("queryRows", () => {
  const table = readCsv("id,name,age\n007,Ada,36\n012,Linus,9\n015,Grace,\n021,ada b,n/a", { header: true });
  const ids = (query: Partial<TableQuery>) => queryRows(table, { ...ALL, ...query }, point).map((i) => table.rows[i]?.[0]);
  const filter = (test: TableQuery["filters"][number]["test"], value = "", at = 1) => ids({ filters: [{ column: at, test, value }] });

  it("searches in the given columns without regard to case", () => {
    expect(ids({ search: "ADA", searchIn: [0, 1, 2] })).toEqual(["007", "021"]);
    expect(ids({ search: "ada", searchIn: [0, 2] })).toEqual([]);
  });
  it("filters by column", () => {
    expect(filter("contains", "ada")).toEqual(["007", "021"]);
    expect(filter("lacks", "ada")).toEqual(["012", "015"]);
    expect(filter("is", "ada")).toEqual(["007"]);
    expect(filter("is-not", "ada")).toEqual(["012", "015", "021"]);
    expect(filter("empty", "", 2)).toEqual(["015"]);
    expect(filter("filled", "", 2)).toEqual(["007", "012", "021"]);
    // By size and not by letter, and the text "n/a" is neither more nor less than a number.
    expect(filter("more", "10", 2)).toEqual(["007"]);
    expect(filter("less", "10", 2)).toEqual(["012"]);
  });
  it("lets every row through while a filter has no value, and needs all filters to fit", () => {
    expect(filter("contains", " ")).toHaveLength(4);
    expect(ids({ filters: [{ column: 1, test: "contains", value: "a" }, { column: 2, test: "more", value: "20" }] })).toEqual(["007"]);
  });
  it("compares dates that start with the year as texts", () => {
    const dates = readCsv("d,x\n2025-12-31,1\n2026-02-01,2\n7,3", { header: true });
    expect(queryRows(dates, { ...ALL, filters: [{ column: 0, test: "more", value: "2026-01-01" }] }, point)).toEqual([1]);
  });
  it("shows only rows with a problem, also when the problem is on a later line of the row", () => {
    const broken = readCsv('a,b\n1,2\n"x\ny","z"q\n3\n4,5', { header: true });
    expect(broken.problems.map((p) => p.line)).toEqual([4, 5]);
    const onlyLines = problemLines(broken);
    expect([...onlyLines]).toEqual([3, 5]);
    expect(queryRows(broken, { ...ALL, onlyLines }, point)).toEqual([1, 2]);
  });
});

describe("columnFacts", () => {
  it("counts, and names the smallest and the largest value", () => {
    const rows = column(["9", "10", "", "9", " ", "007"]);
    expect(columnFacts(rows, [0, 1, 2, 3, 4, 5], 0, "point")).toEqual({ filled: 4, empty: 2, distinct: 3, smallest: "007", largest: "10" });
    expect(columnFacts(rows, [2], 0, "point")).toEqual({ filled: 0, empty: 1, distinct: 0, smallest: null, largest: null });
    expect(columnFacts(rows, [0, 3], 0, "point")).toMatchObject({ filled: 2, distinct: 1, smallest: "9", largest: "9" });
  });
});

describe("a large file", () => {
  it("cleans, sorts and writes 100,000 rows, and leading zeros survive", () => {
    const text = `id;name;sum\r\n${Array.from({ length: 100_000 }, (_, i) => `${String((i * 7919) % 100_000).padStart(6, "0")};Name ${i % 5000};${i % 100},5`).join("\r\n")}\r\n`;
    const start = performance.now();
    const table = readCsv(text);
    expect(writeCsv([table.columns, ...table.rows], ";")).toBe(text);
    const cleaned = cleanTable(table, [{ type: "trim" }, { type: "duplicates", columns: [] }, { type: "empty-rows" }, { type: "empty-columns" }]);
    expect(cleaned.results.every((r) => r.rows === 0 && r.columns.length === 0)).toBe(true);
    const order = queryRows(cleaned, { ...ALL, sort: { column: 0, descending: false } }, (c) => numberStyle(cleaned.rows, c, table.separator));
    expect([order[0], order.at(-1)].map((i) => cleaned.rows[i as number]?.[0])).toEqual(["000000", "099999"]);
    expect(columnFacts(cleaned.rows, order, 2, "comma")).toMatchObject({ distinct: 100, smallest: "0,5", largest: "99,5" });
    expect(performance.now() - start).toBeLessThan(8000);
  });
});
