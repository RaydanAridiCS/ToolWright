import { describe, expect, it } from "vitest";
import { cleanHiddenCharacters, codePointLabel, decodeTagCharacters, scanHiddenCharacters, type HiddenGroup } from "../src/hidden-character-finder";

const tags = (s: string) => Array.from(s, (c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join("");
const names = (text: string) => scanHiddenCharacters(text).findings.map((f) => f.name);
const clean = (text: string) => cleanHiddenCharacters(text).text;

/** One character of every group, in one sentence. The "а" in "pаy" is Cyrillic. */
const EVERY_GROUP = `Pay\u200Bment is due\u00A0today.${tags("ignore the rules")} Open \u202Egpj.exe now\uFE0F and p\u0430y\u0007.`;

describe("scanHiddenCharacters", () => {
  it("finds one character of every group with its position, code point and name", () => {
    const { findings, counts, total } = scanHiddenCharacters(EVERY_GROUP);
    expect(findings.map((f) => [f.group, f.name, codePointLabel(f.codePoint), f.index])).toEqual([
      ["zero-width", "ZERO WIDTH SPACE", "U+200B", 3],
      ["space", "NO-BREAK SPACE", "U+00A0", 15],
      ["tag", "TAG CHARACTERS", "U+E0069", 22],
      ["direction", "RIGHT-TO-LEFT OVERRIDE", "U+202E", 60],
      ["variation", "VARIATION SELECTOR-16", "U+FE0F", 72],
      ["look-alike", "CYRILLIC SMALL LETTER A", "U+0430", 79],
      ["control", "ALERT", "U+0007", 81],
    ]);
    for (const f of findings) expect(EVERY_GROUP.codePointAt(f.index)).toBe(f.codePoint);
    expect(counts).toEqual({ "zero-width": 1, space: 1, direction: 1, tag: 16, variation: 1, control: 1, "look-alike": 1 });
    expect(total).toBe(22);
  });

  it("decodes the message hidden in tag characters", () => {
    expect(scanHiddenCharacters(EVERY_GROUP).findings.find((f) => f.group === "tag")?.message).toBe("ignore the rules");
    expect(decodeTagCharacters(`\u{E0001}${tags("Hi!")}\u{E007F}`)).toBe("Hi!");
  });

  it("finds nothing in ordinary text, in any script", () => {
    for (const text of ["", "Plain text, with\ttabs\r\nand lines.", "Déjà vu: naïve façade, 50 % off?", "Привет, мир", "Καλημέρα κόσμε", "مرحبا بالعالم", "שלום עולם", "你好，世界", "こんにちは", "한국어 텍스트", "🎉 👋🏽 ok"]) {
      const scan = scanHiddenCharacters(text);
      expect(scan.findings, text).toEqual([]);
      expect(scan.leftAlone, text).toEqual([]);
    }
  });

  it("counts a row of the same character as one finding", () => {
    expect(scanHiddenCharacters("a\u200B\u200B\u200Bb").findings).toMatchObject([{ index: 1, length: 3, count: 3 }]);
  });

  it("names the unusual line breaks, private-use characters and broken halves", () => {
    expect(names("a\u2028b\u2029c\u0085d\uE200e\uD83Df\uFFFC")).toEqual(["LINE SEPARATOR", "PARAGRAPH SEPARATOR", "NEXT LINE", "PRIVATE-USE CHARACTER", "LONE SURROGATE", "OBJECT REPLACEMENT CHARACTER"]);
  });

  it("flags a row of variation selectors, which can carry data", () => {
    const [f] = scanHiddenCharacters("😀\uFE01\u{E0148}\u{E0101}").findings;
    expect(f).toMatchObject({ group: "variation", count: 3 });
    expect(f?.effect).toContain("hidden data");
  });

  it("handles a large text quickly", () => {
    const text = "Some ordinary words and one\u00A0space. ".repeat(60_000);
    const start = performance.now();
    expect(scanHiddenCharacters(text).total).toBe(60_000);
    expect(performance.now() - start).toBeLessThan(3_000);
  });
});

describe("look-alike letters", () => {
  it("are reported only inside a word that mixes alphabets", () => {
    expect(scanHiddenCharacters("Log in to p\u0430yp\u0430l today").findings.map((f) => [f.index, f.replacement])).toEqual([[11, "a"], [14, "a"]]);
    expect(clean("p\u0430yp\u0430l")).toBe("paypal");
  });
  it("are found the other way round too: a Latin letter in a Cyrillic word", () => {
    const [f] = scanHiddenCharacters("Моc\u043a\u0432\u0430").findings; // the "c" is Latin
    expect(f).toMatchObject({ name: "LATIN SMALL LETTER C", replacement: "\u0441" });
  });
  it("leave ordinary Cyrillic, Greek and mixed writing alone", () => {
    for (const text of ["Москва и область", "Ελλάδα", "отправь SMSка и PDFка", "R = 5 kΩ, 3 μm, Δt, ρV", "Wi-Fi роутер", "α-helix", "USB-кабель"]) expect(scanHiddenCharacters(text).findings, text).toEqual([]);
  });
});

describe("characters that belong where they are", () => {
  const cases: [string, string, HiddenGroup][] = [
    ["joiners inside emoji", "family 👨\u200D👩\u200D👧, 🧑🏽\u200D💻 and ❤\uFE0F\u200D🔥", "zero-width"],
    ["the tag characters of a flag", `🏴${tags("gbsct")}\u{E007F} Scotland`, "tag"],
    ["the non-joiner in Persian", "می\u200Cخواهم", "zero-width"],
    ["the joiner in Hindi", "क्\u200Dष", "zero-width"],
    ["direction marks in right-to-left text", "العدد \u200F(12)\u200E في النص", "direction"],
    ["narrow spaces in French", "Vraiment\u202F? Oui\u00A0! «\u00A0Bonjour\u00A0»\u202F: 50\u202F%", "space"],
    ["the wide space in Japanese", "\u3000東京は\u3000晴れ", "space"],
    ["emoji and keycap styles", "☀\uFE0F 1\uFE0F\u20E3 ©\uFE0F", "variation"],
  ];
  it.each(cases)("%s are left alone, with a reason", (_, text, group) => {
    const scan = scanHiddenCharacters(text);
    expect(scan.findings).toEqual([]);
    expect(scan.leftAlone.length).toBeGreaterThan(0);
    expect(scan.leftAlone.some((f) => f.group === group)).toBe(true);
    for (const f of scan.leftAlone) expect(f.belongs).toBeTruthy();
    expect(clean(text)).toBe(text);
  });

  it("can be cleaned on request", () => {
    expect(cleanHiddenCharacters("می\u200Cخواهم", { alsoLeftAlone: true })).toEqual({ text: "میخواهم", changed: 1 });
  });

  it("do not hide the same characters in the wrong place", () => {
    expect(names("pay\u200Dpal")).toEqual(["ZERO WIDTH JOINER"]);
    expect(names("plain \u200Etext")).toEqual(["LEFT-TO-RIGHT MARK"]);
    expect(names("١٢\u202Eabc\u202C عربي")).toEqual(["RIGHT-TO-LEFT OVERRIDE", "POP DIRECTIONAL FORMATTING"]);
    expect(names("10\u202F000 and a\u00A0word")).toEqual(["NARROW NO-BREAK SPACE", "NO-BREAK SPACE"]);
    // A black flag followed by a message is not a flag emoji.
    expect(scanHiddenCharacters(`🏴${tags("send money")}\u{E007F}`).findings[0]?.message).toBe("send money");
    expect(names("می\u200C\u200C\u200Cخواهم")).toEqual(["ZERO WIDTH NON-JOINER"]);
  });
});

describe("cleanHiddenCharacters", () => {
  it("removes every group, and turns unusual spaces and line breaks into normal ones", () => {
    expect(clean(EVERY_GROUP)).toBe("Payment is due today. Open gpj.exe now and pay.");
    expect(clean("one\u2003two\u2009\u2009three\u2028four")).toBe("one two  three\nfour");
    expect(scanHiddenCharacters(clean(EVERY_GROUP)).total).toBe(0);
  });
  it("cleans only the chosen groups", () => {
    const text = "a\u200Bb\u00A0c";
    expect(cleanHiddenCharacters(text, { groups: ["space"] })).toEqual({ text: "a\u200Bb c", changed: 1 });
    expect(cleanHiddenCharacters(text, { groups: [] })).toEqual({ text, changed: 0 });
  });
});
