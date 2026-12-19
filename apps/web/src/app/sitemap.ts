import type { MetadataRoute } from "next";
import { CATEGORIES, IMAGE_PAIRS, PDF_SIZE_PAIRS, tools, toolsByCategory } from "@toolwright/tools";
import { GUIDES } from "../content/guides";
import { COMPARISON_DATA } from "../content/comparisons";
import lastmod from "../lib/lastmod.generated.json";
import { toolLastModified } from "../lib/lastmod";
import { absoluteUrl } from "../lib/site";

const pageDates = lastmod.pages as Record<string, string>;
const latest = (dates: (string | undefined)[]) => dates.filter((d): d is string => Boolean(d)).sort().at(-1);

/**
 * Every indexable URL, with the date its source last changed (see scripts/gen-lastmod.mjs).
 * priority and changefreq are left out: search engines ignore them.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const allToolDates = tools.map((t) => toolLastModified(t.slug));
  const entry = (path: string, date?: string) => ({ url: absoluteUrl(path), ...(date ? { lastModified: date } : {}) });
  return [
    entry("/", latest([pageDates["/"], ...allToolDates])),
    entry("/tools", latest([pageDates["/tools"], ...allToolDates])),
    ...CATEGORIES.map((c) => entry(`/category/${c.id}`, latest(toolsByCategory(c.id).map((t) => toolLastModified(t.slug))))),
    ...tools.map((t) => entry(`/tools/${t.slug}`, toolLastModified(t.slug))),
    ...IMAGE_PAIRS.map((p) => entry(`/convert/${p.slug}`, latest([pageDates["/convert"], toolLastModified("image-converter")]))),
    ...PDF_SIZE_PAIRS.map((p) => entry(`/convert/${p.slug}`, latest([pageDates["/convert#pdf-sizes"], toolLastModified("resize-pdf")]))),
    entry("/guides", latest(GUIDES.map((g) => g.updated))),
    ...GUIDES.map((g) => entry(`/guides/${g.slug}`, g.updated)),
    entry("/privacy", pageDates["/privacy"]),
    entry("/about", pageDates["/about"]),
    entry("/contribute", pageDates["/contribute"]),
    entry("/contact", pageDates["/contact"]),
    entry("/requests", pageDates["/requests"]),
    entry("/changelog", pageDates["/changelog"]),
    entry("/compare", pageDates["/compare"]),
    ...COMPARISON_DATA.competitors.map((c) => entry(`/compare/${c.id}`, pageDates["/compare"])),
  ];
}
