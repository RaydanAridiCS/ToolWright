import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PDFContentStream, PDFContext, PDFName, PDFRawStream, popGraphicsState, pushGraphicsState } from "pdf-lib";
import { decodeStream, filtersOf, latin1, readToken, toBytes, unescapeName, unpredict, type Token } from "../src/pdf-content";

const context = PDFContext.create();
const dict = (entries: Record<string, unknown>) => context.obj(entries as Record<string, never>);
const stream = (filter: string | string[] | undefined, bytes: number[] | Uint8Array, parms?: Record<string, unknown>) =>
  PDFRawStream.of(dict({ ...(filter === undefined ? {} : { Filter: filter }), ...(parms ? { DecodeParms: parms } : {}) }), Uint8Array.from(bytes));
const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

describe("filtersOf", () => {
  it("reads one name, a list of names and their parameters, and spells out the short names", () => {
    expect(filtersOf(dict({}))).toEqual({ names: [], parms: [] });
    expect(filtersOf(dict({ Filter: "FlateDecode" })).names).toEqual(["FlateDecode"]);
    const many = filtersOf(dict({ Filter: ["AHx", "Fl", "DCT"], DecodeParms: [null, { Predictor: 12 }, null] }));
    expect(many.names).toEqual(["ASCIIHexDecode", "FlateDecode", "DCTDecode"]);
    expect(many.parms[1]?.has(PDFName.of("Predictor"))).toBe(true);
    expect(many.parms[0]).toBeUndefined();
    expect(filtersOf(dict({ Filter: "Fl", DecodeParms: { Columns: 4 } })).parms).toHaveLength(1);
  });

  it("maps every short name in the PDF specification to its long name", () => {
    const short = ["AHx", "A85", "LZW", "Fl", "RL", "CCF", "DCT"];
    expect(filtersOf(dict({ Filter: short })).names).toEqual(["ASCIIHexDecode", "ASCII85Decode", "LZWDecode", "FlateDecode", "RunLengthDecode", "CCITTFaxDecode", "DCTDecode"]);
  });
});

describe("unpredict", () => {
  const parms = (extra: Record<string, number>) => dict({ Columns: 4, ...extra });

  it("leaves data alone when there is no predictor or it is 1", () => {
    const data = Uint8Array.of(1, 2, 3);
    expect(unpredict(data, undefined)).toBe(data);
    expect(unpredict(data, parms({ Predictor: 1 }))).toBe(data);
  });

  it("undoes each PNG row filter, worked out by hand", () => {
    // Rows of four one-byte pixels. Each row starts with its filter type: 0 None, 1 Sub, 2 Up, 3 Average, 4 Paeth.
    const filtered = Uint8Array.of(
      0, 10, 20, 30, 40, //          None:    10 20 30 40
      1, 5, 5, 5, 5, //              Sub:     5 10 15 20
      2, 1, 1, 1, 1, //              Up:      6 11 16 21
      3, 0, 0, 0, 0, //              Average: 3 7 11 16   (0 + floor((left + up) / 2))
      4, 1, 1, 1, 1, //              Paeth:   4 8 12 17   (the pixel above is always the nearest guess)
    );
    expect(Array.from(unpredict(filtered, parms({ Predictor: 15 })))).toEqual([10, 20, 30, 40, 5, 10, 15, 20, 6, 11, 16, 21, 3, 7, 11, 16, 4, 8, 12, 17]);
  });

  it("uses the left pixel for Paeth when nothing is above it", () => {
    expect(Array.from(unpredict(Uint8Array.of(4, 3, 2, 1, 0), parms({ Predictor: 14 })))).toEqual([3, 5, 6, 6]);
  });

  it("steps by whole pixels when a pixel is more than one byte", () => {
    // Three colour bytes per pixel, two pixels, Sub filter: the second pixel adds the first, byte for byte.
    const out = unpredict(Uint8Array.of(1, 10, 20, 30, 1, 2, 3), dict({ Predictor: 11, Colors: 3, Columns: 2 }));
    expect(Array.from(out)).toEqual([10, 20, 30, 11, 22, 33]);
  });

  it("undoes the TIFF predictor on 8-bit data, and leaves other depths as they are", () => {
    expect(Array.from(unpredict(Uint8Array.of(1, 1, 1, 5, 0, 0), dict({ Predictor: 2, Columns: 3 })))).toEqual([1, 2, 3, 5, 5, 5]);
    expect(Array.from(unpredict(Uint8Array.of(10, 20, 30, 1, 2, 3), dict({ Predictor: 2, Colors: 3, Columns: 2 })))).toEqual([10, 20, 30, 11, 22, 33]);
    const sixteen = Uint8Array.of(1, 2, 3, 4);
    expect(unpredict(sixteen, dict({ Predictor: 2, BitsPerComponent: 16, Columns: 2 }))).toBe(sixteen);
  });

  it("wraps around at 256 and ignores a trailing partial row", () => {
    expect(Array.from(unpredict(Uint8Array.of(1, 200, 100, 0, 0, 9, 9), parms({ Predictor: 11 })))).toEqual([200, 44, 44, 44]);
  });
});

describe("decodeStream", () => {
  it("returns a stream with no filter as it is", () => {
    expect(Array.from(decodeStream(stream(undefined, [1, 2, 3])) ?? [])).toEqual([1, 2, 3]);
  });

  it("decodes Flate, with and without a predictor", () => {
    const text = Uint8Array.from(ascii("hello pdf"));
    expect(latin1(decodeStream(stream("FlateDecode", deflateSync(text))) as Uint8Array)).toBe("hello pdf");
    const rows = Uint8Array.of(1, 1, 1, 1, 1, 2, 1, 1, 1, 1); // Sub row, then Up row
    const out = decodeStream(stream("FlateDecode", deflateSync(rows), { Predictor: 12, Columns: 4 })) as Uint8Array;
    expect(Array.from(out)).toEqual([1, 2, 3, 4, 2, 3, 4, 5]);
  });

  it("decodes the ASCII filters, run length and LZW against the examples in the standard", () => {
    expect(latin1(decodeStream(stream("ASCIIHexDecode", ascii("48 65 6C 6C 6F>"))) as Uint8Array)).toBe("Hello");
    expect(latin1(decodeStream(stream("ASCII85Decode", ascii("9jqo^~>"))) as Uint8Array)).toBe("Man ");
    // 2 copies the next three bytes; 254 (-2) repeats the next byte three times; 128 ends the data.
    expect(latin1(decodeStream(stream("RunLengthDecode", [2, 65, 66, 67, 254, 68, 128])) as Uint8Array)).toBe("ABCDDD");
    // ISO 32000-2, 7.4.4.2: these bytes decode to -----A---B.
    expect(latin1(decodeStream(stream("LZWDecode", [0x80, 0x0b, 0x60, 0x50, 0x22, 0x0c, 0x0c, 0x85, 0x01])) as Uint8Array)).toBe("-----A---B");
  });

  it("runs a chain of filters in order, and stops before a filter it is told to leave", () => {
    const hexOfFlate = Array.from(deflateSync(Uint8Array.from(ascii("chained"))), (b) => b.toString(16).padStart(2, "0")).join("");
    const chain = stream(["ASCIIHexDecode", "FlateDecode"], ascii(`${hexOfFlate}>`));
    expect(latin1(decodeStream(chain) as Uint8Array)).toBe("chained");
    const jpeg = stream(["ASCIIHexDecode", "DCTDecode"], ascii("ff d8 ff>"));
    expect(decodeStream(jpeg)).toBeNull();
    expect(Array.from(decodeStream(jpeg, ["DCTDecode"]) ?? [])).toEqual([0xff, 0xd8, 0xff]);
    expect(Array.from(decodeStream(stream("DCTDecode", [1, 2, 3]), ["DCTDecode"]) ?? [])).toEqual([1, 2, 3]);
  });

  it("gives null for a filter it cannot undo and for data that is damaged", () => {
    expect(decodeStream(stream("CCITTFaxDecode", [1, 2, 3]))).toBeNull();
    expect(decodeStream(stream("JBIG2Decode", [1, 2, 3]))).toBeNull();
    expect(decodeStream(stream("FlateDecode", [1, 2, 3, 4, 5, 6, 7, 8]))).toBeNull();
  });

  it("reads the contents of a stream that is not stored raw", () => {
    const made = PDFContentStream.of(dict({}), [pushGraphicsState(), popGraphicsState()], false);
    expect(latin1(decodeStream(made) as Uint8Array).trim()).toBe("q\nQ");
  });
});

describe("latin1 and toBytes", () => {
  it("round-trips every byte value, including a stream longer than one chunk", () => {
    const bytes = Uint8Array.from({ length: 20_000 }, (_, i) => i % 256);
    const text = latin1(bytes);
    expect(text).toHaveLength(20_000);
    expect(text.charCodeAt(255)).toBe(255);
    expect(Array.from(toBytes(text))).toEqual(Array.from(bytes));
  });

  it("keeps the low byte of a character above 255", () => {
    expect(Array.from(toBytes("A\u0141"))).toEqual([0x41, 0x41]);
    expect(latin1(new Uint8Array())).toBe("");
  });
});

describe("readToken", () => {
  /** Every token of a piece of content, as kind and text. */
  const all = (s: string) => {
    const out: Token[] = [];
    for (let at = 0; ; ) {
      const token = readToken(s, at);
      if (!token) return out;
      out.push(token);
      at = token.end;
    }
  };
  const kinds = (s: string) => all(s).map((t) => `${t.kind}:${t.text}`);

  it("reads numbers with a sign or a decimal point, and gives their value", () => {
    const tokens = all("12 -3.5 +.25 4.");
    expect(tokens.map((t) => t.value)).toEqual([12, -3.5, 0.25, 4]);
    expect(tokens.every((t) => t.kind === "num")).toBe(true);
  });

  it("reads names without the slash, and operators, and tells the two apart", () => {
    expect(kinds("/F1 12 Tf q BT /Im#200 Do")).toEqual(["name:F1", "num:12", "op:Tf", "op:q", "op:BT", "name:Im#200", "op:Do"]);
  });

  it("reads strings with nested brackets, escaped brackets and hex strings", () => {
    expect(kinds("(plain) (a (nested) b) (esc \\) paren) <48656C6C6F>")).toEqual(["str:(plain)", "str:(a (nested) b)", "str:(esc \\) paren)", "str:<48656C6C6F>"]);
  });

  it("reads an array or a dictionary as one token, whatever is inside", () => {
    const tokens = all("[(A) -250 (B) [1 2]] << /K [1 2] /D << /X 1 >> >> TJ");
    expect(tokens.map((t) => t.kind)).toEqual(["array", "dict", "op"]);
    expect(tokens[0]?.text).toBe("[(A) -250 (B) [1 2]]");
    expect(tokens[1]?.text).toBe("<< /K [1 2] /D << /X 1 >> >>");
  });

  it("skips spaces, line breaks and comments, and says where each token starts and ends", () => {
    const s = "  % a comment ( not a string\n\t10 \r\n 20 re % trailing";
    const tokens = all(s);
    expect(tokens.map((t) => t.text)).toEqual(["10", "20", "re"]);
    for (const t of tokens) expect(s.slice(t.start, t.end)).toBe(t.text);
    expect(readToken("   % only a comment", 0)).toBeNull();
    expect(readToken("", 0)).toBeNull();
  });

  it("treats a stray delimiter as an operator of one character, and copes with unfinished input", () => {
    expect(kinds("{ } )")).toEqual(["op:{", "op:}", "op:)"]);
    expect(all("(unterminated")).toHaveLength(1);
    expect(all("<48656C")[0]?.kind).toBe("str");
    expect(all("[1 2")[0]?.kind).toBe("array");
    expect(all("<< /A 1")[0]?.kind).toBe("dict");
  });

  it("starts from any position", () => {
    const s = "1 0 0 1 50 60 cm";
    const first = readToken(s, 0) as Token;
    expect(readToken(s, first.end)?.text).toBe("0");
    expect(readToken(s, 14)?.text).toBe("cm");
  });
});

describe("unescapeName", () => {
  it("decodes #xx escapes and leaves other names as they are", () => {
    expect(unescapeName("Im#200")).toBe("Im 0");
    expect(unescapeName("A#42C")).toBe("ABC");
    expect(unescapeName("Plain")).toBe("Plain");
    expect(unescapeName("Half#4")).toBe("Half#4");
  });
});
