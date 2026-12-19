import { CATEGORIES } from "./categories";
import type { CategoryId, ToolMeta } from "./define";
import { tools } from "./registry.generated";

export { CATEGORIES, CATEGORY_BY_ID, isCategoryId, type Category } from "./categories";
export { nextToolNumber, toolNumber } from "./catalogue";
export { defineTool, SLUG_PATTERN, type CategoryId, type ToolFact, type ToolFaq, type ToolMeta } from "./define";
export { offlineSupport, STATUS_NOTES, type OfflineSupport } from "./offline";
export { searchPages, searchTools, type SearchHit, type SearchPage } from "./search";
export { tools };

const bySlug = new Map(tools.map((t) => [t.slug, t]));

export function getTool(slug: string): ToolMeta | undefined {
  return bySlug.get(slug);
}

export function toolsByCategory(category: CategoryId): ToolMeta[] {
  return tools.filter((t) => t.category === category).sort((a, b) => Number(Boolean(b.popular)) - Number(Boolean(a.popular)) || a.name.localeCompare(b.name));
}

/** Hand-picked order for the home page and search suggestions: the tools people reach for most. */
export const FEATURED_SLUGS = [
  "merge-pdf",
  "compress-pdf",
  "image-compressor",
  "json-formatter",
  "qr-code-generator",
  "password-generator",
  "text-diff",
  "unit-converter",
  "jwt-decoder",
  "image-converter",
  "word-counter",
  "hash-generator",
  "timestamp-converter",
] as const;

/** Featured tools first (in the order above), then any other popular tools alphabetically. */
export function popularTools(limit = 12): ToolMeta[] {
  const featured = FEATURED_SLUGS.map((s) => bySlug.get(s)).filter((t): t is ToolMeta => Boolean(t));
  const rest = tools.filter((t) => t.popular && !featured.includes(t));
  return [...featured, ...rest].slice(0, limit);
}

/** Related tools: explicit `related` slugs first, then others from the same category. */
export function relatedTools(slug: string, limit = 4): ToolMeta[] {
  const tool = bySlug.get(slug);
  if (!tool) return [];
  const explicit = (tool.related ?? []).map((s) => bySlug.get(s)).filter((t): t is ToolMeta => Boolean(t) && t?.slug !== slug);
  const sameCategory = tools.filter((t) => t.category === tool.category && t.slug !== slug && !explicit.includes(t));
  return [...explicit, ...sameCategory].slice(0, limit);
}

export function categoriesWithCounts() {
  return CATEGORIES.map((category) => ({ ...category, count: tools.filter((t) => t.category === category.id).length })).filter((c) => c.count > 0);
}

export { CATEGORY_CONTENT, type CategoryContent } from "./seo/category-content";
export { IMAGE_PAIRS, getImagePair, type ImagePair } from "./seo/image-pairs";
export { PDF_SIZE_PAIRS, getPdfSizePair, type PdfSizePair } from "./seo/pdf-size-pairs";
