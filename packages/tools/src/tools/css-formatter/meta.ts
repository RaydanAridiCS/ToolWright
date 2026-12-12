import { FileCode } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "css-formatter",
  name: "CSS Formatter",
  tagline: "Format or minify CSS stylesheets in your browser with exact syntax errors.",
  description:
    "Pretty-print CSS with your preferred indentation and line width, or minify it with structural optimization to cut file size. Runs locally in a browser Web Worker — nothing is uploaded, written to the URL or applied to the page.",
  primaryKeyword: "css formatter",
  seoTitle: "CSS Formatter & Minifier Online, Free",
  seoDescription:
    "Format or minify CSS in your browser with structural optimization, exact syntax error positions and before/after byte sizes. Nothing is uploaded.",
  answer:
    "CSS Formatter pretty-prints or minifies stylesheets in a local browser worker with no upload and nothing written to the URL. Pick spaces or tabs and line width, inspect byte savings when minifying with CSSO, and see line and column positions for CSS syntax errors.",
  category: "developer",
  keywords: [
    "css formatter",
    "css beautifier",
    "css minifier",
    "format css online",
    "minify css",
    "pretty print css",
  ],
  icon: FileCode,
  howTo: [
    "Paste CSS or open a .css file in the input editor.",
    "Choose Format (pretty print) or Minify, and set indentation and line width for formatting.",
    "Review the before-and-after byte count and copy or download the output.",
  ],
  faq: [
    {
      question: "What does CSS minification remove or shorten?",
      answer: "Minify strips comments and whitespace and applies CSSO structural optimizations such as combining shorthand properties (like four margin sides) and shortening hex colors. It never returns output larger than your input.",
    },
    {
      question: "Are my stylesheets uploaded or saved in the URL?",
      answer: "No. Everything runs in a local Web Worker inside your browser tab, and URL sharing is disabled so private stylesheets never appear in your address bar.",
    },
    {
      question: "Does it support SCSS or Less?",
      answer: "This tool targets standard CSS. SCSS or Less features such as variables or mixins may be rejected as CSS syntax errors with line and column numbers.",
    },
  ],
  nextStep: { slug: "javascript-formatter", text: "Tidying scripts as well? Format or minify JavaScript next." },
  related: ["html-formatter", "javascript-formatter", "json-formatter", "xml-formatter", "svg-optimizer"],
});
