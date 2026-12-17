export const SITE = {
  name: "Toolwright",
  /** The preferred host. www.toolwright.com redirects here (see next.config.ts). */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://toolwright.com").replace(/\/$/, ""),
  tagline: "Free, open-source tools that never see your data.",
  /** Home page title, brand last. */
  homeTitle: "Free Online PDF, Image and Developer Tools | Toolwright",
  /** Home page meta description, 150-160 characters. */
  metaDescription: "Free online tools for PDFs, images, code and text, such as compress PDF, merge PDF and JSON formatter. No upload, no sign-up: files stay on your device.",
  description:
    "Toolwright is a free, open-source toolbox of online tools for PDFs, images, developers and text: compress and merge PDFs, shrink images, format JSON, generate passwords and more. Everything runs in your browser, so your files and text never leave your device.",
  repo: process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/RaydanAridiCS/toolwright",
  /** Other ways people write the name. "Tool Wright" (two words) otherwise reads as an unrelated wrench brand. */
  alternateNames: ["Tool Wright"],
  /** The brand's own social profiles, listed in the Organization's sameAs so search engines connect them to the site. */
  social: {
    youtube: "https://www.youtube.com/@tool_wright",
    instagram: "https://www.instagram.com/tool_wright/",
    tiktok: "https://www.tiktok.com/@tool_wright",
  },
  license: "MIT",
  author: { name: "raydan.dev", url: "https://raydan.dev" },
  /** The public addresses: one for problem reports, one for everything else. */
  email: { support: "support@toolwright.com", hello: "hello@toolwright.com" },
} as const;

export function absoluteUrl(path = "/"): string {
  return `${SITE.url}${path.startsWith("/") ? path : `/${path}`}`;
}
