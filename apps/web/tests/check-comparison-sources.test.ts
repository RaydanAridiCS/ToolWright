// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
// @ts-expect-error: plain ESM script without type declarations
import { checkComparisonClaims, extractKeyPhrases, htmlToText, loadComparisonClaims, phraseMatches } from "../../../scripts/check-comparison-sources.mjs";

describe("check-comparison-sources helpers", () => {
  it("loads every claim from apps/web/src/content/comparisons.ts", () => {
    const claims = loadComparisonClaims();
    expect(claims.length).toBeGreaterThanOrEqual(30);
    expect(claims.some((c: { competitorId: string; rowId: string }) => c.competitorId === "ilovepdf" && c.rowId === "processing")).toBe(true);
    expect(claims.some((c: { competitorId: string; rowId: string }) => c.competitorId === "tinypng" && c.rowId === "free-limits")).toBe(true);
  });

  it("strips tags, scripts, styles and decodes entities to plain text", () => {
    const html = `<html><head><style>.a{color:red}</style><script>const x="secret";</script></head><body><h1>Pricing &amp; Plans</h1><p>Up to <strong>5&nbsp;MB</strong> &mdash; No watermark added.</p></body></html>`;
    expect(htmlToText(html)).toBe("Pricing & Plans Up to 5 MB - No watermark added.");
  });

  it("extracts quoted phrases, numbers with units, tier names and domain terms", () => {
    const phrases = extractKeyPhrases('Web Free ($0): up to 20 compressions per session, 5 MB per image, and "No watermark added".');
    expect(phrases).toContain("No watermark added");
    expect(phrases).toContain("20 compressions");
    expect(phrases).toContain("5 MB");
    expect(phrases).toContain("Web Free");
  });

  it("matches phrases across case, hyphens and one/1 spelling", () => {
    expect(phraseMatches("Files are deleted after 1 hour automatically.", "one hour")).toBe(true);
    expect(phraseMatches("Ad free experience with 256 bit TLS.", "ad-free")).toBe(true);
    expect(phraseMatches("Only 10 MB allowed.", "75 MB")).toBe(false);
  });

  it("deduplicates URL fetches and classifies ok, missing, error and skip claims", async () => {
    const fetchPage = vi.fn(async (url: string) => {
      if (url === "https://example.com/pricing") {
        return { ok: true, status: 200, body: "<p>Basic Free, Premium and Business tiers. Merge PDF up to 25 files / 100 MB.</p>" };
      }
      return { ok: false, status: 404, body: "Not found" };
    });

    const claims = [
      { competitorId: "toolwright", rowId: "processing", text: "In browser", sourceUrl: "/privacy", checked: "2026-12-11" },
      { competitorId: "acme", rowId: "watermark", text: "Not stated on their site (checked 2026-12-11).", sourceUrl: "https://example.com/pricing", checked: "2026-12-11" },
      { competitorId: "acme", rowId: "account", text: "Lists Basic Free, Premium and Business.", sourceUrl: "https://example.com/pricing", checked: "2026-12-11" },
      { competitorId: "acme", rowId: "free-limits", text: "Merge PDF up to 25 files / 100 MB and 200 MB.", sourceUrl: "https://example.com/pricing", checked: "2026-12-11" },
      { competitorId: "acme", rowId: "processing", text: "Deleted after 2 hours.", sourceUrl: "https://example.com/missing", checked: "2026-12-11" },
    ];

    const results = await checkComparisonClaims(claims, { fetchPage });
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(results.map((r: { id: string; status: string }) => [r.id, r.status])).toEqual([
      ["toolwright/processing", "skip"],
      ["acme/watermark", "skip"],
      ["acme/account", "ok"],
      ["acme/free-limits", "missing"],
      ["acme/processing", "error"],
    ]);
    expect(results[3]?.missing).toEqual(["200 MB"]);
  });
});
