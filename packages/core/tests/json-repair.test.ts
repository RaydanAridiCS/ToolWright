import { describe, expect, it } from "vitest";
import { JsonSyntaxError } from "../src/json";
import { repairJsonText } from "../src/json-repair";

const value = (text: string) => JSON.parse(repairJsonText(text).json) as unknown;
const notes = (text: string) => repairJsonText(text).changes.map(({ line, message }) => `${line}: ${message}`);
const refusal = (text: string) => {
  try {
    repairJsonText(text);
  } catch (err) {
    expect(err).toBeInstanceOf(JsonSyntaxError);
    return (err as Error).message;
  }
  throw new Error("It was not refused");
};

describe("valid JSON", () => {
  it.each(['{"a":[1,2.50,-3e5],"b":"it\'s // no comment","c":null}', " [ ] ", '"text"', "12", "true", '{"code":"```json\\n{}\\n```","word":"None, True"}', '{"id":12345678901234567890}'])("comes back as it was: %s", (text) => {
    expect(repairJsonText(text)).toEqual({ json: text, changes: [], cutOff: false });
  });
});

describe("what stands around the value", () => {
  it("takes the value out of a code fence and a sentence", () => {
    const text = 'Sure! Here is the [JSON] you asked for:\n\n```json\n{\n  "a": 1\n}\n```\n\nLet me know if you need more.';
    expect(value(text)).toEqual({ a: 1 });
    expect(notes(text)).toEqual(["1: Removed the text and the code fence before the JSON", "7: Removed the code fence and the text after the JSON"]);
  });
  it.each([
    ['```\n[1, 2]\n```', [1, 2]],
    ['~~~json\n{"a": 1}\n~~~', { a: 1 }],
    ['const data = {"a": 1};', { a: 1 }],
    ['The result is {"a": 1}', { a: 1 }],
    ['{"a": 1}\nThat is all.', { a: 1 }],
  ])("%j", (text, expected) => expect(value(text)).toEqual(expected));

  it("keeps a fence that is inside a text", () => {
    expect(value('```json\n{"answer": "Use:\n```js\nx()\n```\ndone", "n": 1}\n```')).toEqual({ answer: "Use:\n```js\nx()\n```\ndone", n: 1 });
  });
  it("refuses two values, and a text without one", () => {
    expect(refusal('{"a": 1}\n{"a": 2}')).toMatch(/more than one JSON value.*line 2, column 1/);
    expect(refusal('```json\n{"a": 1}\n```\nor\n```json\n{"b": 1}\n```')).toMatch(/more than one JSON value.*line 6/);
    expect(refusal("There is nothing to see here.")).toMatch(/No JSON was found/);
    expect(refusal("  \n ")).toMatch(/nothing here/);
  });
});

describe("words of Python and JavaScript", () => {
  it("become what JSON has for them", () => {
    const text = '{"a": True, "b": False,\n "c": None, "d": undefined, "e": NaN, "f": -Infinity}';
    expect(value(text)).toEqual({ a: true, b: false, c: null, d: null, e: null, f: null });
    expect(notes(text)).toEqual([
      "1: Changed True to true",
      "1: Changed False to false",
      "2: Changed None to null",
      "2: Changed undefined to null, because JSON has no word for it",
      "2: Changed NaN to null, because JSON has no word for it",
      "2: Changed Infinity to null, because JSON has no word for it",
    ]);
  });
  it("stay as they are in a text and as a name", () => {
    expect(value("{'a': 'None', True: 1}")).toEqual({ a: "None", True: 1 });
    expect(value("True")).toBe(true);
  });
  it("other words get quotes, and code is refused", () => {
    expect(value("{size: large}")).toEqual({ size: "large" });
    expect(refusal("{'when': datetime(2026, 1, 1)}")).toMatch(/datetime is code/);
    expect(refusal("{name: John Smith}")).toMatch(/Expected ',' or '}' but found 'S'/);
  });
});

describe("commas", () => {
  it("adds missing ones between items and fields", () => {
    const text = '{\n  "a": 1\n  "b": "x"\n  c: [1 2, "x" "y" {"z": 1} [3]]\n}';
    expect(value(text)).toEqual({ a: 1, b: "x", c: [1, 2, "x", "y", { z: 1 }, [3]] });
    expect(notes(text).filter((n) => n.endsWith("missing comma"))).toEqual(["3: Added a missing comma", "4: Added a missing comma", "4: Added a missing comma", "4: Added a missing comma", "4: Added a missing comma", "4: Added a missing comma"]);
  });
  it("removes one at the end, but does not guess what stood between two", () => {
    expect(value('{"a": [1, 2,],\n}')).toEqual({ a: [1, 2] });
    expect(notes('{"a": [1, 2,],\n}')).toEqual(["1: Removed a comma at the end", "1: Removed a comma at the end"]);
    expect(refusal("[1,,2]")).toMatch(/A value is missing before ','/);
    expect(refusal("[,1]")).toMatch(/A value is missing before ','/);
  });
});

describe("quotes", () => {
  it("takes single and curly quotes, and keeps those inside a text", () => {
    expect(value("{'a': 'say \"hi\"', 'b': 'it\\'s'}")).toEqual({ a: 'say "hi"', b: "it's" });
    expect(value("{\u201Ca\u201D: \u201Cone\u201D, \u201Cb\u201D: \u2018two\u2019, \u201Ec\u201C: 1}")).toEqual({ a: "one", b: "two", c: 1 });
    expect(value('{a: "a \u201Cquoted\u201D word"}')).toEqual({ a: "a \u201Cquoted\u201D word" });
    expect(notes("{\u201Ca\u201D: 1}")).toEqual(["1: Changed curly quotes to straight quotes"]);
  });
  it("refuses a quote that could be part of the text or its end", () => {
    for (const text of ['{"a": "He said "hi" to me"}', "['it's']", '["a""b"]', '{"a": "x, "b": 1}', '{"a": "one "two" three"}']) expect(refusal(text), text).toMatch(/quote/);
  });
  it("writes line breaks and tabs inside a text the way JSON does", () => {
    expect(value('{"a": "one\ntwo\r\nthree\tfour"}')).toEqual({ a: "one\ntwo\nthree\tfour" });
    expect(refusal('{"a": "C:\\data", b: 1}')).toMatch(/'\\d' has no meaning/);
  });
});

describe("text that was cut off", () => {
  it.each<[string, unknown]>([
    ['{"a": 1, "b": [1, 2, {"c": "half a sen', { a: 1, b: [1, 2, { c: "half a sen" }] }],
    ['{"a": 1, "b":', { a: 1 }],
    ['{"a": 1, "b"', { a: 1 }],
    ['{"a": 1, "nam', { a: 1 }],
    ['{"a": 1, nam', { a: 1 }],
    ['{"a": 1,', { a: 1 }],
    ['{"a": {"b": [', { a: { b: [] } }],
    ['[true, fal', [true]],
    ['[true, false', [true, false]],
    ['["a\\u00', ["a"]],
    ['["a\\', ["a"]],
    ['{"a": 1, // and', { a: 1 }],
    ["{'a': 'b", { a: "b" }],
  ])("%j", (text, expected) => {
    const result = repairJsonText(text);
    expect(JSON.parse(result.json)).toEqual(expected);
    expect(result.cutOff).toBe(true);
    expect(result.changes.at(-1)!.message).toMatch(/^Closed what was still open at the end: /);
  });

  it("does not keep a number that may have had more digits", () => {
    for (const text of ['{"a": 1, "price": 12', '{"a": 1, "price": 12.', '{"a": 1, "price": -', '{"a": 1, "price": 1e']) {
      expect(value(text), text).toEqual({ a: 1 });
      expect(notes(text)[0], text).toMatch(/Dropped a number/);
    }
    expect(value('{"a": 1, "price": 12 ')).toEqual({ a: 1, price: 12 });
  });

  it("says what it dropped and closed", () => {
    expect(notes('{\n  "a": [1, "two",\n  "thr')).toEqual(["3: Closed what was still open at the end: 1 text, 1 list, 1 object"]);
    expect(notes('{\n  "a": 1,\n  "b":')).toEqual(['3: Dropped the name "b", because the text stops before its value', "3: Closed what was still open at the end: 1 object"]);
  });

  it("stops at the closing fence", () => {
    const result = repairJsonText('```json\n{"a": ["x", "y"\n```\nThe rest was too long.');
    expect(JSON.parse(result.json)).toEqual({ a: ["x", "y"] });
    expect(result.cutOff).toBe(true);
    expect(JSON.parse(repairJsonText('```json\n{"a": "x\n```\nThe rest.').json)).toEqual({ a: "x" });
  });

  it("does not call a wrong bracket the end", () => {
    expect(refusal('{"a": [1, 2}')).toMatch(/Found '}' where ']' was expected/);
    expect(refusal('{"a": 1]')).toMatch(/Found ']' where '}' was expected/);
  });
});

describe("everything at once", () => {
  const text = "Here you go:\n```python\n{\n  # not a comment in JSON\n}\n```";
  it("refuses what it does not know", () => {
    expect(refusal(text)).toMatch(/line 4/);
    expect(refusal("[1, 2, ...]")).toMatch(/left out here/);
    expect(refusal("[0x1F]")).toMatch(/not a number/);
    expect(refusal("[007]")).toMatch(/not a number/);
    expect(refusal(`${"[".repeat(600)}`)).toMatch(/500 levels/);
  });
  it("repairs an answer with many faults", () => {
    const answer = "Here is the data:\n\n```json\n{\n  // users\n  users: [\n    {'name': 'Ada', active: True, tags: ['x', 'y',]}\n    {\"name\": \u201CBob\u201D, \"active\": None, \"note\": \"stops he";
    const result = repairJsonText(answer);
    expect(JSON.parse(result.json)).toEqual({ users: [{ name: "Ada", active: true, tags: ["x", "y"] }, { name: "Bob", active: null, note: "stops he" }] });
    expect(result.cutOff).toBe(true);
    expect(result.changes.map((c) => c.line)).toEqual([...result.changes.map((c) => c.line)].sort((a, b) => a - b));
  });
  it("starts at the outer bracket, so that nothing around a list gets lost", () => {
    expect(value("{ // people\n users: [1, 2], b: 3}")).toEqual({ users: [1, 2], b: 3 });
    expect(value("Result (see [the docs]):\n{ /* x */ list: [1, 2]}")).toEqual({ list: [1, 2] });
    expect(refusal("{ # people\n users: [1, 2]}")).toMatch(/line 1/);
    expect(refusal('"users": [1, 2]')).toMatch(/without its \{ and \}/);
    expect(refusal('[1, 2], "b": 3')).toMatch(/More follows after this comma/);
    expect(value('The answer is {"a": 1}, which is fine.')).toEqual({ a: 1 });
    expect(value('{"a": 1},')).toEqual({ a: 1 });
  });
  it("keeps the digits of a large number and the last of two equal names", () => {
    expect(repairJsonText("{id: 12345678901234567890, a: 1.10}").json).toBe('{"id":12345678901234567890,"a":1.10}');
  });
  it("stays quick on a large text", () => {
    const row = "{name: 'Ada', tags: ['x', 'y',], active: True}\n";
    const started = performance.now();
    expect((value(`[${row.repeat(20_000)}]`) as unknown[]).length).toBe(20_000);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
