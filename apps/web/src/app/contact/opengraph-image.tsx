import { renderOgCard } from "../../lib/og-card";
import { OG_SIZE } from "../../lib/seo";

export const alt = "Contact Toolwright: report a problem, suggest a tool or send a private security report";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function OpenGraphImage() {
  return renderOgCard({ name: "Contact", tagline: "Report a problem, suggest a tool or send a private security report.", caption: "CONTACT" });
}
