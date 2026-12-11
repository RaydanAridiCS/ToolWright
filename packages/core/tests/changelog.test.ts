import { describe, expect, it } from "vitest";
import { createToolLinker, parseChangelog } from "../src/changelog";
import { buildAtomFeed, escapeXml } from "../src/atom-feed";

describe("parseChangelog", () => {
  it("parses dated and undated releases, subsections and strips raw HTML", () => {
    const md = [
      "# Changelog",
      "",
      "Intro paragraph.",
      "",
      "## [Unreleased]",
      "",
      "### Added: Merge PDF",
      "",
      "- **New tool: `/tools/merge-pdf`.** Joins PDFs locally. <script>alert(1)</script>",
      "",
      "## [0.2.0] - 2026-12-01",
      "",
      "### Fixed: Split PDF",
      "",
      "- Improved Split PDF speed.",
      "",
      "## [0.1.0]",
      "",
      "Initial release.",
    ].join("\n");

    const releases = parseChangelog(md);
    expect(releases).toHaveLength(3);
    expect(releases[0]).toMatchObject({ id: "unreleased", version: "Unreleased", date: null });
    expect(releases[0]!.sections).toHaveLength(1);
    expect(releases[0]!.sections[0]!.heading).toBe("Added: Merge PDF");
    expect(JSON.stringify(releases[0])).not.toContain("<script>");

    expect(releases[1]).toMatchObject({ id: "0-2-0", version: "0.2.0", date: "2026-12-01" });
    expect(releases[2]).toMatchObject({ id: "0-1-0", version: "0.1.0", date: null });
    expect(releases[2]!.summary).toBe("Initial release.");
  });
});

describe("createToolLinker", () => {
  it("links /tools/<slug> code spans and exact tool names without touching external links", () => {
    const linker = createToolLinker([
      { slug: "merge-pdf", name: "Merge PDF" },
      { slug: "pdf-organizer", name: "PDF Page Organizer" },
    ]);

    const linked = linker.linkInlines([
      { text: "New tool: " },
      { text: "/tools/merge-pdf", code: true },
      { text: ". Also improved PDF Page Organizer and Merge PDF. " },
      { text: "Merge PDF docs", href: "https://example.com" },
      { text: " and " },
      { text: "/tools/unknown-tool", code: true },
    ]);

    expect(linked).toEqual([
      { text: "New tool: " },
      { text: "/tools/merge-pdf", code: true, href: "/tools/merge-pdf" },
      { text: ". Also improved ", br: undefined },
      { text: "PDF Page Organizer", href: "/tools/pdf-organizer", br: undefined },
      { text: " and ", br: undefined },
      { text: "Merge PDF", href: "/tools/merge-pdf", br: undefined },
      { text: ". " },
      { text: "Merge PDF docs", href: "https://example.com" },
      { text: " and " },
      { text: "/tools/unknown-tool", code: true },
    ]);
  });
});

describe("buildAtomFeed", () => {
  it("builds valid, escaped Atom 1.0 XML sorted newest-first", () => {
    expect(escapeXml(`a & b < c > d "e" 'f'`)).toBe("a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;");
    const xml = buildAtomFeed({
      id: "https://toolwright.com/feed.xml",
      title: "Toolwright",
      subtitle: "Guides & releases",
      siteUrl: "https://toolwright.com",
      feedUrl: "https://toolwright.com/feed.xml",
      authorName: "Toolwright",
      authorUri: "https://toolwright.com",
      entries: [
        {
          id: "https://toolwright.com/guides/older",
          title: "Older guide",
          link: "https://toolwright.com/guides/older",
          published: "2026-10-31",
          updated: "2026-10-31",
          summary: "Summary <1> & more.",
          category: "guide",
        },
        {
          id: "https://toolwright.com/changelog#unreleased",
          title: "Changelog: Unreleased",
          link: "https://toolwright.com/changelog#unreleased",
          updated: "2026-12-11",
          summary: "Latest changes.",
          category: "changelog",
        },
      ],
    });

    expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"')).toBe(true);
    expect(xml).toContain("<updated>2026-12-11T00:00:00Z</updated>");
    expect(xml).toContain("Summary &lt;1&gt; &amp; more.");
    // Newer entry appears before older entry
    expect(xml.indexOf("changelog#unreleased")).toBeLessThan(xml.indexOf("guides/older"));
  });
});
