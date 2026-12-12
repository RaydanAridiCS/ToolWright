import { renderOgCard } from "../../lib/og-card";
import { OG_SIZE } from "../../lib/seo";

export const alt = "Compare Toolwright with other online PDF and image tools";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function OpenGraphImage() {
  return renderOgCard({
    name: "Compare Toolwright",
    tagline: "Sourced, dated facts comparing browser-only tools with server-based services.",
    caption: "COMPARISON",
  });
}
