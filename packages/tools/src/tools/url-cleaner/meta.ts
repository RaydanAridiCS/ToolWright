import { ShieldCheck } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "url-cleaner",
  name: "URL Tracking Remover",
  tagline: "Strip utm_*, fbclid, gclid and other tracking parameters from links.",
  description: "Clean links before you share them: one link, a list, or a whole text such as an email or an AI answer. Common tracking parameters (utm_*, fbclid, gclid, msclkid, mc_eid and more) are cut out, and the rest of the text stays as it is.",
  primaryKeyword: "remove utm parameters",
  seoTitle: "Remove UTM Parameters from URLs and Links",
  seoDescription:
    "Strip utm_*, fbclid, gclid and other tracking parameters from one link or from every link in a text. See what was removed and keep what you need. Free.",
  answer:
    "URL Tracking Remover helps you remove utm_* and other tracking parameters, such as fbclid, gclid, msclkid and mc_eid, from one link or from every link in a text. Nothing else in the text changes, and you can keep a parameter. It runs in your browser.",
  category: "developer",
  keywords: ["remove utm", "strip tracking parameters", "clean url", "remove fbclid", "link cleaner"],
  icon: ShieldCheck,
  howTo: ["Paste a link, a list of links, or a whole text with links in it.", "Check which parameters were removed, and switch off any that you want to keep.", "Copy the result."],
  faq: [
    { question: "How do I remove UTM parameters from a link?", answer: "Paste the link and copy the cleaned version, which drops the utm_ parameters and other trackers." },
    { question: "Will removing parameters break the link?", answer: "The parameters on the list are there for tracking, and every other parameter stays, so links should still work. One is only shown and not removed: ref. On some sites, such as GitHub, it picks the version that opens. Check the links that matter to you." },
    { question: "Can I clean many links at once?", answer: "Yes. Paste a list, or a whole email, post or AI answer as plain text, Markdown or HTML. Only the tracking parameters are cut out. Links have to start with https://, http:// or www." },
    { question: "Does it open short links or redirects?", answer: "No. The tool never opens a link. A short link stays short, and an address written inside a redirect link is left as it is." },
  ],
  nextStep: { slug: "utm-builder", text: "Building a campaign link instead? Add UTM parameters." },
  related: ["utm-builder", "url-parser", "url-encoder", "qr-code-scanner"],
});
