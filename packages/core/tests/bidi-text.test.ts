import { describe, expect, it } from "vitest";
import { hasRtl, paragraphDirection, rtlScriptOf, rtlScriptsIn, visualRuns } from "../src/bidi-text";

const runs = (line: string, direction?: "ltr" | "rtl") => visualRuns(line, direction).map((r) => [r.text, r.rtl ? "rtl" : "ltr"]);

describe("script detection", () => {
  it("tells Arabic and Hebrew letters from everything else", () => {
    expect(rtlScriptOf("ب")).toBe("arabic");
    expect(rtlScriptOf("ﻻ")).toBe("arabic"); // presentation form
    expect(rtlScriptOf("١")).toBe("arabic"); // Arabic-Indic digit
    expect(rtlScriptOf("ש")).toBe("hebrew");
    expect(rtlScriptOf("a")).toBeNull();
    expect(rtlScriptOf("1")).toBeNull();
    expect(rtlScriptOf(" ")).toBeNull();
    expect(hasRtl("Invoice 42")).toBe(false);
    expect(hasRtl("Invoice فاتورة")).toBe(true);
    expect(rtlScriptsIn("שלום and سلام and שלום")).toEqual(["hebrew", "arabic"]);
  });

  it("takes a paragraph's direction from its first strong letter", () => {
    expect(paragraphDirection("Hello مرحبا")).toBe("ltr");
    expect(paragraphDirection("مرحبا Hello")).toBe("rtl");
    expect(paragraphDirection("123 مرحبا")).toBe("rtl");
    expect(paragraphDirection("שלום")).toBe("rtl");
    expect(paragraphDirection("2024")).toBe("ltr");
    expect(paragraphDirection("")).toBe("ltr");
  });

  it("uses the fallback only when there is no strong letter", () => {
    expect(paragraphDirection("2024 - 17", "rtl")).toBe("rtl");
    expect(paragraphDirection("", "rtl")).toBe("rtl");
    expect(paragraphDirection("123 Hello", "rtl")).toBe("ltr");
    expect(paragraphDirection("123 مرحبا", "ltr")).toBe("rtl");
  });
});

describe("visualRuns", () => {
  it("keeps a right-to-left word in typed order and puts runs in display order, left to right", () => {
    expect(runs("Hello مرحبا world")).toEqual([
      ["Hello ", "ltr"],
      ["مرحبا", "rtl"],
      [" world", "ltr"],
    ]);
    // In a right-to-left paragraph the Arabic word sits on the right, so the English word comes first from the left.
    expect(runs("مرحبا world")).toEqual([
      ["world", "ltr"],
      ["مرحبا ", "rtl"],
    ]);
    expect(runs("مرحبا world", "ltr")).toEqual([
      ["مرحبا", "rtl"],
      [" world", "ltr"],
    ]);
  });

  it("shows European and Arabic-Indic numbers left to right inside Arabic", () => {
    expect(runs("عدد 123 و ١٢٣ تم")).toEqual([
      [" تم", "rtl"],
      ["١٢٣", "ltr"],
      [" و ", "rtl"],
      ["123", "ltr"],
      ["عدد ", "rtl"],
    ]);
    expect(runs("السعر: 25.50 دولار.")).toEqual([
      [" دولار.", "rtl"],
      ["25.50", "ltr"],
      ["السعر: ", "rtl"],
    ]);
  });

  it("mirrors brackets in right-to-left text and leaves Hebrew as one run", () => {
    expect(runs("(مرحبا)")).toEqual([[")مرحبا(", "rtl"]]);
    expect(runs("שלום עולם")).toEqual([["שלום עולם", "rtl"]]);
    expect(runs("")).toEqual([]);
  });

  it("reports where each run sits in the line", () => {
    const line = "Hello مرحبا world";
    for (const run of visualRuns(line)) expect(line.slice(run.start, run.end)).toBe(run.text);
  });
});
