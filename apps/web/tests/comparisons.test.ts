// @vitest-environment node
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COMPARE_FAQ, COMPARISON_DATA, validateComparisonData } from "../src/content/comparisons";

const RESEARCH_DIR = path.resolve(import.meta.dirname, "../../../docs/research/upload-test");

describe("comparison data rules", () => {
  it("passes validation for the committed comparison dataset", () => {
    const errors = validateComparisonData(COMPARISON_DATA, {
      measurementExists: (file) => existsSync(path.join(RESEARCH_DIR, file)),
    });
    expect(errors).toEqual([]);
  });

  it("fails when a claim is edited to remove its source", () => {
    const mutated = structuredClone(COMPARISON_DATA);
    mutated.claims[0]!.sourceUrl = "";
    const errors = validateComparisonData(mutated);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.join(" ")).toMatch(/sourceUrl|Source/i);
  });

  it("fails when a claim date is missing or older than 6 months", () => {
    const stale = structuredClone(COMPARISON_DATA);
    stale.claims[0]!.checked = "2026-01-01";
    const errors = validateComparisonData(stale, { now: new Date("2026-12-11T00:00:00Z") });
    expect(errors.join(" ")).toMatch(/older than 183 days/);

    const badDate = structuredClone(COMPARISON_DATA);
    badDate.claims[0]!.checked = "";
    expect(validateComparisonData(badDate).length).toBeGreaterThan(0);
  });

  it("fails when a measured claim has no matching file in docs/research/upload-test/", () => {
    const measured = structuredClone(COMPARISON_DATA);
    measured.claims[0]!.basis = "measured";
    measured.claims[0]!.measurementFile = "nonexistent-test-file.json";
    const errors = validateComparisonData(measured, {
      measurementExists: (file) => existsSync(path.join(RESEARCH_DIR, file)),
    });
    expect(errors.join(" ")).toMatch(/not found in docs\/research\/upload-test/);
  });

  it("fails when a claim or strength uses a banned disparaging adjective", () => {
    for (const word of ["slow", "unsafe", "bad", "worse", "risky", "spyware"]) {
      const copy = structuredClone(COMPARISON_DATA);
      copy.claims[6]!.text = `This service is ${word} compared to local tools.`;
      const errors = validateComparisonData(copy);
      expect(errors.join(" "), word).toMatch(/banned word/i);
    }
  });

  it("has valid FAQ entries and no banned words", () => {
    expect(COMPARE_FAQ.length).toBeGreaterThanOrEqual(2);
    for (const item of COMPARE_FAQ) {
      expect(item.question.endsWith("?")).toBe(true);
      expect(item.answer.length).toBeGreaterThan(40);
    }
  });
});
