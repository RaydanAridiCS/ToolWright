/**
 * Hardened DOMPurify wrapper for Markdown preview HTML.
 * - Drops scripts, event handlers, forms, form controls, <style> tags and inline style attributes
 *   so pasted Markdown cannot inject phishing forms, fake overlays or clickjacking layouts.
 * - Ensures every link carries `rel="noopener noreferrer"`.
 */
import DOMPurify from "dompurify";

const FORBID_TAGS = [
  "form",
  "input",
  "textarea",
  "select",
  "option",
  "button",
  "fieldset",
  "legend",
  "style",
  "iframe",
  "object",
  "embed",
  "base",
  "meta",
  "link",
];

const FORBID_ATTR = ["style", "formaction", "action", "srcdoc"];

export function sanitizeMarkdownHtml(rawHtml: string): string {
  const purify = DOMPurify(window);
  purify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName === "A" && node.hasAttribute("href")) {
      const existing = (node.getAttribute("rel") ?? "").split(/\s+/).filter(Boolean);
      if (!existing.includes("noopener")) existing.push("noopener");
      if (!existing.includes("noreferrer")) existing.push("noreferrer");
      node.setAttribute("rel", existing.join(" "));
    }
  });
  try {
    return purify.sanitize(rawHtml, {
      USE_PROFILES: { html: true },
      FORBID_TAGS,
      FORBID_ATTR,
    });
  } finally {
    purify.removeAllHooks();
  }
}
