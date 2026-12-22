import { describe, expect, it } from "vitest";
import { jsonToMarkdownTable, markdownCell, minifyJson } from "../src/json-to-markdown";

describe("jsonToMarkdownTable", () => {
  it("turns an array of objects into a table, with every key as a column and numbers right-aligned", () => {
    const result = jsonToMarkdownTable(JSON.stringify([{ name: "Ada", age: 36 }, { name: "Linus", city: "Helsinki", age: 54 }]));
    expect(result.markdown).toBe(["| name | age | city |", "| --- | ---: | --- |", "| Ada | 36 |  |", "| Linus | 54 | Helsinki |"].join("\n"));
    expect(result).toMatchObject({ rows: 2, columns: 3, path: "" });
  });

  it("flattens nested objects into dotted columns, or keeps them as JSON", () => {
    const json = JSON.stringify([{ id: 1, user: { name: "Ada", tags: ["a", "b"] } }]);
    expect(jsonToMarkdownTable(json).markdown.split("\n")[0]).toBe("| id | user.name | user.tags.0 | user.tags.1 |");
    expect(jsonToMarkdownTable(json, { flatten: false }).markdown.split("\n")[2]).toBe('| 1 | {"name":"Ada","tags":["a","b"]} |');
  });

  it("unwraps an object that holds one list of records, and says where it found it", () => {
    const result = jsonToMarkdownTable(JSON.stringify({ total: 2, data: [{ a: 1 }, { a: 2 }] }));
    expect(result.path).toBe("data");
    expect(result.rows).toBe(2);
  });

  it("writes a single object as Key and Value, and an array of arrays with its first row as the header", () => {
    expect(jsonToMarkdownTable('{"plan":"Team","seats":5}').markdown).toBe("| Key | Value |\n| --- | --- |\n| plan | Team |\n| seats | 5 |");
    expect(jsonToMarkdownTable('[["A","B"],[1,2],[3]]').markdown).toBe("| A | B |\n| ---: | ---: |\n| 1 | 2 |\n| 3 |  |");
    expect(jsonToMarkdownTable('[1,"two",null]').markdown).toBe("| Value |\n| --- |\n| 1 |\n| two |\n|  |");
  });

  it("escapes pipes, backslashes and line breaks inside cells", () => {
    expect(markdownCell("a|b\\c\nd")).toBe("a\\|b\\\\c<br>d");
    expect(markdownCell(true)).toBe("true");
  });

  it("explains invalid input", () => {
    expect(() => jsonToMarkdownTable("{oops")).toThrow(/not valid JSON/);
    expect(() => jsonToMarkdownTable("42")).toThrow(/array or object/);
    expect(() => jsonToMarkdownTable("[]")).toThrow(/empty/);
    expect(jsonToMarkdownTable("  ").markdown).toBe("");
  });

  it("takes more rows than a function can have arguments", () => {
    expect(jsonToMarkdownTable(JSON.stringify(Array.from({ length: 150_000 }, (_, i) => [i, "a"])))).toMatchObject({ rows: 149_999, columns: 2 });
  });

  it("minifies JSON for a fair token comparison", () => {
    expect(minifyJson('[ { "a" : 1 } ]')).toBe('[{"a":1}]');
    expect(minifyJson("nope")).toBeNull();
  });
});
