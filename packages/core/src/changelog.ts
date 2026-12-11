/**
 * Keep-a-Changelog parser built on `parseMarkdownDocument` (which uses `marked` without raw HTML output).
 * Produces structured releases and safely links mentioned tools to their routes.
 */
import { inlineText, parseMarkdownDocument, type MdBlock, type MdInline } from "./markdown-document";

export interface ChangelogSection {
  id: string;
  heading: string;
  blocks: MdBlock[];
}

export interface ChangelogRelease {
  id: string;
  version: string;
  /** ISO YYYY-MM-DD date from the heading when present, otherwise null. */
  date: string | null;
  heading: string;
  /** Blocks directly under the release heading, before any `###` subsection. */
  blocks: MdBlock[];
  sections: ChangelogSection[];
  /** Plain-text summary for feeds (at most 280 chars). */
  summary: string;
}

export interface ToolRef {
  slug: string;
  name: string;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "release";
}

function parseReleaseHeading(raw: string): { version: string; date: string | null; heading: string } {
  const trimmed = raw.trim();
  const dated = /^\[?([^\]\s]+)\]?\s*(?:[-–—]\s*(\d{4}-\d{2}-\d{2}))?/.exec(trimmed);
  if (dated) {
    const version = dated[1]!;
    const date = dated[2] ?? null;
    return { version, date, heading: version };
  }
  return { version: trimmed, date: null, heading: trimmed };
}

function summarizeBlocks(lead: MdBlock[], sections: ChangelogSection[]): string {
  const parts: string[] = [];
  if (sections.length > 0) {
    const names = sections.slice(0, 6).map((s) => s.heading);
    parts.push(names.join("; "));
    if (sections.length > 6) parts.push(`and ${sections.length - 6} more changes`);
  } else {
    for (const block of lead) {
      if (block.kind === "paragraph") parts.push(inlineText(block.inlines));
      else if (block.kind === "list") {
        for (const item of block.items.slice(0, 3)) {
          for (const b of item.blocks) {
            if (b.kind === "paragraph") parts.push(inlineText(b.inlines));
          }
        }
      }
    }
  }
  const combined = parts.join(". ").replace(/\s+/g, " ").trim();
  if (combined.length <= 280) return combined;
  return `${combined.slice(0, 277).replace(/\s+\S*$/, "")}…`;
}

/** Parse a Keep-a-Changelog Markdown document into structured releases. */
export function parseChangelog(markdown: string): ChangelogRelease[] {
  const doc = parseMarkdownDocument(markdown);
  const releases: ChangelogRelease[] = [];
  const usedIds = new Set<string>();

  let current: { version: string; date: string | null; heading: string; blocks: MdBlock[]; sections: ChangelogSection[] } | null = null;
  let currentSection: ChangelogSection | null = null;

  const uniqueId = (base: string) => {
    let id = slugify(base);
    let n = 2;
    while (usedIds.has(id)) {
      id = `${slugify(base)}-${n++}`;
    }
    usedIds.add(id);
    return id;
  };

  const flush = () => {
    if (!current) return;
    releases.push({
      id: uniqueId(current.version),
      version: current.version,
      date: current.date,
      heading: current.heading,
      blocks: current.blocks,
      sections: current.sections,
      summary: summarizeBlocks(current.blocks, current.sections),
    });
    current = null;
    currentSection = null;
  };

  for (const block of doc) {
    if (block.kind === "heading" && block.level === 2) {
      flush();
      const parsed = parseReleaseHeading(inlineText(block.inlines));
      current = { ...parsed, blocks: [], sections: [] };
      continue;
    }
    if (!current) continue;
    if (block.kind === "heading" && block.level === 3) {
      const heading = inlineText(block.inlines).trim();
      currentSection = { id: uniqueId(`${current.version}-${heading}`), heading, blocks: [] };
      current.sections.push(currentSection);
      continue;
    }
    if (currentSection) currentSection.blocks.push(block);
    else current.blocks.push(block);
  }
  flush();

  return releases;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface ToolLinker {
  linkInlines(runs: readonly MdInline[]): MdInline[];
  linkBlocks(blocks: readonly MdBlock[]): MdBlock[];
}

/**
 * Create a linker that turns `/tools/<slug>` code spans and exact tool names in plain text into internal tool links.
 * Existing external links are untouched; names are matched longest-first at word boundaries.
 */
export function createToolLinker(tools: readonly ToolRef[]): ToolLinker {
  const bySlug = new Map(tools.map((t) => [t.slug, t]));
  const byName = new Map(tools.map((t) => [t.name.toLowerCase(), t.slug]));
  const sortedNames = [...tools]
    .map((t) => t.name)
    .filter((name) => name.length >= 4)
    .sort((a, b) => b.length - a.length);
  const pattern = sortedNames.length
    ? new RegExp(`(?<![A-Za-z0-9/])(${sortedNames.map(escapeRegExp).join("|")})(?![A-Za-z0-9-])`, "g")
    : null;

  const linkInlines = (runs: readonly MdInline[]): MdInline[] => {
    const out: MdInline[] = [];
    for (const run of runs) {
      if (run.href) {
        out.push(run);
        continue;
      }
      if (run.code) {
        const routeMatch = /^\/tools\/([a-z0-9-]+)$/.exec(run.text.trim());
        if (routeMatch && bySlug.has(routeMatch[1]!)) {
          out.push({ ...run, href: `/tools/${routeMatch[1]!}` });
        } else {
          out.push(run);
        }
        continue;
      }
      if (!pattern || !run.text) {
        out.push(run);
        continue;
      }
      pattern.lastIndex = 0;
      let cursor = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(run.text)) !== null) {
        const matched = match[1]!;
        const slug = byName.get(matched.toLowerCase());
        if (!slug) continue;
        if (match.index > cursor) out.push({ ...run, text: run.text.slice(cursor, match.index), br: undefined });
        out.push({ ...run, text: matched, href: `/tools/${slug}`, br: undefined });
        cursor = match.index + matched.length;
      }
      if (cursor === 0) out.push(run);
      else if (cursor < run.text.length) out.push({ ...run, text: run.text.slice(cursor) });
      else if (run.br && out.length > 0) out[out.length - 1] = { ...out[out.length - 1]!, br: true };
    }
    return out;
  };

  const linkBlocks = (blocks: readonly MdBlock[]): MdBlock[] =>
    blocks.map((block): MdBlock => {
      switch (block.kind) {
        case "heading":
          return { ...block, inlines: linkInlines(block.inlines) };
        case "paragraph":
          return { ...block, inlines: linkInlines(block.inlines) };
        case "list":
          return { ...block, items: block.items.map((item) => ({ ...item, blocks: linkBlocks(item.blocks) })) };
        case "quote":
          return { ...block, blocks: linkBlocks(block.blocks) };
        case "table":
          return {
            ...block,
            header: block.header.map((cell) => linkInlines(cell)),
            rows: block.rows.map((row) => row.map((cell) => linkInlines(cell))),
          };
        default:
          return block;
      }
    });

  return { linkInlines, linkBlocks };
}
