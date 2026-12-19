import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getImagePair, getPdfSizePair, getTool, IMAGE_PAIRS, PDF_SIZE_PAIRS, tools } from "../src";
import { isRealSearch, KEYWORD_MAP, PAIR_KEYWORD_MAP, PDF_SIZE_KEYWORD_MAP, REAL_SEARCHES, SERP_CLUSTERS } from "../src/seo/keyword-map";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const TIERS = ["low", "medium", "high", "very-high"];

describe("keyword map", () => {
  it("covers every tool and nothing else", () => {
    expect(Object.keys(KEYWORD_MAP).sort()).toEqual(tools.map((t) => t.slug).sort());
  });

  it("covers every conversion page and nothing else", () => {
    expect(Object.keys(PAIR_KEYWORD_MAP).sort()).toEqual(IMAGE_PAIRS.map((p) => p.slug).sort());
    expect(Object.keys(PDF_SIZE_KEYWORD_MAP).sort()).toEqual(PDF_SIZE_PAIRS.map((p) => p.slug).sort());
  });

  it.each(tools.map((t) => [t.slug] as const))("%s: primary matches the tool, and the entry is complete", (slug) => {
    const e = KEYWORD_MAP[slug]!;
    expect(e.primary).toBe(getTool(slug)!.primaryKeyword);
    expect(["do", "learn", "look-up"]).toContain(e.intent);
    expect(TIERS).toContain(e.volume);
    expect(TIERS).toContain(e.difficulty);
    expect(Object.keys(SERP_CLUSTERS)).toContain(e.serp);
    expect(e.secondary.length, `${slug} secondary`).toBeGreaterThanOrEqual(5);
    expect(e.secondary.length, `${slug} secondary`).toBeLessThanOrEqual(15);
    expect(new Set(e.secondary).size).toBe(e.secondary.length);
    expect(e.secondary, `${slug} lists its own primary as secondary`).not.toContain(e.primary);
    expect(e.modifiers.length).toBeGreaterThanOrEqual(1);
    expect(e.edge.length).toBeGreaterThan(20);
  });

  it.each([...IMAGE_PAIRS, ...PDF_SIZE_PAIRS].map((p) => [p.slug] as const))("page %s: primary matches the page, and the entry is complete", (slug) => {
    const e = (PAIR_KEYWORD_MAP[slug] ?? PDF_SIZE_KEYWORD_MAP[slug])!;
    expect(e.primary).toBe((getImagePair(slug) ?? getPdfSizePair(slug))!.primaryKeyword);
    expect(["do", "learn", "look-up"]).toContain(e.intent);
    expect(TIERS).toContain(e.volume);
    expect(TIERS).toContain(e.difficulty);
    expect(Object.keys(SERP_CLUSTERS)).toContain(e.serp);
    expect(e.secondary.length, `${slug} secondary`).toBeGreaterThanOrEqual(5);
    expect(e.secondary.length, `${slug} secondary`).toBeLessThanOrEqual(15);
    expect(new Set(e.secondary).size).toBe(e.secondary.length);
    expect(e.secondary, `${slug} lists its own primary as secondary`).not.toContain(e.primary);
    expect(e.modifiers.length).toBeGreaterThanOrEqual(1);
    expect(e.edge.length).toBeGreaterThan(20);
  });

  it("no two tools or pair pages share a primary query, and none lists another's primary as secondary (no cannibalisation)", () => {
    const allEntries: [string, (typeof KEYWORD_MAP)[string]][] = [
      ...Object.entries(KEYWORD_MAP).map(([slug, e]): [string, (typeof KEYWORD_MAP)[string]] => [`tool:${slug}`, e]),
      ...Object.entries(PAIR_KEYWORD_MAP).map(([slug, e]): [string, (typeof KEYWORD_MAP)[string]] => [`pair:${slug}`, e]),
      ...Object.entries(PDF_SIZE_KEYWORD_MAP).map(([slug, e]): [string, (typeof KEYWORD_MAP)[string]] => [`size:${slug}`, e]),
    ];
    const owner = new Map<string, string>();
    for (const [id, e] of allEntries) {
      expect(owner.has(e.primary) ? `${e.primary} already owned by ${owner.get(e.primary)}` : "ok", id).toBe("ok");
      owner.set(e.primary, id);
    }
    for (const [id, e] of allEntries) {
      for (const s of e.secondary) {
        expect(owner.has(s) ? `${s} is the primary query of ${owner.get(s)}` : "ok", id).toBe("ok");
      }
    }
  });

  it("marks real searches once each, and only phrases the map uses", () => {
    expect(new Set(REAL_SEARCHES).size).toBe(REAL_SEARCHES.length);
    const used = new Set([KEYWORD_MAP, PAIR_KEYWORD_MAP, PDF_SIZE_KEYWORD_MAP].flatMap((m) => Object.values(m)).flatMap((e) => [e.primary, ...e.secondary]));
    for (const phrase of REAL_SEARCHES) expect(used.has(phrase), `${phrase} is not in the map`).toBe(true);
    expect(isRealSearch("gif maker")).toBe(true);
    expect(isRealSearch("a phrase nobody typed")).toBe(false);
  });

  it("states that the numbers are estimates", () => {
    const source = readFileSync(join(root, "packages/tools/src/seo/keyword-map.ts"), "utf8");
    expect(source).toMatch(/none of these numbers or lists is measured/i);
  });

  it("makes no claim a page could not honour", () => {
    const text = JSON.stringify({ KEYWORD_MAP, PAIR_KEYWORD_MAP, PDF_SIZE_KEYWORD_MAP });
    expect(text).not.toMatch(/gradient|blur|glow|backdrop-|self[- ]?host|rank #?1\b|guaranteed/i);
  });
});
