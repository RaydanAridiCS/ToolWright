/* eslint-disable @typescript-eslint/no-explicit-any -- the tests read arbitrary parsed JSON-LD */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATEGORIES, CATEGORY_CONTENT, IMAGE_PAIRS, PDF_SIZE_PAIRS, getTool, tools, toolsByCategory } from "@toolwright/tools";
import { GUIDES } from "../src/content/guides";
import { COMPARISON_DATA } from "../src/content/comparisons";
import { DISALLOWED_PATHS, SEARCH_AND_ANSWER_CRAWLERS, TRAINING_CRAWLERS, allowTrainingCrawlers } from "../src/lib/crawler-policy";
import { HOME_FAQ } from "../src/lib/home-faq";
import { buildSiteAtomFeed, getChangelogReleases } from "../src/lib/changelog";
import { buildLlmsFullTxt, buildLlmsTxt } from "../src/lib/llms";
import { formatLongDate, toolLastModified } from "../src/lib/lastmod";
import { cardPath, pageMetadata } from "../src/lib/seo";
import { shortLine } from "../src/lib/og-card";
import { SITE, absoluteUrl } from "../src/lib/site";
import { aboutPageLd, articleLd, breadcrumbLd, categoryLd, faqLd, howToLd, convertPageLd, organizationLd, toolLd, webPageLd, websiteLd } from "../src/lib/structured-data";

const BANNED = /gradient|blur|glow|backdrop-/i;
const INVENTED = /aggregaterating|ratingvalue|reviewcount|trusted by|millions of (users|people)|#1\b|guaranteed? (to )?rank/i;
const roundTrip = (data: unknown) => JSON.parse(JSON.stringify(data)) as Record<string, any>;

describe("site metadata", () => {
  it("the home title and description fit a results page", () => {
    expect(SITE.homeTitle.length).toBeLessThanOrEqual(60);
    expect(SITE.homeTitle.endsWith(SITE.name)).toBe(true);
    expect(SITE.metaDescription.length).toBeGreaterThanOrEqual(110);
    expect(SITE.metaDescription.length).toBeLessThanOrEqual(160);
  });

  it("no site-wide copy still quotes a stale tool count", () => {
    expect(`${SITE.description} ${SITE.metaDescription} ${SITE.homeTitle}`).not.toMatch(/\d+\+? (online |free )?tools/);
  });

  it("pageMetadata gives each page its own canonical URL, card text and image alt", () => {
    const m = pageMetadata({ title: "About Toolwright", description: "A description long enough to be useful here.", path: "/about", image: { path: "/x/opengraph-image", alt: "About card" } });
    expect(m.alternates?.canonical).toBe("/about");
    expect((m.openGraph as any).url).toBe(absoluteUrl("/about"));
    expect((m.openGraph as any).title).toBe("About Toolwright | Toolwright");
    expect((m.openGraph as any).images[0]).toMatchObject({ url: absoluteUrl("/x/opengraph-image"), width: 1200, height: 630, alt: "About card" });
    expect((m.twitter as any).images[0].alt).toBe("About card");
    const noindex = pageMetadata({ title: "Page not found", description: "Not found.", path: "/not-found", noindex: true });
    expect(noindex.robots).toMatchObject({ index: false, follow: false });
    expect(noindex.alternates).toBeUndefined();
    expect((m.twitter as any).site).toBeUndefined();
  });

  it("gives every page its own card at <path>/opengraph-image, with the type and size link-preview crawlers read", () => {
    const m = pageMetadata({ title: "Request a Tool", description: "A description long enough to be useful here.", path: "/requests" });
    expect((m.openGraph as any).images).toEqual([{ url: absoluteUrl("/requests/opengraph-image"), type: "image/png", width: 1200, height: 630, alt: "Toolwright: Request a Tool", ...(SITE.url.startsWith("https://") ? { secureUrl: absoluteUrl("/requests/opengraph-image") } : {}) }]);
    expect((m.twitter as any).card).toBe("summary_large_image");
    expect((m.twitter as any).images[0].url).toBe(absoluteUrl("/requests/opengraph-image"));
    expect(cardPath("/")).toBe("/opengraph-image");
    expect(cardPath("/guides/merge-pdf-files")).toBe("/guides/merge-pdf-files/opengraph-image");
  });

  it("marks guides as articles with their real dates, and everything else as a website", () => {
    const g = pageMetadata({ title: "Guide", description: "A description long enough to be useful here.", path: "/guides/x", article: { published: "2026-10-01", updated: "2026-10-20" } });
    expect(g.openGraph).toMatchObject({ type: "article", publishedTime: "2026-10-01", modifiedTime: "2026-10-20" });
    expect(pageMetadata({ title: "t", description: "d", path: "/about" }).openGraph).toMatchObject({ type: "website" });
  });

  it("shortens a card tagline at a word and never past the limit", () => {
    expect(shortLine("short enough")).toBe("short enough");
    const long = "word ".repeat(60);
    const out = shortLine(long, 50);
    expect(out.length).toBeLessThanOrEqual(50);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/wor…$/);
    // With a sentence that fits, it ends there instead of mid-thought.
    const two = "Merge, split and compress PDFs in your browser. No upload and no sign-up. Files never leave your device at all.";
    expect(shortLine(two, 90)).toBe("Merge, split and compress PDFs in your browser. No upload and no sign-up.");
  });
});

describe("structured data", () => {
  it.each(tools.map((t) => [t.slug, t] as const))("%s: WebApplication has what Google and answer engines read", (_slug, tool) => {
    const ld = roundTrip(toolLd(tool));
    expect(ld["@type"]).toBe("WebApplication");
    expect(ld.name).toBe(tool.name);
    expect(ld.url).toBe(absoluteUrl(`/tools/${tool.slug}`));
    expect(ld.description).toBe(tool.seoDescription);
    expect(ld.applicationCategory).toMatch(/Application$/);
    expect(ld.operatingSystem).toBe("Any");
    expect(ld.isAccessibleForFree).toBe(true);
    expect(ld.offers).toEqual({ "@type": "Offer", price: "0", priceCurrency: "USD" });
    expect(ld.browserRequirements).toBeTruthy();
    expect(ld.featureList.length).toBeGreaterThanOrEqual(3);
    expect(ld.publisher).toMatchObject({ "@type": "Organization", "@id": `${SITE.url}/#organization`, name: "Toolwright" });
    expect(JSON.stringify(ld)).not.toMatch(INVENTED);
  });

  it("the WebApplication carries the same dateModified the page shows and the sitemap lists", () => {
    for (const tool of tools) {
      const date = toolLastModified(tool.slug);
      expect(date, tool.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(roundTrip(toolLd(tool)).dateModified, tool.slug).toBe(date);
    }
    expect(formatLongDate("2026-12-13")).toBe("13 December 2026");
  });

  it("FAQPage and HowTo match the visible text exactly", () => {
    for (const tool of tools) {
      const faq = roundTrip(faqLd(tool.faq ?? []));
      expect(faq.mainEntity.map((q: any) => [q.name, q.acceptedAnswer.text])).toEqual((tool.faq ?? []).map((f) => [f.question, f.answer]));
      const how = roundTrip(howToLd(`How to use ${tool.name}`, tool.howTo ?? []));
      expect(how.step.map((s: any) => s.text)).toEqual(tool.howTo ?? []);
      expect(how.step.map((s: any) => s.position)).toEqual((tool.howTo ?? []).map((_, i) => i + 1));
    }
  });

  it("breadcrumbs use absolute URLs and run from the home page", () => {
    const ld = roundTrip(breadcrumbLd([{ name: "Home", path: "/" }, { name: "PDF", path: "/category/pdf" }]));
    expect(ld.itemListElement.map((i: any) => i.item)).toEqual([absoluteUrl("/"), absoluteUrl("/category/pdf")]);
    expect(ld.itemListElement.map((i: any) => i.position)).toEqual([1, 2]);
  });

  it("category pages list every tool of the drawer in an ItemList", () => {
    for (const c of CATEGORIES) {
      const list = toolsByCategory(c.id);
      const ld = roundTrip(categoryLd(c, list));
      expect(ld.mainEntity.numberOfItems).toBe(list.length);
      expect(ld.mainEntity.itemListElement.map((i: any) => i.url)).toEqual(list.map((t) => absoluteUrl(`/tools/${t.slug}`)));
      const faq = roundTrip(faqLd(CATEGORY_CONTENT[c.id].faq));
      expect(faq.mainEntity.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("the home page carries an Organization with the repository and a WebSite with a real search URL", () => {
    const org = roundTrip(organizationLd());
    expect(org.sameAs).toContain(SITE.repo);
    expect(org.sameAs).toEqual(expect.arrayContaining(["https://www.youtube.com/@tool_wright", "https://www.instagram.com/tool_wright/", "https://www.tiktok.com/@tool_wright"]));
    // @toolwright on Instagram belongs to someone else: only the brand's own @tool_wright profiles belong here.
    expect(org.sameAs.join(" ")).not.toMatch(/@toolwright\b|instagram\.com\/toolwright\b/);
    expect(org["@id"]).toBe(`${SITE.url}/#organization`);
    expect(org.alternateName).toContain("Tool Wright");
    const site = roundTrip(websiteLd());
    expect(site.alternateName).toContain("Tool Wright");
    expect(site.potentialAction.target).toBe(`${absoluteUrl("/tools")}?q={search_term_string}`);
    expect(JSON.stringify([org, site])).not.toMatch(INVENTED);
  });

  it("the home FAQ is valid and honest", () => {
    for (const f of HOME_FAQ) {
      expect(f.question.endsWith("?")).toBe(true);
      expect(f.answer.length).toBeGreaterThan(40);
    }
    expect(JSON.stringify(HOME_FAQ)).not.toMatch(/self[- ]?host|gradient|blur|glow|backdrop-/i);
  });

  it("static page builders produce AboutPage and WebPage linked to the site and organization", () => {
    const about = roundTrip(aboutPageLd({ name: "About Toolwright", description: "About the site.", path: "/about" }));
    expect(about).toMatchObject({
      "@context": "https://schema.org",
      "@type": "AboutPage",
      name: "About Toolwright",
      description: "About the site.",
      url: absoluteUrl("/about"),
      inLanguage: "en",
      isPartOf: { "@id": `${SITE.url}/#website` },
      mainEntity: { "@id": `${SITE.url}/#organization` },
    });

    const page = roundTrip(webPageLd({ name: "How privacy works", description: "Privacy details.", path: "/privacy" }));
    expect(page).toMatchObject({
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: "How privacy works",
      description: "Privacy details.",
      url: absoluteUrl("/privacy"),
      inLanguage: "en",
      isPartOf: { "@id": `${SITE.url}/#website` },
    });
    expect(page.mainEntity).toBeUndefined();
    expect(JSON.stringify([about, page])).not.toMatch(INVENTED);
  });

  it("conversion pages emit valid WebApplication JSON-LD", () => {
    for (const pair of [...IMAGE_PAIRS, ...PDF_SIZE_PAIRS]) {
      const pdf = PDF_SIZE_PAIRS.some((p) => p.slug === pair.slug);
      const ld = roundTrip(convertPageLd(pair, pdf ? "pdf" : "image"));
      expect(ld["@type"]).toBe("WebApplication");
      expect(ld.name).toBe(pair.name);
      expect(ld.url).toBe(absoluteUrl(`/convert/${pair.slug}`));
      expect(ld.description).toBe(pair.seoDescription);
      expect(ld.applicationCategory).toBe(pdf ? "BusinessApplication" : "MultimediaApplication");
      expect(ld.isAccessibleForFree).toBe(true);
      expect(ld.offers).toEqual({ "@type": "Offer", price: "0", priceCurrency: "USD" });
      expect(JSON.stringify(ld)).not.toMatch(INVENTED);
    }
  });

  it("sitemap gives every indexable page a real date, including /requests", async () => {
    const entries = (await import("../src/app/sitemap")).default();
    expect(entries.length).toBeGreaterThan(100);
    for (const entry of entries) {
      expect(entry.lastModified, entry.url).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(entries.find((e) => e.url === absoluteUrl("/requests"))?.lastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const pair of [...IMAGE_PAIRS, ...PDF_SIZE_PAIRS]) {
      expect(entries.find((e) => e.url === absoluteUrl(`/convert/${pair.slug}`))?.lastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(entries.find((e) => e.url === absoluteUrl("/changelog"))?.lastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(entries.find((e) => e.url === absoluteUrl("/compare"))?.lastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const comp of COMPARISON_DATA.competitors) {
      expect(entries.find((e) => e.url === absoluteUrl(`/compare/${comp.id}`))?.lastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("guides", () => {
  it("have unique slugs, titles and descriptions inside the length bands", () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    expect(new Set(GUIDES.map((g) => g.seoTitle)).size).toBe(GUIDES.length);
    for (const g of GUIDES) {
      expect(g.slug, g.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(g.seoTitle.length, g.slug).toBeGreaterThanOrEqual(25);
      expect(g.seoTitle.length, g.slug).toBeLessThanOrEqual(47);
      expect(g.seoTitle, g.slug).not.toMatch(/toolwright/i);
      expect(g.seoDescription.length, `${g.slug} description ${g.seoDescription.length}`).toBeGreaterThanOrEqual(110);
      expect(g.seoDescription.length, `${g.slug} description ${g.seoDescription.length}`).toBeLessThanOrEqual(160);
      expect(g.answer.length, g.slug).toBeGreaterThanOrEqual(150);
    }
  });

  it("carry true dates, real tools and real content", () => {
    for (const g of GUIDES) {
      expect(g.published, g.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(g.updated >= g.published, g.slug).toBe(true);
      expect(new Date(`${g.updated}T00:00:00Z`).getTime(), g.slug).toBeLessThanOrEqual(Date.now() + 86_400_000);
      expect(g.tools.length).toBeGreaterThanOrEqual(1);
      for (const slug of g.tools) expect(getTool(slug), `${g.slug} -> ${slug}`).toBeDefined();
      const toolBlocks = g.sections.flatMap((s) => s.blocks).filter((b) => b.type === "tool");
      expect(toolBlocks.length, `${g.slug} links to a tool`).toBeGreaterThanOrEqual(1);
      for (const b of toolBlocks) expect(g.tools).toContain((b as { slug: string }).slug);
      for (const b of g.sections.flatMap((s) => s.blocks)) {
        if (b.type === "link") expect(b.href, `${g.slug} link`).toMatch(/^(\/[a-z0-9/-]*|https:\/\/\S+)$/);
      }
      const words = JSON.stringify(g.sections).split(/\s+/).length;
      expect(words, `${g.slug} has ${words} words`).toBeGreaterThanOrEqual(350);
      expect(g.sections.length).toBeGreaterThanOrEqual(3);
      expect(g.faq.length).toBeGreaterThanOrEqual(2);
      for (const f of g.faq) expect(f.question.endsWith("?")).toBe(true);
    }
  });

  it("use no banned design words, self-hosting copy or invented claims", () => {
    for (const g of GUIDES) {
      const text = JSON.stringify(g);
      expect(text, g.slug).not.toMatch(BANNED);
      expect(text, g.slug).not.toMatch(INVENTED);
      expect(text, g.slug).not.toMatch(/self[- ]?host/i);
    }
  });

  it("Article markup carries the real dates and an Organization author", () => {
    for (const g of GUIDES) {
      const ld = roundTrip(articleLd({ title: g.h1, description: g.seoDescription, path: `/guides/${g.slug}`, published: g.published, updated: g.updated }));
      expect(ld["@type"]).toBe("Article");
      expect(ld.datePublished).toBe(g.published);
      expect(ld.dateModified).toBe(g.updated);
      expect(ld.author).toMatchObject({ "@type": "Organization", "@id": `${SITE.url}/#organization`, name: "Toolwright" });
    }
  });
});

describe("crawler policy", () => {
  it("always allows search and answer crawlers, and names the training crawlers", () => {
    for (const bot of ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "PerplexityBot"]) expect(SEARCH_AND_ANSWER_CRAWLERS).toContain(bot);
    for (const bot of ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Applebot-Extended"]) expect(TRAINING_CRAWLERS).toContain(bot);
    expect(DISALLOWED_PATHS).toContain("/api/");
  });

  it("allows training crawlers by default and blocks them with TOOLWRIGHT_AI_TRAINING=block", () => {
    expect(allowTrainingCrawlers({})).toBe(true);
    expect(allowTrainingCrawlers({ TOOLWRIGHT_AI_TRAINING: "allow" })).toBe(true);
    expect(allowTrainingCrawlers({ TOOLWRIGHT_AI_TRAINING: "block" })).toBe(false);
    expect(allowTrainingCrawlers({ TOOLWRIGHT_AI_TRAINING: "BLOCK" })).toBe(false);
  });

  it("robots.txt repeats the API block in every named group and lists the sitemap", async () => {
    const robots = (await import("../src/app/robots")).default();
    const rules = robots.rules as { userAgent: string; allow?: string; disallow?: string | string[] }[];
    const byAgent = new Map(rules.map((r) => [r.userAgent, r]));
    for (const bot of [...SEARCH_AND_ANSWER_CRAWLERS, ...TRAINING_CRAWLERS]) expect(byAgent.has(bot), bot).toBe(true);
    for (const bot of SEARCH_AND_ANSWER_CRAWLERS) expect(byAgent.get(bot)!.disallow).toContain("/api/");
    expect(robots.sitemap).toBe(absoluteUrl("/sitemap.xml"));
  });
});

describe("llms.txt", () => {
  const short = buildLlmsTxt();
  const full = buildLlmsFullTxt();

  it("is a Markdown index with the title, a summary, every category and the full file", () => {
    expect(short.startsWith("# Toolwright\n")).toBe(true);
    expect(short).toContain("\n> ");
    for (const c of CATEGORIES) expect(short).toContain(absoluteUrl(`/category/${c.id}`));
    expect(short).toContain(absoluteUrl("/llms-full.txt"));
    for (const g of GUIDES) expect(short).toContain(absoluteUrl(`/guides/${g.slug}`));
    for (const p of [...IMAGE_PAIRS, ...PDF_SIZE_PAIRS]) expect(short).toContain(absoluteUrl(`/convert/${p.slug}`));
    expect(short).toContain(absoluteUrl("/changelog"));
    expect(short).toContain(absoluteUrl("/compare"));
    for (const comp of COMPARISON_DATA.competitors) {
      expect(short, comp.id).toContain(absoluteUrl(`/compare/${comp.id}`));
      expect(full, comp.id).toContain(absoluteUrl(`/compare/${comp.id}`));
    }
    expect(short).toContain(absoluteUrl("/feed.xml"));
  });

  it("the full file lists every tool with its answer", () => {
    for (const t of tools) {
      expect(full, t.slug).toContain(absoluteUrl(`/tools/${t.slug}`));
      expect(full, t.slug).toContain(t.answer ?? t.description);
    }
    for (const p of [...IMAGE_PAIRS, ...PDF_SIZE_PAIRS]) {
      expect(full, p.slug).toContain(absoluteUrl(`/convert/${p.slug}`));
      expect(full, p.slug).toContain(p.answer);
    }
  });

  it("the full file carries each tool's good-to-know facts and common uses", () => {
    for (const t of tools) {
      for (const f of t.goodToKnow ?? []) expect(full, `${t.slug} ${f.label}`).toContain(`- ${f.label}: ${f.text}`);
      for (const u of t.uses ?? []) expect(full, `${t.slug} use`).toContain(`- ${u}`);
    }
  });

  it("states only true, non-promotional things", () => {
    for (const text of [short, full]) {
      expect(text).not.toMatch(BANNED);
      expect(text).not.toMatch(INVENTED);
      expect(text).not.toMatch(/self[- ]?host/i);
    }
    expect(short).toContain(`${tools.length} online tools`);
  });
});

describe("changelog and Atom feed", () => {
  it("parses CHANGELOG.md releases and links mentioned tools", () => {
    const releases = getChangelogReleases();
    expect(releases.length).toBeGreaterThanOrEqual(2);
    const json = JSON.stringify(releases);
    expect(json).toContain("/tools/powerpoint-to-markdown");
    expect(json).toContain("/tools/merge-pdf");
  });

  it("builds a valid Atom 1.0 feed listing every guide and changelog release with no tracking params", () => {
    const xml = buildSiteAtomFeed();
    expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"')).toBe(true);
    expect(xml).toContain(`href="${absoluteUrl("/feed.xml")}"`);
    expect(xml).not.toMatch(/utm_|fbclid|gclid/i);
    for (const g of GUIDES) expect(xml).toContain(`<link rel="alternate" type="text/html" href="${absoluteUrl(`/guides/${g.slug}`)}" />`);
    for (const r of getChangelogReleases()) expect(xml).toContain(`<link rel="alternate" type="text/html" href="${absoluteUrl(`/changelog#${r.id}`)}" />`);
  });
});

describe("internal links in page source", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
    });

  it("every literal /guides/, /tools/, /convert/, /category/ and /compare/ link in apps/web/src points to a real slug", () => {
    const valid = {
      guides: new Set(GUIDES.map((g) => g.slug)),
      tools: new Set(tools.map((t) => t.slug)),
      convert: new Set([...IMAGE_PAIRS, ...PDF_SIZE_PAIRS].map((p) => p.slug)),
      category: new Set(CATEGORIES.map((c) => c.id)),
      compare: new Set(COMPARISON_DATA.competitors.map((c) => c.id)),
    };
    const srcRoot = path.resolve(import.meta.dirname, "../src");
    const files = walk(srcRoot);
    const linkPattern = /(["'`])\/(guides|tools|convert|category|compare)\/([a-z0-9-]+)(?=[#?"'`/])/g;
    const broken: string[] = [];
    let checked = 0;

    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(linkPattern)) {
        const group = match[2] as keyof typeof valid;
        const slug = match[3] as string;
        if (slug === "opengraph-image") continue;
        checked++;
        if (!valid[group].has(slug)) {
          broken.push(`${path.relative(srcRoot, file)} -> /${group}/${slug}`);
        }
      }
    }

    expect(checked).toBeGreaterThan(0);
    expect(broken).toEqual([]);
  });
});
