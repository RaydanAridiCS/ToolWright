import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildXlsxWorkbook } from "../src/pdf-to-excel";
import {
  EXPORT_DEFAULTS,
  exportSheet,
  fieldNames,
  previewSheet,
  sheetFileName,
  type SheetExportOptions,
} from "../src/sheet-export";
import {
  XlsxBook,
  checkIsXlsx,
  columnIndex,
  columnName,
  startsLikeFormula,
} from "../src/xlsx-reader";
import {
  formatIsoDate,
  formatNumber,
  formatSerial,
  readFormatCode,
} from "../src/xlsx-values";
import { attr, scanXml } from "../src/xml-scan";
import { MAIN, STYLES, workbook } from "./fixtures/xlsx";

const decode = (parts: Uint8Array[]) =>
  parts
    .map((part) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(part))
    .join("");

function convert(
  bytes: Uint8Array,
  options: Partial<SheetExportOptions> = {},
  sheet = 0,
) {
  const book = new XlsxBook(bytes);
  const facts = book.scan(sheet, () => {});
  const file = exportSheet(book, sheet, facts, {
    ...EXPORT_DEFAULTS,
    mark: false,
    ...options,
  });
  return { text: decode(file.parts), facts, file, book };
}

describe("scanXml", () => {
  it("reports tags, text, entities, CDATA and comments", () => {
    const seen: string[] = [];
    scanXml(
      '<?xml version="1.0"?><!-- a > b --><x:a n="1 > 0" m=\'q"\'>1 &lt; 2 &#233;&#x1F600;<b/><![CDATA[<raw> &amp;]]></x:a>',
      {
        open: (name, attrs) =>
          seen.push(
            `<${name} ${attr(attrs, "n") ?? ""} ${attr(attrs, "m") ?? ""}>`,
          ),
        close: (name) => seen.push(`</${name}>`),
        text: (text) => seen.push(text),
      },
    );
    expect(seen).toEqual([
      '<a 1 > 0 q">',
      "1 < 2 é😀",
      "<b  >",
      "</b>",
      "<raw> &amp;",
      "</a>",
    ]);
  });

  it("stops quietly on XML that is cut off", () => {
    for (const xml of [
      "",
      "<",
      "<a",
      '<a b="',
      "<!--",
      "<![CDATA[x",
      "text",
      "</",
    ])
      expect(() => scanXml(xml, {})).not.toThrow();
  });

  it("finds an attribute with any prefix, and not one that only ends the same", () => {
    expect(attr(' r:id="rId3"', "id")).toBe("rId3");
    expect(attr(' sheetid="4"', "id")).toBeUndefined();
    expect(attr(' a="x &amp; y"', "a")).toBe("x & y");
  });
});

describe("number formats and dates", () => {
  it.each([
    ["dd/mm/yyyy", { date: true }],
    ["mmm\\-yy", { date: true }],
    ["h:mm AM/PM", { time: true }],
    ["mm:ss", { time: true }],
    ["yyyy\\-mm\\-dd\\ hh:mm", { date: true, time: true }],
    ["[$-409]d\\ mmmm\\ yyyy;@", { date: true }],
    ["[hh]:mm:ss", { elapsed: true }],
    ["0000", { pad: 4 }],
    ["General", undefined],
    ["0.00", undefined],
    ["#,##0", undefined],
    ['0 "days"', undefined],
    ['"USD" #,##0.00', undefined],
    ["[Red]-0.0%", undefined],
    ["0", undefined],
    ["@", undefined],
  ])("reads the format %s", (code, expected) =>
    expect(readFormatCode(code)).toEqual(expected),
  );

  it.each([
    // The day numbers follow the 1900 system, with its 29 February 1900 that never was.
    ["1", "1900-01-01"],
    ["59", "1900-02-28"],
    ["60", "1900-02-29"],
    ["61", "1900-03-01"],
    ["25569", "1970-01-01"],
    ["36526", "2000-01-01"],
    ["45351", "2024-02-29"],
    ["2958465", "9999-12-31"],
  ])("turns day %s into %s", (raw, expected) =>
    expect(formatSerial(raw, { date: true }, false, "iso")).toBe(expected),
  );

  it("uses the 1904 system when the workbook says so", () => {
    expect(formatSerial("0", { date: true }, true, "iso")).toBe("1904-01-01");
    expect(formatSerial("24107", { date: true }, true, "iso")).toBe(
      "1970-01-01",
    );
  });

  it("writes times, lengths of time and other date styles", () => {
    expect(formatSerial("0.5", { time: true }, false, "iso")).toBe("12:00:00");
    expect(
      formatSerial("1.10416666666667", { elapsed: true }, false, "iso"),
    ).toBe("26:30:00");
    expect(
      formatSerial("45351.9999999", { date: true, time: true }, false, "iso"),
    ).toBe("2024-03-01 00:00:00");
    expect(formatSerial("45351", { date: true }, false, "dmy-slash")).toBe(
      "29/02/2024",
    );
    expect(formatSerial("45351", { date: true }, false, "mdy-slash")).toBe(
      "02/29/2024",
    );
    expect(formatSerial("45351", { date: true }, false, "dmy-dot")).toBe(
      "29.02.2024",
    );
    expect(formatSerial("45351", { date: true }, false, "serial")).toBeNull();
    expect(formatSerial("-1", { date: true }, false, "iso")).toBeNull();
    expect(formatSerial("2958466", { date: true }, false, "iso")).toBeNull();
    expect(formatIsoDate("2026-12-17T14:30:00.000Z", "dmy-dot")).toBe(
      "17.12.2026 14:30:00",
    );
    expect(formatIsoDate("2026-12-17", "iso")).toBe("2026-12-17");
    expect(formatIsoDate("soon", "iso")).toBe("soon");
  });

  it.each([
    ["42", "42"],
    ["0.30000000000000004", "0.3"],
    ["1234.5600000000001", "1234.56"],
    ["1.5E+3", "1500"],
    ["1.2345678901234567E+19", "12345678901234567000"],
    ["5.0000000000000001E-3", "0.005"],
    ["-1E-7", "-0.0000001"],
    ["12345678901234567", "12345678901234567"],
    ["3.0", "3"],
    ["0", "0"],
    ["1E+300", "1E+300"],
  ])("writes the number %s as %s", (raw, expected) =>
    expect(formatNumber(raw)).toBe(expected),
  );
});

describe("XlsxBook", () => {
  it("reads every kind of cell", () => {
    const { text, facts } = convert(
      workbook({
        strings:
          '<si><t>Café</t></si><si><r><rPr><b/></rPr><t xml:space="preserve">two </t></r><r><t>parts</t></r></si><si><t>漢字</t><rPh sb="0" eb="2"><t>かんじ</t></rPh></si><si><t>مرحبا</t></si><si><t>line_x000D_\nbreak</t></si>',
        styles: STYLES,
        sheets: [
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c></row>' +
            '<row r="2"><c r="A2" t="inlineStr"><is><t>say "hi", ok</t></is></c><c r="B2"><v>0.30000000000000004</v></c><c r="C2" t="b"><v>1</v></c><c r="D2" t="b"><v>0</v></c><c r="E2" t="e"><v>#DIV/0!</v></c></row>' +
            '<row r="3"><c r="A3" s="1"><v>45351</v></c><c r="B3" s="2"><v>45351.25</v></c><c r="C3" s="3"><v>0.75</v></c><c r="D3" s="4"><v>1.5</v></c><c r="E3" t="d"><v>2026-12-17T00:00:00</v></c></row>' +
            '<row r="4"><c r="A4" s="5"><v>123</v></c><c r="B4" s="6"><v>1234.5</v></c><c r="C4" s="7"><v>1</v></c><c r="D4"><f>1+1</f><v>2</v></c><c r="E4" t="str"><f>"a"&amp;"b"</f><v>ab</v></c></row>',
        ],
      }),
    );
    expect(text.split("\r\n")).toEqual([
      'Café,two parts,漢字,مرحبا,"line\nbreak"',
      '"say ""hi"", ok",0.3,TRUE,FALSE,#DIV/0!',
      "2024-02-29,2024-02-29 06:00:00,18:00:00,36:00:00,2026-12-17 00:00:00",
      "00123,1234.5,1900-01-01,2,ab",
      "",
    ]);
    expect(facts).toMatchObject({
      rows: 4,
      cols: 5,
      filledRows: 4,
      cells: 20,
      errors: 1,
      uncalculated: 0,
    });
  });

  it("uses the 1904 dates of older Mac files", () => {
    const { text } = convert(
      workbook({
        date1904: true,
        styles: STYLES,
        sheets: [
          '<row r="1"><c r="A1" s="1"><v>0</v></c><c r="B1" s="1"><v>43889</v></c></row>',
        ],
      }),
    );
    expect(text).toBe("1904-01-01,2024-02-29\r\n");
  });

  it("reports formulas without a saved value and leaves the cell empty", () => {
    const { text, facts } = convert(
      workbook({
        sheets: [
          '<row r="1"><c r="A1"><v>1</v></c><c r="B1"><f>A1*2</f></c><c r="C1"><f>A1*3</f><v></v></c><c r="D1"><v>4</v></c><c r="E1" t="str"><f>""</f><v></v></c></row>',
        ],
      }),
    );
    expect(text).toBe("1,,,4\r\n");
    expect(facts.uncalculated).toBe(2);
    expect(facts.uncalculatedAt).toEqual(["B1", "C1"]);
  });

  it("keeps long numbers and leading zeros as they are stored", () => {
    const { text, facts } = convert(
      workbook({
        sheets: [
          '<row r="1"><c r="A1" t="inlineStr"><is><t>00420</t></is></c><c r="B1"><v>1234567890123456</v></c><c r="C1" t="inlineStr"><is><t>4111111111111111222</t></is></c><c r="D1"><v>1.23456789012346E+18</v></c></row>',
        ],
      }),
    );
    expect(text).toBe(
      "00420,1234567890123456,4111111111111111222,1234567890123460000\r\n",
    );
    expect(facts.longNumbers).toBe(2);
  });

  it("puts the value of merged cells in the first one, and counts hidden rows and columns", () => {
    const sheet = `<worksheet ${MAIN}><cols><col min="2" max="3" hidden="1"/></cols><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Title</t></is></c><c r="B1"/><c r="C1"/></row><row r="2" hidden="1"><c r="C2"><v>3</v></c></row></sheetData><mergeCells count="1"><mergeCell ref="A1:C1"/></mergeCells></worksheet>`;
    const { text, facts } = convert(workbook({ sheets: [sheet] }));
    expect(text).toBe("Title,,\r\n,,3\r\n");
    expect(facts).toMatchObject({ merged: 1, hiddenRows: 1, hiddenCols: 2 });
  });

  it("lists the sheets in order, marks hidden ones and counts those without cells", () => {
    const bytes = workbook({
      sheets: [
        '<row r="1"><c r="A1"><v>1</v></c></row>',
        '<row r="1"><c r="A1"><v>2</v></c></row>',
      ],
      names: ["R&amp;D", "Old"],
      states: ["", "veryHidden"],
    });
    const book = new XlsxBook(bytes);
    expect(book.sheets).toEqual([
      { name: "R&D", hidden: false },
      { name: "Old", hidden: true },
    ]);
    expect(book.otherSheets).toBe(0);
    expect(convert(bytes, {}, 1).text).toBe("2\r\n");
  });

  it("reads cells and rows that do not say where they are", () => {
    expect(
      convert(
        workbook({
          sheets: [
            "<row><c><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>",
          ],
        }),
      ).text,
    ).toBe("1,2\r\n3,\r\n");
  });

  it("reads the workbooks that PDF to Excel writes", () => {
    const bytes = buildXlsxWorkbook([
      {
        name: "Table 1",
        rows: [
          ["Item", "Price"],
          ["Café", "12.50"],
          ["=1+1", "-3"],
        ],
      },
    ]);
    expect(convert(bytes).text).toBe("Item,Price\r\nCafé,12.5\r\n=1+1,-3\r\n");
  });

  it("gives an empty file for an empty sheet", () => {
    const { text, file, facts } = convert(workbook({ sheets: [""] }));
    expect([text, file.records, facts.cells]).toEqual(["", 0, 0]);
    expect(convert(workbook({ sheets: [""] }), { format: "json" }).text).toBe(
      "[]\n",
    );
  });
});

describe("exportSheet", () => {
  const gaps = workbook({
    sheets: [
      '<row r="2"><c r="A2" t="inlineStr"><is><t>name</t></is></c><c r="B2" t="inlineStr"><is><t>a;b|c</t></is></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>x\ty</t></is></c><c r="B4"><v>7</v></c></row>',
    ],
  });

  it("keeps or leaves out empty rows", () => {
    expect(convert(gaps).text).toBe(",\r\nname,a;b|c\r\n,\r\nx\ty,7\r\n");
    expect(convert(gaps, { skipEmptyRows: true }).text).toBe(
      "name,a;b|c\r\nx\ty,7\r\n",
    );
    expect(convert(gaps).file.records).toBe(4);
  });

  it("quotes a field only for the separator in use", () => {
    expect(convert(gaps, { separator: ";", skipEmptyRows: true }).text).toBe(
      'name;"a;b|c"\r\nx\ty;7\r\n',
    );
    expect(convert(gaps, { separator: "|", skipEmptyRows: true }).text).toBe(
      'name|"a;b|c"\r\nx\ty|7\r\n',
    );
    expect(convert(gaps, { format: "tsv", skipEmptyRows: true }).text).toBe(
      'name\ta;b|c\r\n"x\ty"\t7\r\n',
    );
  });

  it("puts the UTF-8 mark in front of CSV and TSV, and never in JSON", () => {
    expect([
      ...convert(gaps, { mark: true }).file.parts[0]!.slice(0, 3),
    ]).toEqual([0xef, 0xbb, 0xbf]);
    expect(convert(gaps, { mark: true, format: "json" }).text[0]).toBe("[");
  });

  it("writes JSON with names from the first row, or as lists", () => {
    const bytes = workbook({
      styles: STYLES,
      sheets: [
        '<row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c><c r="B1" t="inlineStr"><is><t>id</t></is></c><c r="D1" t="inlineStr"><is><t>__proto__</t></is></c></row><row r="2"><c r="A2"><v>1.5</v></c><c r="B2"><v>12345678901234567890</v></c><c r="C2" t="b"><v>1</v></c><c r="D2" s="1"><v>45351</v></c></row><row r="3"><c r="A3" s="5"><v>7</v></c></row>',
      ],
    });
    const named = convert(bytes, { format: "json" });
    expect(named.text).toContain(
      '{"id":1.5,"id_2":"12345678901234567890","column_C":true,"__proto__":"2024-02-29"}',
    );
    expect(named.text).toContain(
      '{"id":"00007","id_2":null,"column_C":null,"__proto__":null}',
    );
    expect(named.file.records).toBe(2);
    expect(
      JSON.parse(convert(bytes, { format: "json", names: false }).text),
    ).toEqual([
      ["id", "id", null, "__proto__"],
      [1.5, "12345678901234567890", true, "2024-02-29"],
      ["00007", null, null, null],
    ]);
  });

  it("marks texts that a spreadsheet would run as a formula, on request", () => {
    const texts = [
      '=HYPERLINK("https://example.com")',
      "+cmd",
      "-2+3",
      "@SUM(1)",
      "\t=1",
      "-5",
      "+1,5",
      "plain",
    ];
    const bytes = workbook({
      sheets: [
        `<row r="1">${texts.map((t) => `<c t="inlineStr"><is><t xml:space="preserve">${t.replace(/"/g, "&quot;")}</t></is></c>`).join("")}<c><v>-5</v></c></row>`,
      ],
    });
    const open = convert(bytes, { separator: "|" });
    expect(open.facts.risky).toBe(5);
    expect(open.text).not.toContain("'");
    expect(convert(bytes, { separator: "|", protect: true }).text).toBe(
      '"\'=HYPERLINK(""https://example.com"")"|\'+cmd|\'-2+3|\'@SUM(1)|\'\t=1|-5|+1,5|plain|-5\r\n',
    );
    expect(
      convert(bytes, { format: "json", names: false, protect: true }).text,
    ).not.toContain("'");
    expect(startsLikeFormula("- a list item")).toBe(true);
  });

  it("refuses a sheet that would be almost only empty fields", () => {
    const bytes = workbook({
      sheets: [
        '<row r="1"><c r="A1"><v>1</v></c></row><row r="1048576"><c r="XFD1048576"><v>2</v></c></row>',
      ],
    });
    expect(() => convert(bytes)).toThrow(
      /reaches to XFD1048576.*most of them empty.*Leave out the empty rows/,
    );
    expect(convert(bytes, { skipEmptyRows: true }).file.records).toBe(2);
  });

  it("shows the first rows as they will be written", () => {
    const book = new XlsxBook(gaps);
    const facts = book.scan(0, () => {});
    expect(previewSheet(book, 0, facts, EXPORT_DEFAULTS, 3)).toEqual({
      letters: ["A", "B"],
      rows: [
        { number: 1, fields: ["", ""] },
        { number: 2, fields: ["name", "a;b|c"] },
        { number: 3, fields: ["", ""] },
      ],
    });
    expect(
      previewSheet(
        book,
        0,
        facts,
        { ...EXPORT_DEFAULTS, skipEmptyRows: true },
        20,
        1,
      ),
    ).toEqual({
      letters: ["A"],
      rows: [
        { number: 2, fields: ["name"] },
        { number: 4, fields: ["x\ty"] },
      ],
    });
  });

  it("converts a large sheet quickly and completely", () => {
    const rows = 100_000;
    const parts: string[] = [];
    for (let r = 1; r <= rows; r++)
      parts.push(
        `<row r="${r}"><c r="A${r}"><v>${r}</v></c><c r="B${r}" t="s"><v>${r % 2}</v></c><c r="C${r}" s="1"><v>${40_000 + (r % 5000)}</v></c><c r="D${r}"><v>${r / 4}</v></c></row>`,
      );
    // Every row differs, as in a real sheet. A sheet of equal rows would look like a ZIP bomb.
    const { text, file, facts } = convert(
      workbook({
        sheets: [parts.join("")],
        strings: "<si><t>odd, even</t></si><si><t>b</t></si>",
        styles: STYLES,
      }),
    );
    expect([facts.rows, facts.cells, file.records]).toEqual([
      rows,
      rows * 4,
      rows,
    ]);
    expect(text.startsWith("1,b,2009-07-07,0.25\r\n")).toBe(true);
    expect(text.endsWith('100000,"odd, even",2009-07-06,25000\r\n')).toBe(true);
  }, 120_000);
});

describe("files that are refused", () => {
  const refuse = async (bytes: Uint8Array, name = "book.xlsx") => {
    await checkIsXlsx(name, bytes);
    return new XlsxBook(bytes).scan(0, () => {});
  };
  /** The container of old Office files: a header, a table of sectors and a list of names. */
  const ole = (names: string[]) => {
    const bytes = new Uint8Array(512 * 3);
    const view = new DataView(bytes.buffer);
    bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    view.setUint16(30, 9, true);
    view.setUint32(48, 1, true);
    bytes.fill(0xff, 76, 1024);
    view.setUint32(76, 0, true);
    view.setUint32(516, 0xfffffffe, true);
    ["Root Entry", ...names].forEach((name, n) => {
      const at = 1024 + n * 128;
      [...name].forEach((c, i) => view.setUint16(at + i * 2, c.charCodeAt(0), true));
      view.setUint16(at + 64, name.length * 2 + 2, true);
      bytes[at + 66] = n ? 2 : 5;
    });
    return bytes;
  };

  it("says what an old, a locked and a wrong file is", async () => {
    await expect(refuse(ole(["Workbook"]), "book.xls")).rejects.toThrow(
      /old Excel file \(\.xls\)/,
    );
    await expect(refuse(ole(["EncryptionInfo", "EncryptedPackage"]))).rejects.toThrow(
      /protected with a password/,
    );
    await expect(refuse(strToU8("%PDF-1.7\n1 0 obj"))).rejects.toThrow(
      /not an Excel workbook/,
    );
    await expect(refuse(strToU8("a,b\n1,2"))).rejects.toThrow(
      /not an Excel workbook/,
    );
    await expect(refuse(new Uint8Array(0))).rejects.toThrow(/empty/);
    await expect(
      refuse(zipSync({ "a.txt": strToU8("hello") })),
    ).rejects.toThrow(/no workbook/);
    await expect(
      checkIsXlsx("book.xlsx", workbook({ sheets: [""] })),
    ).resolves.toBeUndefined();
  });

  it("refuses a damaged file", async () => {
    const bytes = workbook({
      sheets: ['<row r="1"><c r="A1"><v>1</v></c></row>'],
    });
    await expect(refuse(bytes.slice(0, bytes.length - 60))).rejects.toThrow();
  });

  it("refuses a ZIP bomb", async () => {
    const bomb = workbook({ sheets: [" ".repeat(60 * 1024 * 1024)] });
    expect(bomb.length).toBeLessThan(200_000);
    await expect(refuse(bomb)).rejects.toThrow(
      /more than 100 times its size, as a ZIP bomb does/,
    );
  });

  it("does not trust the size that the archive states", async () => {
    const bomb = workbook({ sheets: [" ".repeat(60 * 1024 * 1024)] });
    // The list of contents and the part itself both claim 1,000 bytes.
    const view = new DataView(bomb.buffer);
    for (let i = 0; i < bomb.length - 46; i++) {
      const signature = view.getUint32(i, true);
      if (signature === 0x02014b50 && view.getUint32(i + 24, true) > 1e7) view.setUint32(i + 24, 1000, true);
      if (signature === 0x04034b50 && view.getUint32(i + 22, true) > 1e7) view.setUint32(i + 22, 1000, true);
    }
    await expect(refuse(bomb)).rejects.toThrow(/as a ZIP bomb does/);
  });

  it("names the limit when a sheet is simply too large", async () => {
    let seed = 1;
    const digits = Array.from({ length: 400_000 }, () => ((seed = (seed * 48271) % 2147483647) >>> 0).toString(36)).join("");
    const big = workbook({ sheets: [digits] });
    const view = new DataView(big.buffer);
    for (let i = 0; i < big.length - 46; i++) {
      if (view.getUint32(i, true) === 0x02014b50 && view.getUint32(i + 24, true) > 1e6) view.setUint32(i + 24, 129 * 1024 * 1024, true);
    }
    await expect(refuse(big)).rejects.toThrow(/larger than 128 MB when unpacked/);
  });

  it("refuses XML entities", async () => {
    await expect(
      refuse(
        workbook({
          sheets: [
            `<worksheet ${MAIN}><!DOCTYPE x [<!ENTITY a "b">]><sheetData/></worksheet>`,
          ],
        }),
      ),
    ).rejects.toThrow(/entities/);
  });

  it("copes with nonsense inside a sheet", () => {
    const { text } = convert(
      workbook({
        sheets: [
          '<row r="0"><c r="A1" t="s"><v>99</v></c><c r="ZZZZ1"><v>abc</v></c><c r="?" t="zz"><v>5</v></c></row><row r="-4"><c><v>1e999</v></c></row><row r="99999999"><c t="b"><v>maybe</v></c></row></broken>',
        ],
      }),
    );
    expect(text).toBe(",abc,5\r\n1e999,,\r\nFALSE,,\r\n");
  });
});

describe("small helpers", () => {
  it("converts column names both ways", () => {
    for (const [name, index] of [
      ["A", 0],
      ["Z", 25],
      ["AA", 26],
      ["XFD", 16383],
    ] as const) {
      expect(columnIndex(`${name}12`)).toBe(index);
      expect(columnName(index)).toBe(name);
    }
    expect([columnIndex("XFE1"), columnIndex("12"), columnIndex("")]).toEqual([
      -1, -1, -1,
    ]);
  });

  it("makes field names unique and file names usable", () => {
    expect(fieldNames(["a", "a", undefined, " ", "a_2"], 5)).toEqual([
      "a",
      "a_2",
      "column_C",
      "column_D",
      "a_2_2",
    ]);
    expect(sheetFileName("Q1/Q2: sales?", "csv")).toBe("Q1-Q2- sales-.csv");
    expect(sheetFileName("...", "json")).toBe("sheet.json");
  });
});
