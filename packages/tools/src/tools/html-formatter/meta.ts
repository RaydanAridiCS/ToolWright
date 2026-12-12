import { Code2 } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "html-formatter",
  name: "HTML Formatter",
  tagline: "Format or minify HTML in your browser with exact syntax errors and byte sizes.",
  description:
    "Pretty-print messy HTML with spaces or tabs and configurable line width, or minify it by stripping comments and extra whitespace while keeping preformatted blocks intact. Runs locally in a Web Worker — nothing is uploaded, written to the URL or rendered as live HTML.",
  primaryKeyword: "html formatter",
  seoTitle: "HTML Formatter & Minifier Online, Free",
  seoDescription:
    "Format or minify HTML in your browser with line-and-column syntax errors and before/after byte sizes. Nothing is uploaded and markup is never run.",
  answer:
    "HTML Formatter pretty-prints or minifies HTML in a local browser worker with no upload and nothing saved in the URL. Choose spaces or tabs and line width, see before-and-after byte sizes, and get line and column numbers for syntax errors. Markup is shown as plain text only.",
  category: "developer",
  keywords: [
    "html formatter",
    "html beautifier",
    "html minifier",
    "format html online",
    "pretty print html",
    "minify html",
  ],
  icon: Code2,
  howTo: [
    "Paste HTML or open an .html file in the left editor.",
    "Choose Format (pretty print) or Minify, plus indentation and line width.",
    "Check the byte-size summary and copy or download the plain-text result.",
  ],
  faq: [
    {
      question: "Is pasted HTML ever executed or rendered on this page?",
      answer: "No. Your markup is parsed as text inside a Web Worker and displayed as plain text only. Scripts, styles and links inside your HTML are never executed or loaded.",
    },
    {
      question: "Does HTML minification change whitespace inside <pre> or <code> tags?",
      answer: "No. Standard HTML comments and redundant inter-tag spacing are removed, while the contents of <pre>, <code>, <textarea>, <script> and <style> elements are preserved verbatim.",
    },
    {
      question: "Does my private HTML stay off the server and out of the URL?",
      answer: "Yes. Formatting and minification run locally in your browser with sharing disabled, so your code is never uploaded and never stored in the address bar.",
    },
    {
      question: "What happens if my HTML has a syntax error?",
      answer: "The parser reports the line and column number of the broken tag and leaves your input untouched so you can fix it directly.",
    },
  ],
  nextStep: { slug: "css-formatter", text: "Cleaning up stylesheets too? Format or minify CSS next." },
  related: ["css-formatter", "javascript-formatter", "xml-formatter", "html-entities", "html-to-markdown"],
});
