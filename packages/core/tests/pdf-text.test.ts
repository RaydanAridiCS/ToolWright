import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { readFileSync } from "node:fs";
import { PDFDict, PDFDocument as Pdf, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { checkPrintable, createTextPainter, fontFileName, woffToSfnt, type FontLoader } from "../src/pdf-text";
import { fontsFromDisk, readBack } from "./pdf-read-back";

const fromDisk = fontsFromDisk;

async function draw(text: string, options: { bold?: boolean; loadFont?: FontLoader; rotate?: number } = {}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 300]);
  const painter = await createTextPainter(doc, text, options);
  painter.draw(page, { x: 40, y: 150, size: 18, rotate: options.rotate ?? 0 });
  return { painter, bytes: await doc.save() };
}

describe("createTextPainter", () => {
  it("keeps using the standard font, and loads nothing, for text it can print", async () => {
    const loader = vi.fn(fromDisk);
    const { bytes } = await draw("Café résumé 2024 – naïve", { loadFont: loader });
    expect(loader).not.toHaveBeenCalled();
    expect(bytes.length).toBeLessThan(2500);
    expect(await readBack(bytes)).toBe("Café résumé 2024 – naïve");
  });

  it("prints Russian, Greek, Polish and Vietnamese, and the text can be read back", async () => {
    for (const text of ["Конфиденциально", "Εμπιστευτικό", "Zażółć gęślą jaźń", "Tiếng Việt đẹp"]) {
      const { bytes } = await draw(text, { loadFont: fromDisk });
      expect(await readBack(bytes)).toBe(text);
    }
  });

  it("mixes scripts in one text and embeds only what is used", async () => {
    const loaded: string[] = [];
    const { bytes, painter } = await draw("DRAFT Черновик Σχέδιο", {
      loadFont: async (subset, weight) => {
        loaded.push(subset);
        return fromDisk(subset, weight);
      },
    });
    expect(await readBack(bytes)).toBe("DRAFT Черновик Σχέδιο");
    expect(painter.width(18)).toBeGreaterThan(painter.width(9));
    // Three small single-script fonts, so the file stays small.
    expect(bytes.length).toBeLessThan(60_000);
    expect(loaded).toContain("cyrillic");
    expect(loaded).toContain("greek");
  });

  it("measures text in proportion to its size", async () => {
    const { painter } = await draw("Привет мир", { loadFont: fromDisk });
    expect(painter.width(20) / painter.width(10)).toBeCloseTo(2, 5);
  });

  it("draws bold text from the bold files", async () => {
    const weights: number[] = [];
    await draw("Тест", {
      bold: true,
      loadFont: async (subset, weight) => {
        weights.push(weight);
        return fromDisk(subset, weight);
      },
    });
    expect(new Set(weights)).toEqual(new Set([700]));
  });

  it("draws rotated text without error", async () => {
    const { bytes } = await draw("Черновик", { loadFont: fromDisk, rotate: 45 });
    expect(await readBack(bytes)).toBe("Черновик");
  });

  it("names the characters that no font covers", async () => {
    await expect(draw("Hello 名前 and مرحبا", { loadFont: fromDisk })).rejects.toThrow(/has characters that cannot be printed: 名 前 م ر and 3 more/);
  });

  it("says so when a font is needed but cannot be loaded", async () => {
    await expect(draw("Привет", { loadFont: async () => Promise.reject(new Error("offline")) })).rejects.toThrow(/font for this text could not be loaded/);
  });

  it("refuses non-standard text when no loader is given", async () => {
    await expect(draw("Привет")).rejects.toThrow(/standard PDF font cannot print/);
  });

  it("turns line breaks and tabs into spaces instead of missing-glyph boxes", async () => {
    const { bytes } = await draw("Один\nДва\tТри", { loadFont: fromDisk });
    expect(await readBack(bytes)).toBe("Один Два Три");
  });
});


describe("createTextPainter with Arabic and Hebrew", () => {
  async function shaped(text: string, options: { bold?: boolean; rotate?: number; size?: number } = {}) {
    const doc = await PDFDocument.create();
    const page = doc.addPage([500, 300]);
    const painter = await createTextPainter(doc, text, { loadFont: fromDisk, rightToLeft: true, bold: options.bold });
    painter.draw(page, { x: 40, y: 150, size: options.size ?? 18, rotate: options.rotate ?? 0, opacity: 0.5 });
    return { painter, bytes: await doc.save(), names: painter.glyphs!().map((g) => g.name) };
  }

  it("uses the joining forms: initial, medial and final, and the isolated form alone", async () => {
    // Glyphs are listed in display order, left to right, so an Arabic word reads from its last letter.
    expect((await shaped("بيت")).names).toEqual(["uniFE96", "uniFEF4", "uniFE91"]); // teh final, yeh medial, beh initial
    expect((await shaped("ب ب")).names).toEqual(["uni0628", "space", "uni0628"]);
    expect((await shaped("مرحبا")).names).toEqual(["uniFE8E", "uniFE92", "uniFEA3", "uniFEAE", "uniFEE3"]);
  });

  it("forms the lam-alef ligature, and the copied text still reads lam then alef", async () => {
    const { names, bytes } = await shaped("سلام");
    expect(names).toEqual(["uni0645", "uniFEFC", "uniFEB3"]);
    expect(await readBack(bytes)).toBe("سلام");
    expect(await readBack((await shaped("لا")).bytes)).toBe("لا");
  });

  it("orders a mixed Arabic and English line by its first strong letter", async () => {
    const english = await shaped("Hello مرحبا world");
    expect(english.names).toEqual(["H", "e", "l", "l", "o", "space", "uniFE8E", "uniFE92", "uniFEA3", "uniFEAE", "uniFEE3", "space", "w", "o", "r", "l", "d"]);
    expect(await readBack(english.bytes)).toBe("Hello مرحبا world");
    const arabic = await shaped("مرحبا world");
    expect(arabic.names).toEqual(["w", "o", "r", "l", "d", "space", "uniFE8E", "uniFE92", "uniFEA3", "uniFEAE", "uniFEE3"]);
  });

  it("keeps European and Arabic-Indic numerals left to right", async () => {
    expect((await shaped("بيت 123")).names).toEqual(["one", "two", "three", "space", "uniFE96", "uniFEF4", "uniFE91"]);
    const indic = await shaped("العدد ١٢٣");
    expect(indic.names.slice(0, 3)).toEqual(["uni0661", "uni0662", "uni0663"]);
    expect(await readBack(indic.bytes)).toBe("العدد ١٢٣");
  });

  it("mirrors brackets and places marks", async () => {
    expect((await shaped("(مرحبا)")).names).toEqual(["parenleft", "uniFE8E", "uniFE92", "uniFEA3", "uniFEAE", "uniFEE3", "parenright"]);
    const marked = await shaped("مُحَمَّد");
    expect(marked.names).toContain("uni064F"); // damma kept as its own mark glyph
    expect(await readBack(marked.bytes)).toBe("مُحَمَّد");
  });

  it("prints Hebrew right to left, and the text reads back", async () => {
    const { names, bytes } = await shaped("שלום עולם");
    expect(names).toEqual(["uni05DD", "uni05DC", "uni05D5", "uni05E2", "space", "uni05DD", "uni05D5", "uni05DC", "uni05E9"]);
    expect(await readBack(bytes)).toBe("שלום עולם");
  });

  it("embeds only the glyphs used, from the bold files when asked, and measures in proportion", async () => {
    const weights: number[] = [];
    const doc = await PDFDocument.create();
    const painter = await createTextPainter(doc, "فاتورة رقم 7", {
      rightToLeft: true,
      bold: true,
      loadFont: async (subset, weight) => {
        weights.push(weight);
        return fromDisk(subset, weight);
      },
    });
    expect(new Set(weights)).toEqual(new Set([700]));
    expect(painter.width(20) / painter.width(10)).toBeCloseTo(2, 5);
    expect(painter.slice("فاتورة").width(10)).toBeLessThan(painter.width(10));
    const { bytes } = await shaped("فاتورة رقم 7 للعميل");
    expect(bytes.length).toBeLessThan(15_000);
  });

  it("draws rotated, see-through text that still reads back", async () => {
    const { bytes } = await shaped("مسودة", { rotate: 45, size: 40 });
    expect(await readBack(bytes)).toBe("مسودة");
  });

  it("is used only when the caller allows right-to-left text", async () => {
    await expect(draw("سلام", { loadFont: fromDisk })).rejects.toThrow(/cannot be printed: س ل ا م/);
    const doc = await PDFDocument.create();
    await expect(createTextPainter(doc, "سلام", { rightToLeft: true })).rejects.toThrow(/Arabic or Hebrew letters/);
    await expect(createTextPainter(doc, "سلام 名前", { rightToLeft: true, loadFont: fromDisk })).rejects.toThrow(/cannot be printed: 名 前\. Use Latin, Cyrillic, Greek, Arabic or Hebrew/);
    await expect(checkPrintable("سلام", fromDisk, { rightToLeft: true })).resolves.toBeUndefined();
  });
});

describe("checkPrintable", () => {
  it("accepts supported text and rejects the rest", async () => {
    await expect(checkPrintable("Привет", fromDisk)).resolves.toBeUndefined();
    await expect(checkPrintable("名前", fromDisk)).rejects.toThrow(/cannot be printed/);
  });
});

describe("woffToSfnt", () => {
  const woff = (subset: "latin" | "cyrillic") => new Uint8Array(readFileSync(new URL(`../../../apps/web/node_modules/@fontsource/noto-sans/files/${fontFileName(subset, 400)}`, import.meta.url)));

  it("unwraps a WOFF into a TrueType file that fontkit reads the same way", async () => {
    const fontkit = (await import("@pdf-lib/fontkit")).default;
    for (const subset of ["latin", "cyrillic"] as const) {
      const sfnt = await woffToSfnt(woff(subset));
      expect([...sfnt.subarray(0, 4)]).toEqual([0, 1, 0, 0]);
      const font = fontkit.create(sfnt);
      expect(font.numGlyphs).toBeGreaterThan(100);
      expect(font.hasGlyphForCodePoint(subset === "latin" ? 0x41 : 0x416)).toBe(true);
    }
  });

  it("refuses files that are not WOFF or are cut short", async () => {
    await expect(woffToSfnt(new Uint8Array(60))).rejects.toThrow(/not a WOFF/);
    await expect(woffToSfnt(woff("latin").subarray(0, 300))).rejects.toThrow(/damaged/);
  });

  it("puts a real TrueType file, not a WOFF, inside the PDF", async () => {
    const doc = await Pdf.create();
    const page = doc.addPage([300, 200]);
    const painter = await createTextPainter(doc, "Привет", { loadFont: fontsFromDisk });
    painter.draw(page, { x: 20, y: 100, size: 18 });
    const out = await Pdf.load(await doc.save({ useObjectStreams: false }), { updateMetadata: false });
    const magics: number[][] = [];
    for (const [, object] of out.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFDict) || !object.has(PDFName.of("FontFile2"))) continue;
      const file = out.context.lookup(object.get(PDFName.of("FontFile2")));
      if (file instanceof PDFRawStream) magics.push([...decodePDFRawStream(file).decode().subarray(0, 4)]);
    }
    expect(magics.length).toBeGreaterThan(0);
    // 0x00010000, or "true" when fontkit writes a subset: both are TrueType; a WOFF would start "wOFF".
    for (const m of magics) expect([[0, 1, 0, 0], [0x74, 0x72, 0x75, 0x65]]).toContainEqual(m);
  });
});
