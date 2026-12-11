/**
 * Minimal RFC 4287 Atom 1.0 feed generator. Pure TypeScript, zero dependencies.
 */

export interface AtomEntry {
  id: string;
  title: string;
  link: string;
  /** ISO date (`YYYY-MM-DD`) or RFC 3339 timestamp (`YYYY-MM-DDTHH:mm:ssZ`). */
  updated: string;
  published?: string;
  summary: string;
  category?: string;
}

export interface AtomFeedInput {
  id: string;
  title: string;
  subtitle: string;
  siteUrl: string;
  feedUrl: string;
  authorName: string;
  authorUri: string;
  entries: readonly AtomEntry[];
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toRfc3339(date: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return `${date}T00:00:00Z`;
  return date;
}

export function buildAtomFeed(input: AtomFeedInput): string {
  const sorted = [...input.entries].sort((a, b) => toRfc3339(b.updated).localeCompare(toRfc3339(a.updated)) || a.id.localeCompare(b.id));
  const feedUpdated = sorted[0] ? toRfc3339(sorted[0].updated) : "2026-01-01T00:00:00Z";

  const lines: string[] = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">',
    `  <id>${escapeXml(input.id)}</id>`,
    `  <title>${escapeXml(input.title)}</title>`,
    `  <subtitle>${escapeXml(input.subtitle)}</subtitle>`,
    `  <updated>${escapeXml(feedUpdated)}</updated>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(input.feedUrl)}" />`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(input.siteUrl)}" />`,
    "  <author>",
    `    <name>${escapeXml(input.authorName)}</name>`,
    `    <uri>${escapeXml(input.authorUri)}</uri>`,
    "  </author>",
  ];

  for (const entry of sorted) {
    lines.push("  <entry>");
    lines.push(`    <id>${escapeXml(entry.id)}</id>`);
    lines.push(`    <title>${escapeXml(entry.title)}</title>`);
    lines.push(`    <link rel="alternate" type="text/html" href="${escapeXml(entry.link)}" />`);
    lines.push(`    <updated>${escapeXml(toRfc3339(entry.updated))}</updated>`);
    if (entry.published) lines.push(`    <published>${escapeXml(toRfc3339(entry.published))}</published>`);
    if (entry.category) lines.push(`    <category term="${escapeXml(entry.category)}" />`);
    lines.push(`    <summary type="text">${escapeXml(entry.summary)}</summary>`);
    lines.push("  </entry>");
  }

  lines.push("</feed>", "");
  return lines.join("\n");
}
