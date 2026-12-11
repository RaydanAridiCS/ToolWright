import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildAtomFeed, type AtomEntry } from "@toolwright/core/atom-feed";
import { createToolLinker, parseChangelog, type ChangelogRelease } from "@toolwright/core/changelog";
import { tools } from "@toolwright/tools";
import { GUIDES } from "../content/guides";
import lastmod from "./lastmod.generated.json";
import { SITE, absoluteUrl } from "./site";

function readChangelogMarkdown(): string {
  const fromApp = join(process.cwd(), "..", "..", "CHANGELOG.md");
  const fromRoot = join(process.cwd(), "CHANGELOG.md");
  if (existsSync(/*turbopackIgnore: true*/ fromApp)) return readFileSync(/*turbopackIgnore: true*/ fromApp, "utf8");
  if (existsSync(/*turbopackIgnore: true*/ fromRoot)) return readFileSync(/*turbopackIgnore: true*/ fromRoot, "utf8");
  throw new Error(`CHANGELOG.md not found (checked ${fromApp}, ${fromRoot})`);
}

let cachedReleases: ChangelogRelease[] | null = null;

/** Read and parse CHANGELOG.md once, with mentioned tools linked to their pages. */
export function getChangelogReleases(): ChangelogRelease[] {
  if (cachedReleases) return cachedReleases;
  const raw = readChangelogMarkdown();
  const linker = createToolLinker(tools.map((t) => ({ slug: t.slug, name: t.name })));
  cachedReleases = parseChangelog(raw).map((release) => ({
    ...release,
    blocks: linker.linkBlocks(release.blocks),
    sections: release.sections.map((section) => ({
      ...section,
      blocks: linker.linkBlocks(section.blocks),
    })),
  }));
  return cachedReleases;
}

export function getChangelogLastModified(): string {
  const pages = lastmod.pages as Record<string, string>;
  return pages["/changelog"] ?? "2026-12-11";
}

/** Build the site Atom 1.0 feed with every guide and every changelog release. */
export function buildSiteAtomFeed(): string {
  const changelogDate = getChangelogLastModified();
  const releases = getChangelogReleases();

  const guideEntries: AtomEntry[] = GUIDES.map((g) => ({
    id: absoluteUrl(`/guides/${g.slug}`),
    title: g.h1,
    link: absoluteUrl(`/guides/${g.slug}`),
    published: g.published,
    updated: g.updated,
    summary: g.answer,
    category: "guide",
  }));

  const releaseEntries: AtomEntry[] = releases.map((r) => ({
    id: absoluteUrl(`/changelog#${r.id}`),
    title: r.date ? `Changelog: ${r.heading} (${r.date})` : `Changelog: ${r.heading}`,
    link: absoluteUrl(`/changelog#${r.id}`),
    updated: r.date ?? changelogDate,
    summary: r.summary || `Changes in ${r.heading}.`,
    category: "changelog",
  }));

  return buildAtomFeed({
    id: absoluteUrl("/feed.xml"),
    title: SITE.name,
    subtitle: "New browser-only tools, fixes and practical guides from Toolwright.",
    siteUrl: absoluteUrl("/"),
    feedUrl: absoluteUrl("/feed.xml"),
    authorName: SITE.name,
    authorUri: absoluteUrl("/"),
    entries: [...guideEntries, ...releaseEntries],
  });
}
