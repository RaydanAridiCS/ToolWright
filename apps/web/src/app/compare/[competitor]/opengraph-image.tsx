import { COMPARISON_DATA, competitorById } from "../../../content/comparisons";
import { renderOgCard } from "../../../lib/og-card";
import { OG_SIZE } from "../../../lib/seo";

export const alt = "Toolwright comparison";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamicParams = false;

export function generateStaticParams() {
  return COMPARISON_DATA.competitors.map((c) => ({ competitor: c.id }));
}

export default async function OpenGraphImage({ params }: { params: Promise<{ competitor: string }> }) {
  const { competitor } = await params;
  const comp = competitorById(competitor);
  return renderOgCard({
    name: comp ? `Toolwright vs ${comp.name}` : "Compare Toolwright",
    tagline: comp?.answer ?? "Sourced, dated facts comparing browser-only tools with server-based services.",
    caption: comp ? `${comp.kind.toUpperCase()} COMPARISON` : "COMPARISON",
  });
}
