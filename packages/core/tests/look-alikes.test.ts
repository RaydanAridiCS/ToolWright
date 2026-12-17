import { describe, expect, it } from "vitest";
import { alphabetOf, findLookAlikes, latinLookAlike, letterName, toLatinLookAlikes } from "../src/look-alikes";

describe("look-alike letters", () => {
  it("knows the Latin letter another one looks like, and its Unicode name", () => {
    expect(latinLookAlike("\u0430")).toBe("a");
    expect(latinLookAlike("\u03BF")).toBe("o");
    expect(latinLookAlike("\u0436")).toBeUndefined();
    expect(latinLookAlike("a")).toBeUndefined();
    expect(letterName("\u0430")).toBe("CYRILLIC SMALL LETTER A");
    expect(letterName("\u0410")).toBe("CYRILLIC CAPITAL LETTER A");
    expect(letterName("\u03F2")).toBe("GREEK LUNATE SIGMA SYMBOL");
    expect(letterName("\u0585")).toBe("ARMENIAN SMALL LETTER OH");
    expect(letterName("Q")).toBe("LATIN CAPITAL LETTER Q");
  });

  it("turns a disguised name into the plain one, and leaves the rest", () => {
    expect(toLatinLookAlikes("\u0440\u0430\u0443\u0440\u0430l")).toBe("paypal");
    expect(toLatinLookAlikes("example 1")).toBe("example 1");
  });

  it("tells the alphabets apart", () => {
    expect(["a", "\u0436", "\u03BB", "\u0561", "1", "\u4F60"].map(alphabetOf)).toEqual(["Latin", "Cyrillic", "Greek", "Armenian", null, null]);
  });

  it("finds the odd letters out, on the side of the smaller group", () => {
    expect(findLookAlikes("p\u0430ypal")).toEqual([{ index: 1, letter: "\u0430", alphabet: "Cyrillic", looksLike: "a" }]);
    expect(findLookAlikes("\u041C\u043Ec\u043A\u0432\u0430")).toMatchObject([{ index: 2, letter: "c", alphabet: "Latin", looksLike: "\u0441" }]);
  });

  it("finds nothing in a word of one alphabet, or in an ordinary mix", () => {
    for (const word of ["paypal", "\u041C\u043E\u0441\u043A\u0432\u0430", "SMS\u043A\u0430", "k\u03A9", "\u03C1V", "", "123"]) expect(findLookAlikes(word), word).toEqual([]);
  });
});
