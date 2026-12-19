import { CATEGORIES, IMAGE_PAIRS, PDF_SIZE_PAIRS, popularTools, toolsByCategory, tools, type ToolMeta } from "@toolwright/tools";
import { GUIDES } from "../content/guides";
import { COMPARISON_DATA } from "../content/comparisons";
import { SITE, absoluteUrl } from "./site";

/**
 * /llms.txt and /llms-full.txt: plain Markdown for language models and answer engines, generated from the same
 * registry as the pages, so they cannot drift. llms.txt is the short index; llms-full.txt has every tool's answer,
 * steps, "good to know" facts, common uses and FAQ.
 */

const link = (name: string, path: string, note?: string) => `- [${name}](${absoluteUrl(path)})${note ? `: ${note}` : ""}`;

const ABOUT = [
  `Toolwright (${SITE.url}) is a free, open-source collection of ${tools.length} online tools for PDFs, images, developers and text.`,
  "Every tool runs in the visitor's browser: files and text are processed on their device and are never uploaded.",
  "There are no accounts, no sign-up, no watermarks and no analytics or third-party scripts.",
  "Source code (MIT license): " + SITE.repo,
];

export function buildLlmsTxt(): string {
  const lines = [`# ${SITE.name}`, "", `> ${SITE.description}`, "", ...ABOUT.map((l) => `- ${l}`), ""];

  lines.push("## Categories", "");
  for (const c of CATEGORIES) lines.push(link(c.name, `/category/${c.id}`, `${c.description} (${toolsByCategory(c.id).length} tools)`));

  lines.push("", "## Popular tools", "");
  for (const t of popularTools(14)) lines.push(link(t.name, `/tools/${t.slug}`, t.tagline));

  lines.push("", "## Image conversions", "");
  for (const p of IMAGE_PAIRS) lines.push(link(p.name, `/convert/${p.slug}`, p.tagline));

  lines.push("", "## PDF paper sizes", "");
  for (const p of PDF_SIZE_PAIRS) lines.push(link(p.name, `/convert/${p.slug}`, p.tagline));

  lines.push("", "## Guides", "");
  for (const g of GUIDES) lines.push(link(g.h1, `/guides/${g.slug}`));

  lines.push("", "## Comparisons", "");
  lines.push(link("Compare Toolwright", "/compare", "sourced comparison with other online PDF and image tools"));
  for (const c of COMPARISON_DATA.competitors) {
    lines.push(link(`Toolwright vs ${c.name}`, `/compare/${c.id}`, c.h1));
  }

  lines.push("", "## More", "");
  lines.push(link("All tools", "/tools"), link("Changelog", "/changelog", "new tools, fixes and improvements as they ship"), link("How privacy works", "/privacy", "how the no-upload promise is enforced and how to check it yourself"));
  lines.push(link("Atom feed", "/feed.xml", "guides and changelog updates"), link("Every tool with its steps and FAQ, as one file", "/llms-full.txt"), link("Sitemap", "/sitemap.xml"), "");
  return lines.join("\n");
}

function toolSection(t: ToolMeta): string[] {
  const lines = [`### ${t.name}`, "", `URL: ${absoluteUrl(`/tools/${t.slug}`)}`, "", t.answer ?? t.description, ""];
  if (t.howTo?.length) lines.push("How to use it:", "", ...t.howTo.map((s, i) => `${i + 1}. ${s}`), "");
  if (t.goodToKnow?.length) lines.push("Good to know:", "", ...t.goodToKnow.map((f) => `- ${f.label}: ${f.text}`), "");
  if (t.uses?.length) lines.push("Common uses:", "", ...t.uses.map((u) => `- ${u}`), "");
  if (t.faq?.length) for (const f of t.faq) lines.push(`Q: ${f.question}`, `A: ${f.answer}`, "");
  return lines;
}

export function buildLlmsFullTxt(): string {
  const lines = [`# ${SITE.name}: full catalogue`, "", `> ${SITE.description}`, "", ...ABOUT.map((l) => `- ${l}`), ""];
  for (const c of CATEGORIES) {
    lines.push(`## ${c.name}`, "", c.description, "");
    for (const t of toolsByCategory(c.id)) lines.push(...toolSection(t));
  }
  lines.push("## Image conversions", "");
  for (const p of IMAGE_PAIRS) {
    lines.push(`### ${p.name}`, "", `URL: ${absoluteUrl(`/convert/${p.slug}`)}`, "", p.answer, "");
    lines.push("How to use it:", "", ...p.howTo.map((s, i) => `${i + 1}. ${s}`), "");
    for (const f of p.faq) lines.push(`Q: ${f.question}`, `A: ${f.answer}`, "");
  }
  lines.push("## PDF paper sizes", "");
  for (const p of PDF_SIZE_PAIRS) {
    lines.push(`### ${p.name}`, "", `URL: ${absoluteUrl(`/convert/${p.slug}`)}`, "", p.answer, "");
    lines.push("How to use it:", "", ...p.howTo.map((s, i) => `${i + 1}. ${s}`), "");
    lines.push(`${p.details.heading}`, "", ...p.details.paragraphs, "");
    lines.push("Which setting to pick:", "", `- Fit: ${p.choose.fit}`, `- Fill: ${p.choose.fill}`, `- Keep size: ${p.choose.none}`, "");
    for (const f of p.faq) lines.push(`Q: ${f.question}`, `A: ${f.answer}`, "");
  }
  lines.push("## Guides", "");
  for (const g of GUIDES) lines.push(`### ${g.h1}`, "", `URL: ${absoluteUrl(`/guides/${g.slug}`)}`, "", g.answer, "");
  lines.push("## Comparisons", "");
  for (const c of COMPARISON_DATA.competitors) {
    lines.push(`### ${c.h1}`, "", `URL: ${absoluteUrl(`/compare/${c.id}`)}`, "", c.answer, "");
    for (const f of c.faq) lines.push(`Q: ${f.question}`, `A: ${f.answer}`, "");
  }
  return lines.join("\n");
}
