import { describe, expect, it } from "vitest";
import { CATEGORIES, getTool, tools } from "../src";

/**
 * The search-facing copy of every tool: one primary query each, a unique title and description, an answer-first
 * summary, and FAQ and steps for every page. Lengths are the bands search engines show without cutting.
 */

const BRAND = /toolwright/i;
const BANNED = /gradient|blur|glow|backdrop-/i;
const INVENTED = /aggregaterating|ratingvalue|trusted by|millions of (users|people)|#1\b|number one|guaranteed? (to )?rank/i;
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

describe("SEO fields", () => {
  it("every tool has all four SEO fields", () => {
    for (const t of tools) {
      expect(t.primaryKeyword, `${t.slug} primaryKeyword`).toBeTruthy();
      expect(t.seoTitle, `${t.slug} seoTitle`).toBeTruthy();
      expect(t.seoDescription, `${t.slug} seoDescription`).toBeTruthy();
      expect(t.answer, `${t.slug} answer`).toBeTruthy();
    }
  });

  it.each(tools.map((t) => [t.slug, t] as const))("%s: title, description and answer are within their bands", (slug, t) => {
    const title = t.seoTitle ?? "";
    // The page adds " | Toolwright" (13 characters), so 47 keeps the full title at 60 or less.
    expect(title.length, `${slug} title length ${title.length}`).toBeGreaterThanOrEqual(25);
    expect(title.length, `${slug} title length ${title.length}`).toBeLessThanOrEqual(47);
    expect(title, `${slug} title repeats the brand`).not.toMatch(BRAND);
    expect(title.toLowerCase(), `${slug} title lacks the primary keyword`).toContain(t.primaryKeyword);

    const desc = t.seoDescription ?? "";
    expect(desc.length, `${slug} description length ${desc.length}`).toBeGreaterThanOrEqual(110);
    expect(desc.length, `${slug} description length ${desc.length}`).toBeLessThanOrEqual(160);
    expect(desc, `${slug} description repeats the brand`).not.toMatch(BRAND);

    const answer = t.answer ?? "";
    expect(answer.length, `${slug} answer length ${answer.length}`).toBeGreaterThanOrEqual(80);
    expect(answer.length, `${slug} answer length ${answer.length}`).toBeLessThanOrEqual(320);
    const answerWords = new Set(words(`${t.name} ${answer}`));
    for (const w of words(t.primaryKeyword ?? "")) expect(answerWords.has(w), `${slug} answer lacks "${w}"`).toBe(true);
  });

  it("primary keywords are lower case, short and unique (one query per page)", () => {
    const seen = new Map<string, string>();
    for (const t of tools) {
      const k = t.primaryKeyword ?? "";
      expect(k, t.slug).toBe(k.toLowerCase().trim());
      expect(words(k).length, `${t.slug} keyword "${k}"`).toBeGreaterThanOrEqual(1);
      expect(words(k).length, `${t.slug} keyword "${k}"`).toBeLessThanOrEqual(6);
      expect(seen.has(k), `"${k}" is the primary keyword of both ${seen.get(k)} and ${t.slug}`).toBe(false);
      seen.set(k, t.slug);
    }
  });

  it("titles and descriptions are unique", () => {
    const titles = tools.map((t) => (t.seoTitle ?? "").toLowerCase());
    const descriptions = tools.map((t) => (t.seoDescription ?? "").toLowerCase());
    expect(new Set(titles).size).toBe(tools.length);
    expect(new Set(descriptions).size).toBe(tools.length);
  });

  it("a page's keyword does not appear in another page's title as its own first words", () => {
    // Two pages starting with the same phrase would compete for the same query.
    const starts = tools.map((t) => (t.seoTitle ?? "").toLowerCase().split(/[:,]/)[0]!.trim());
    const dupes = starts.filter((s, i) => starts.indexOf(s) !== i);
    expect(dupes).toEqual([]);
  });

  it("file tools say the work is local in their search description", () => {
    for (const t of tools.filter((x) => x.category === "pdf" || x.category === "image" || x.category === "audio-video")) {
      expect(/upload|browser|device|private|local/i.test(t.seoDescription ?? ""), t.slug).toBe(true);
    }
  });

  it("every tool has a how-to and at least three FAQs (four for popular tools)", () => {
    for (const t of tools) {
      expect(t.howTo?.length ?? 0, `${t.slug} howTo`).toBeGreaterThanOrEqual(3);
      const minFaq = t.popular ? 4 : 3;
      expect(t.faq?.length ?? 0, `${t.slug} faq`).toBeGreaterThanOrEqual(minFaq);
      const questions = (t.faq ?? []).map((f) => f.question.toLowerCase());
      expect(new Set(questions).size, `${t.slug} repeats a question`).toBe(questions.length);
      for (const f of t.faq ?? []) {
        expect(f.question.endsWith("?")).toBe(true);
        expect(f.answer.length, `${t.slug}: ${f.question}`).toBeLessThanOrEqual(600);
      }
    }
  });

  it("popular tools have 2-5 good-to-know facts and 3-5 common uses; no other tool is required to", () => {
    for (const t of tools) {
      if (t.popular) {
        expect(t.goodToKnow, `${t.slug} goodToKnow`).toBeDefined();
        expect(t.uses, `${t.slug} uses`).toBeDefined();
      }
      if (t.goodToKnow) {
        expect(t.goodToKnow.length, `${t.slug} goodToKnow count`).toBeGreaterThanOrEqual(2);
        expect(t.goodToKnow.length, `${t.slug} goodToKnow count`).toBeLessThanOrEqual(5);
        const labels = t.goodToKnow.map((f) => f.label.toLowerCase());
        expect(new Set(labels).size, `${t.slug} repeats a label`).toBe(labels.length);
        for (const f of t.goodToKnow) {
          expect(f.label.length, `${t.slug} label "${f.label}"`).toBeGreaterThanOrEqual(3);
          expect(f.label.length, `${t.slug} label "${f.label}"`).toBeLessThanOrEqual(20);
          expect(f.text.length, `${t.slug} ${f.label} length ${f.text.length}`).toBeGreaterThanOrEqual(30);
          expect(f.text.length, `${t.slug} ${f.label} length ${f.text.length}`).toBeLessThanOrEqual(320);
          expect(/[.!?]$/.test(f.text), `${t.slug} ${f.label} should end with a full stop`).toBe(true);
          // A measurement must say when it was taken.
          if (/^measured$/i.test(f.label)) expect(f.text, `${t.slug} Measured needs a date`).toMatch(/\b20\d{2}\b/);
        }
      }
      if (t.uses) {
        expect(t.uses.length, `${t.slug} uses count`).toBeGreaterThanOrEqual(3);
        expect(t.uses.length, `${t.slug} uses count`).toBeLessThanOrEqual(5);
        expect(new Set(t.uses.map((u) => u.toLowerCase())).size, `${t.slug} repeats a use`).toBe(t.uses.length);
        for (const u of t.uses) {
          expect(u.length, `${t.slug} use "${u}"`).toBeGreaterThanOrEqual(20);
          expect(u.length, `${t.slug} use "${u}"`).toBeLessThanOrEqual(140);
          expect(/[.]$/.test(u), `${t.slug} use "${u}" should end with a full stop`).toBe(true);
        }
      }
    }
  });

  it("every tool has a next step pointing at a real, different tool with a descriptive sentence", () => {
    for (const t of tools) {
      expect(t.nextStep, `${t.slug} nextStep`).toBeDefined();
      if (!t.nextStep) continue;
      expect(getTool(t.nextStep.slug), `${t.slug} nextStep`).toBeDefined();
      expect(t.nextStep.slug).not.toBe(t.slug);
      expect(t.nextStep.text.length).toBeGreaterThanOrEqual(15);
      expect(t.nextStep.text.length).toBeLessThanOrEqual(120);
    }
  });

  it("a page whose name has two meanings points at the tool for the other one, and that tool points back", () => {
    const pairs = tools.filter((t) => t.otherMeaning);
    expect(pairs.map((t) => t.slug).sort()).toEqual(["compress-pdf", "resize-pdf"]);
    for (const t of pairs) {
      expect(getTool(t.otherMeaning!.slug)?.otherMeaning?.slug, t.slug).toBe(t.slug);
      expect(t.otherMeaning!.text.length, t.slug).toBeGreaterThanOrEqual(40);
      expect(t.otherMeaning!.text.length, t.slug).toBeLessThanOrEqual(140);
    }
  });

  it("uses no banned design words, no self-hosting copy and no invented ratings in any SEO copy", () => {
    for (const t of tools) {
      const text = JSON.stringify({ ...t, icon: undefined });
      expect(text, `${t.slug} design words`).not.toMatch(BANNED);
      expect(text, `${t.slug} invented claims`).not.toMatch(INVENTED);
      expect(text, `${t.slug} self-host`).not.toMatch(/self[- ]?host/i);
    }
  });

  it("every category has tools to describe", () => {
    for (const c of CATEGORIES) expect(tools.some((t) => t.category === c.id)).toBe(true);
  });
});

describe("category landing copy", () => {
  it.each(CATEGORIES.map((c) => [c.id] as const))("%s has a titled, described, 100 to 200 word intro", async (id) => {
    const { CATEGORY_CONTENT } = await import("../src");
    const c = CATEGORY_CONTENT[id];
    expect(c.seoTitle.length).toBeGreaterThanOrEqual(25);
    expect(c.seoTitle.length).toBeLessThanOrEqual(47);
    expect(c.seoTitle).not.toMatch(BRAND);
    expect(c.seoDescription.length).toBeGreaterThanOrEqual(110);
    expect(c.seoDescription.length).toBeLessThanOrEqual(160);
    const count = words(c.intro.join(" ")).length;
    expect(count, `${id} intro has ${count} words`).toBeGreaterThanOrEqual(100);
    expect(count, `${id} intro has ${count} words`).toBeLessThanOrEqual(200);
    expect(JSON.stringify(c)).not.toMatch(BANNED);
    expect(JSON.stringify(c)).not.toMatch(INVENTED);
    expect(JSON.stringify(c)).not.toMatch(/self[- ]?host/i);
    expect(c.mostUsed.length, `${id} mostUsed`).toBeGreaterThanOrEqual(1);
    expect(c.mostUsed.length, `${id} mostUsed`).toBeLessThanOrEqual(6);
    expect(new Set(c.mostUsed).size, `${id} duplicate mostUsed`).toBe(c.mostUsed.length);
    for (const slug of c.mostUsed) {
      const t = getTool(slug);
      expect(t, `${id} mostUsed ${slug}`).toBeDefined();
      expect(t?.category, `${id} mostUsed ${slug} wrong category`).toBe(id);
    }
    expect(c.faq.length, `${id} faq`).toBeGreaterThanOrEqual(3);
    expect(c.faq.length, `${id} faq`).toBeLessThanOrEqual(5);
    const questions = c.faq.map((f) => f.question.toLowerCase());
    expect(new Set(questions).size, `${id} duplicate faq`).toBe(questions.length);
    for (const f of c.faq) {
      expect(f.question.endsWith("?"), `${id}: ${f.question}`).toBe(true);
      expect(f.answer.length, `${id}: ${f.question}`).toBeLessThanOrEqual(600);
    }
  });
  it("titles and descriptions are unique across categories", async () => {
    const { CATEGORY_CONTENT } = await import("../src");
    const all = Object.values(CATEGORY_CONTENT);
    expect(new Set(all.map((c) => c.seoTitle)).size).toBe(all.length);
    expect(new Set(all.map((c) => c.seoDescription)).size).toBe(all.length);
  });
});

describe("conversion pages (image formats and PDF paper sizes)", () => {
  it("each page has unique titles, descriptions, keywords and its own FAQs", async () => {
    const { IMAGE_PAIRS, PDF_SIZE_PAIRS, getImagePair, getPdfSizePair } = await import("../src");
    expect(IMAGE_PAIRS.length).toBe(6);
    expect(PDF_SIZE_PAIRS.map((p) => p.slug)).toEqual(["pdf-to-a4", "a3-to-a4-pdf", "a4-to-a5-pdf", "letter-to-a4-pdf", "a4-to-letter-pdf"]);
    const pages = [...IMAGE_PAIRS, ...PDF_SIZE_PAIRS];
    expect(new Set(pages.map((p) => p.slug)).size).toBe(pages.length);
    const find = (slug: string) => getImagePair(slug) ?? getPdfSizePair(slug);

    const allPrimaries = [...tools.map((t) => t.primaryKeyword), ...pages.map((p) => p.primaryKeyword)];
    expect(new Set(allPrimaries).size).toBe(allPrimaries.length);

    const allTitles = [...tools.map((t) => t.seoTitle), ...pages.map((p) => p.seoTitle)];
    expect(new Set(allTitles).size).toBe(allTitles.length);

    const allDescriptions = [...tools.map((t) => t.seoDescription), ...pages.map((p) => p.seoDescription)];
    expect(new Set(allDescriptions).size).toBe(allDescriptions.length);

    const allStarts = [...tools.map((t) => t.seoTitle ?? ""), ...pages.map((p) => p.seoTitle)].map((s) => s.toLowerCase().split(/[:,]/)[0]!.trim());
    expect(allStarts.filter((s, i) => allStarts.indexOf(s) !== i)).toEqual([]);

    for (const p of pages) {
      expect(p.seoTitle.length, p.slug).toBeGreaterThanOrEqual(25);
      expect(p.seoTitle.length, p.slug).toBeLessThanOrEqual(47);
      expect(p.seoTitle, p.slug).not.toMatch(BRAND);
      expect(p.seoTitle.toLowerCase(), p.slug).toContain(p.primaryKeyword);
      const answerWords = new Set(words(`${p.name} ${p.answer}`));
      for (const w of words(p.primaryKeyword)) expect(answerWords.has(w), `${p.slug} answer lacks "${w}"`).toBe(true);
      expect(p.seoDescription.length, p.slug).toBeGreaterThanOrEqual(110);
      expect(p.seoDescription.length, p.slug).toBeLessThanOrEqual(160);
      expect(/upload|browser|device|private|local/i.test(p.seoDescription), p.slug).toBe(true);
      expect(p.answer.length, p.slug).toBeGreaterThanOrEqual(80);
      expect(p.answer.length, p.slug).toBeLessThanOrEqual(320);
      expect(p.howTo.length, p.slug).toBe(3);
      expect(p.faq.length, p.slug).toBeGreaterThanOrEqual(4);
      const questions = p.faq.map((f) => f.question.toLowerCase());
      expect(new Set(questions).size, p.slug).toBe(questions.length);
      for (const f of p.faq) {
        expect(f.question.endsWith("?"), `${p.slug}: ${f.question}`).toBe(true);
        expect(f.answer.length, `${p.slug}: ${f.question}`).toBeLessThanOrEqual(600);
      }
      for (const rel of p.relatedPairs) {
        expect(find(rel), `${p.slug} -> ${rel}`).toBeDefined();
        expect(rel).not.toBe(p.slug);
      }
      const text = JSON.stringify(p);
      expect(text, p.slug).not.toMatch(BANNED);
      expect(text, p.slug).not.toMatch(INVENTED);
      expect(text, p.slug).not.toMatch(/self[- ]?host/i);
    }
  });

  it("no PDF paper-size page repeats a question or a paragraph of another", async () => {
    const { PDF_SIZE_PAIRS, getTool: find } = await import("../src");
    const texts = PDF_SIZE_PAIRS.flatMap((p) => [p.answer, ...p.details.paragraphs, ...Object.values(p.choose), ...p.faq.map((f) => f.question), ...p.faq.map((f) => f.answer)]);
    expect(texts.filter((t, i) => texts.indexOf(t) !== i)).toEqual([]);
    for (const p of PDF_SIZE_PAIRS) if (p.instead) expect(find(p.instead.slug), p.slug).toBeDefined();
  });
});
