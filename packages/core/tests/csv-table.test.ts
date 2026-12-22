import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { LEGACY_ENCODINGS, MAX_COLUMNS, columnNames, decodeCsv, detectSeparator, looksLikeHeader, readCsv, writeCsv, type Separator } from "../src/csv-table";

const rows = (text: string, separator: Separator = ",") => readCsv(text, { separator, header: false }).rows;

describe("readCsv", () => {
  it("keeps every value as text", () => {
    const table = readCsv("id,code,date,sum\n007,1-2,2026-01-02,1.50\n010,1e5,03/04/2026,+4");
    expect(table.columns).toEqual(["id", "code", "date", "sum"]);
    expect(table.rows).toEqual([["007", "1-2", "2026-01-02", "1.50"], ["010", "1e5", "03/04/2026", "+4"]]);
  });

  it("reads quotes, separators and line breaks inside a field, and knows the line of each row", () => {
    const table = readCsv('name,note\r\nAda,"one\r\ntwo, ""three"""\r\nLinus,x\r\n\r\nGrace,""\r\n');
    expect(table.rows).toEqual([["Ada", 'one\r\ntwo, "three"'], ["Linus", "x"], ["Grace", ""]]);
    expect(table.lines).toEqual([2, 4, 6]);
    expect(table.emptyLines).toBe(1);
    expect(table.problems).toEqual([]);
  });

  it("reads lines that end in different ways in one file", () => {
    const table = readCsv("a,b\n1,2\r\n3,4\r5,6");
    expect(table.rows).toEqual([["1", "2"], ["3", "4"], ["5", "6"]]);
    expect(table.lines).toEqual([2, 3, 4]);
  });

  it("keeps an empty field at the end of a line and of the file", () => {
    expect(rows("a,\nb,")).toEqual([["a", ""], ["b", ""]]);
    expect(rows(",")).toEqual([["", ""]]);
    expect(rows("")).toEqual([]);
    expect(rows('""')).toEqual([]);
  });

  it("reports rows with too few or too many fields, and rows with another separator", () => {
    const table = readCsv("a,b,c\n1,2,3\n1,2\n1,2,3,4\n1;2;3");
    expect(table.problems).toEqual([{ kind: "short", line: 3, fields: 2 }, { kind: "long", line: 4, fields: 4 }, { kind: "other-separator", line: 5 }]);
    expect(table.columns).toEqual(["a", "b", "c", "Column 4"]);
  });

  it("reports quotes that are wrong and keeps the text", () => {
    expect(readCsv('a,b\n"x"y,2\n3,4')).toMatchObject({ rows: [["xy", "2"], ["3", "4"]], problems: [{ kind: "stray-quote", line: 2 }] });
    expect(readCsv('a,b\n""y,2')).toMatchObject({ rows: [["y", "2"]], problems: [{ kind: "stray-quote", line: 2 }] });
    const open = readCsv('a,b\n1,"x\n3,4');
    expect(open.rows).toEqual([["1", "x\n3,4"]]);
    expect(open.problems).toEqual([{ kind: "open-quote", line: 2 }]);
    // A quote in the middle of a field is only a character: 5" pipe.
    expect(readCsv('a,b\n5" pipe,2')).toMatchObject({ rows: [['5" pipe', "2"]], problems: [] });
  });

  it("follows a first line such as sep=;", () => {
    const table = readCsv("sep=;\r\na;b\r\n1,5;2");
    expect(table).toMatchObject({ separator: ";", columns: ["a", "b"], rows: [["1,5", "2"]], lines: [3] });
  });

  it("refuses more columns than it can show", () => {
    expect(() => readCsv(`${"a,".repeat(MAX_COLUMNS)}b`, { separator: "," })).toThrow(/2,001 fields.*separator/);
  });

  it("gives the same rows as Papa Parse for random tables", () => {
    let seed = 11;
    const pick = (n: number) => (seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0) % n;
    const pieces = ["", "a", "007", " x ", "é", '"', ",", ";", "\t", "|", "\n", "\r\n", "long text", "1.0", "ab\"cd", "‏שלום"];
    for (let i = 0; i < 1500; i++) {
      const width = 2 + pick(4);
      const table = Array.from({ length: 1 + pick(6) }, () => Array.from({ length: width }, () => Array.from({ length: pick(4) }, () => pieces[pick(pieces.length)]).join("")));
      const separator = ([",", ";", "\t", "|"] as const)[pick(4)]!;
      const text = Papa.unparse(table, { delimiter: separator, newline: "\r\n" });
      expect(rows(text, separator), text).toEqual(table);
      expect(rows(writeCsv(table, separator), separator), text).toEqual(table);
      expect(Papa.parse<string[]>(writeCsv(table, separator).trimEnd(), { delimiter: separator, newline: "\r\n" }).data.length).toBe(table.length);
    }
  });

  it("reads a large and a hostile text in reasonable time", () => {
    const start = performance.now();
    expect(rows("a,b,c,d\n".repeat(200_000)).length).toBe(200_000);
    readCsv('"'.repeat(300_000));
    readCsv('"a"b,'.repeat(1000));
    readCsv('a,"\n'.repeat(100_000));
    columnNames(Array(MAX_COLUMNS).fill("same"), MAX_COLUMNS);
    expect(performance.now() - start).toBeLessThan(6000);
  });
});

describe("detectSeparator and looksLikeHeader", () => {
  it.each([["a,b\n1,2", ","], ["a;b\n1,5;2\n1,7;3", ";"], ["a\tb c\n1\t2, 3", "\t"], ["a|b\n1|2", "|"], ["one column\nno separator", ","], ['"x;y",b\n"1;2",3', ","]])("finds the separator of %j", (text, separator) => expect(detectSeparator(text)).toBe(separator));
  it("tells names from values", () => {
    expect(looksLikeHeader(["id", "Name", "E-mail"])).toBe(true);
    expect(looksLikeHeader(["id", "Name", ""])).toBe(true);
    for (const row of [["1", "Ada"], ["Ada", "ada@example.com"], ["a", "a"], ["2026-01-02", "x"], ["", ""], undefined]) expect(looksLikeHeader(row)).toBe(false);
  });
  it("gives every column a name of its own", () => {
    expect(columnNames(["a", "", "a", "a (2)", "a"], 6)).toEqual(["a", "Column 2", "a (2)", "a (2) (2)", "a (3)", "Column 6"]);
  });
});

describe("broken letters", () => {
  it("reports rows whose letters were saved in the wrong encoding", () => {
    const broken = ["RenÃ©", "itâ€™s", "Ø§Ù„Ø¹", "Ren\uFFFD", "MÃ¼ller"];
    const { problems } = readCsv(`name,note\n${broken.map((v) => `${v},x`).join("\n")}`);
    expect(problems).toEqual(broken.map((_, i) => ({ kind: "broken-letters", line: i + 2 })));
    expect(readCsv("prÃ©nom,b\n1,2").problems).toEqual([{ kind: "broken-letters", line: 1 }]);
  });
  it("leaves real letters alone", () => {
    expect(readCsv("name,note\nSÃO PAULO,«MAÇû\nÂngela,Ø 12 mm\nالعربية,€5â\n50 Â°,ù").problems).toEqual([]);
  });
});

describe("decodeCsv", () => {
  it("reads UTF-8, UTF-16 and Windows-1252", () => {
    expect(decodeCsv(new TextEncoder().encode("é,ع"))).toEqual({ text: "é,ع", encoding: "UTF-8" });
    expect(decodeCsv(Uint8Array.from([0xff, 0xfe, 0x61, 0, 0xe9, 0]))).toEqual({ text: "aé", encoding: "UTF-16" });
    expect(decodeCsv(Uint8Array.from([0x61, 0xe9, 0x80]))).toEqual({ text: "aé€", encoding: "Windows-1252" });
    // Another older encoding can be chosen. It changes nothing for a file that is UTF-8.
    expect(decodeCsv(Uint8Array.from([0xe3, 0xd1, 0xcd, 0xc8, 0xc7]), "Windows-1256")).toEqual({ text: "مرحبا", encoding: "Windows-1256" });
    expect(decodeCsv(new TextEncoder().encode("é"), "Windows-1256")).toEqual({ text: "é", encoding: "UTF-8" });
    for (const { value } of LEGACY_ENCODINGS) expect(decodeCsv(Uint8Array.from([0x61, 0xff, 0x62]), value).encoding).toBe(value);
  });
});

describe("writeCsv", () => {
  it("quotes only where it must, and keeps spaces at the ends", () => {
    expect(writeCsv([["a", "b c", " d", 'e"f', "g,h", "i;j"], [""]], ",")).toBe('a,b c," d","e""f","g,h",i;j\r\n""\r\n');
  });
});
