import { describe, expect, it } from "vitest";
import { assembleOcrText, checkOcrFile, longOcrNote, OCR_LIMITS, stoppedNote, timeLeft } from "../src/ocr";

describe("OCR document bounds", () => {
  it("accepts files at the limits", () => {
    expect(() => checkOcrFile(OCR_LIMITS.maxFileMB * 1024 * 1024, OCR_LIMITS.maxPages)).not.toThrow();
  });
  it("rejects empty, oversized and excessive-page documents", () => {
    for (const size of [0, -1, NaN, Infinity]) expect(() => checkOcrFile(size)).toThrow();
    expect(() => checkOcrFile(OCR_LIMITS.maxFileMB * 1024 * 1024 + 1)).toThrow("smaller than 100 MB");
    expect(() => checkOcrFile(1024, OCR_LIMITS.maxPages + 1)).toThrow("up to 100 PDF pages at once. Split");
    expect(() => checkOcrFile(1024, 0)).toThrow("pages");
  });
  it("says before a long run that it takes a while", () => {
    expect(longOcrNote(OCR_LIMITS.warnPages)).toBeNull();
    expect(longOcrNote(80)).toMatch(/^Reading 80 pages takes a while/);
  });
  it("works the time left out from finished pages only", () => {
    expect(timeLeft([], 80)).toBeNull();
    expect(timeLeft([9000], 80)).toBeNull();
    expect(timeLeft([3000, 3000], 0)).toBeNull();
    expect(timeLeft([4000, 2000], 80)).toBe("about 4 minutes left");
    expect(timeLeft([3000, 3000], 21)).toBe("about 1 minute left");
    expect(timeLeft([3000, 3000, 3000], 10)).toBe("less than a minute left");
  });
  it("says how far a stopped run came, and why", () => {
    expect(stoppedNote(40, 100)).toBe("Stopped after page 40 of 100. The finished pages are kept below.");
    expect(stoppedNote(3, 9, "This page could not be drawn.")).toBe("This page could not be drawn. Reading stopped after page 3 of 9. The finished pages are kept below.");
  });
  it("keeps Arabic, normalizes line endings and marks empty pages", () => {
    expect(assembleOcrText(["  مرحبا\r\nHello\rworld \n"])).toBe("مرحبا\nHello\nworld");
    expect(assembleOcrText(["First", "", "Third"])).toBe("--- Page 1 ---\nFirst\n\n--- Page 2 ---\n\n\n--- Page 3 ---\nThird");
    expect(assembleOcrText([])).toBe("");
  });
});
