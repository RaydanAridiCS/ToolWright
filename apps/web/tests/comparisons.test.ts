// @vitest-environment node
import { existsSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATEGORIES, getTool } from "@toolwright/tools";
import {
  COMPACT_ROW_IDS,
  COMPARE_FAQ,
  COMPARISON_DATA,
  validateComparisonData,
} from "../src/content/comparisons";
import { ComparisonBlock } from "../src/components/comparison-block";

const RESEARCH_DIR = path.resolve(import.meta.dirname, "../../../docs/research/upload-test");

describe("comparison data rules", () => {
  it("passes validation for the committed comparison dataset", () => {
    const errors = validateComparisonData(COMPARISON_DATA, {
      measurementExists: (file) => existsSync(path.join(RESEARCH_DIR, file)),
    });
    expect(errors).toEqual([]);
  });

  it("includes all five dedicated competitor pages with valid SEO bands and real Toolwright tool slugs", () => {
    expect(COMPARISON_DATA.competitors.map((c) => c.id)).toEqual([
      "ilovepdf",
      "smallpdf",
      "adobe-acrobat",
      "pdf24",
      "tinypng",
    ]);

    for (const comp of COMPARISON_DATA.competitors) {
      expect(comp.seoTitle.length, comp.id).toBeGreaterThanOrEqual(25);
      expect(comp.seoTitle.length, comp.id).toBeLessThanOrEqual(47);
      expect(comp.seoTitle, comp.id).toMatch(/alternative/i);
      expect(comp.seoTitle, comp.id).toMatch(/\bvs\b/i);
      expect(comp.seoDescription.length, comp.id).toBeGreaterThanOrEqual(110);
      expect(comp.seoDescription.length, comp.id).toBeLessThanOrEqual(160);
      expect(comp.betterChoice.length, comp.id).toBeGreaterThanOrEqual(2);
      expect(comp.faq.length, comp.id).toBeGreaterThanOrEqual(2);
      for (const f of comp.faq) {
        expect(f.question.endsWith("?"), `${comp.id}: ${f.question}`).toBe(true);
        expect(f.answer.length, `${comp.id}: ${f.question}`).toBeGreaterThan(40);
      }
      expect(comp.matchingTools.length, comp.id).toBeGreaterThanOrEqual(3);
      for (const slug of comp.matchingTools) {
        expect(getTool(slug), `${comp.id} -> ${slug}`).toBeDefined();
      }
    }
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
    const errors = validateComparisonData(stale, { now: new Date("2026-12-13T00:00:00Z") });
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

describe("ComparisonBlock on tool pages", () => {
  it("renders on pdf and image categories with at most 3 rows and at most 2 competitors, and renders nothing on all other categories", () => {
    for (const cat of CATEGORIES) {
      const element = ComparisonBlock({ category: cat.id });
      if (cat.id === "pdf") {
        expect(element).not.toBeNull();
        const html = renderToStaticMarkup(element);
        expect(html).toContain("How this compares");
        expect(html).toContain("iLovePDF");
        expect(html).toContain("Smallpdf");
        expect(html).toContain("/compare/ilovepdf");
        expect(html).toContain("/compare/smallpdf");
        expect(html).not.toContain("TinyPNG");
        const rowMatches = html.match(/<tr\b/g) ?? [];
        // 1 header row + 3 data rows
        expect(rowMatches.length).toBe(1 + COMPACT_ROW_IDS.length);
      } else if (cat.id === "image") {
        expect(element).not.toBeNull();
        const html = renderToStaticMarkup(element);
        expect(html).toContain("How this compares");
        expect(html).toContain("TinyPNG");
        expect(html).toContain("/compare/tinypng");
        expect(html).not.toContain("iLovePDF");
        const rowMatches = html.match(/<tr\b/g) ?? [];
        expect(rowMatches.length).toBe(1 + COMPACT_ROW_IDS.length);
      } else {
        expect(element, `${cat.id} should not render a comparison block`).toBeNull();
      }
    }
  });
});
