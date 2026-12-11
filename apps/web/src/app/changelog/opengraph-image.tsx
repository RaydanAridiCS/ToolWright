import { renderOgCard } from "../../lib/og-card";
import { OG_SIZE } from "../../lib/seo";

export const alt = "Toolwright Changelog: new browser-only tools and fixes";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function OpenGraphImage() {
  return renderOgCard({
    name: "Changelog",
    tagline: "New browser-only tools, fixes and improvements as they ship.",
    caption: "WORKSHOP LOG",
  });
}
