import lastmod from "./lastmod.generated.json";

const toolDates = lastmod.tools as Record<string, string>;

/** The date (YYYY-MM-DD) a tool's source last changed. One source for the sitemap, the visible line and the markup. */
export function toolLastModified(slug: string): string | undefined {
  return toolDates[slug];
}

/** "13 December 2026" from a YYYY-MM-DD date. */
export function formatLongDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
