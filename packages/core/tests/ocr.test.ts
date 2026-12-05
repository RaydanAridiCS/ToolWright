import { describe, expect, it } from "vitest";
import { assembleOcrText, checkOcrFile, OCR_LIMITS } from "../src/ocr";

describe("OCR document bounds", () => {
  it("accepts files at the limits", () => {
    expect(() => checkOcrFile(OCR_LIMITS.maxFileMB * 1024 * 1024, OCR_LIMITS.maxPages)).not.toThrow();
  });
  it("rejects empty, oversized and excessive-page documents", () => {
    for (const size of [0, -1, NaN, Infinity]) expect(() => checkOcrFile(size)).toThrow();
    expect(() => checkOcrFile(31 * 1024 * 1024)).toThrow("smaller");
    expect(() => checkOcrFile(1024, 31)).toThrow("Split");
    expect(() => checkOcrFile(1024, 0)).toThrow("pages");
  });
  it("keeps Arabic, normalizes line endings and marks empty pages", () => {
    expect(assembleOcrText(["  مرحبا\r\nHello\rworld \n"])).toBe("مرحبا\nHello\nworld");
    expect(assembleOcrText(["First", "", "Third"])).toBe("--- Page 1 ---\nFirst\n\n--- Page 2 ---\n\n\n--- Page 3 ---\nThird");
    expect(assembleOcrText([])).toBe("");
  });
});
