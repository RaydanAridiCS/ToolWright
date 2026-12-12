import { Braces } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "javascript-formatter",
  name: "JavaScript Formatter",
  tagline: "Format or minify JavaScript in your browser without executing or uploading it.",
  description:
    "Pretty-print modern JavaScript and JSX with spaces or tabs, line width and quote style, or minify standard ES2024 JavaScript with Terser. Runs locally in a Web Worker with no eval, no upload and nothing saved in the URL.",
  primaryKeyword: "javascript formatter",
  seoTitle: "JavaScript Formatter & Minifier Online",
  seoDescription:
    "Format or minify JavaScript in your browser without executing or uploading it. Supports spaces, tabs, quotes, optional name mangling and exact errors.",
  answer:
    "JavaScript Formatter pretty-prints modern JavaScript and JSX or minifies standard JavaScript in a local browser worker without executing or uploading your code. Nothing is written to the URL, syntax errors show line and column numbers, and variable mangling is off by default.",
  category: "developer",
  keywords: [
    "javascript formatter",
    "javascript beautifier",
    "javascript minifier",
    "js formatter",
    "minify js online",
    "format javascript",
  ],
  icon: Braces,
  howTo: [
    "Paste JavaScript or open a .js or .mjs file in the left editor.",
    "Choose Format (with indent, line width and quote style) or Minify (with optional local name mangling).",
    "Check the before-and-after byte count and copy or download the result.",
  ],
  faq: [
    {
      question: "Is pasted JavaScript ever executed with eval or Function?",
      answer: "No. Code is parsed into a syntax tree and printed as text inside a Web Worker using Prettier and Terser. The site's Content Security Policy forbids eval in production.",
    },
    {
      question: "Are JSX and TypeScript supported?",
      answer: "Format supports modern JavaScript (ES2024+) and JSX. Minify uses Terser, which supports standard modern JavaScript without JSX or TypeScript type annotations; unsupported syntax reports a line and column error.",
    },
    {
      question: "Does minification rename my variables?",
      answer: "Not by default. Minify removes comments and whitespace and applies safe syntax shortening while keeping variable names intact. Turn on Mangle local variable names if you also want Terser to shorten local identifiers.",
    },
    {
      question: "Is my source code uploaded or stored in the URL?",
      answer: "No. Everything runs locally in your browser with sharing disabled, so proprietary source code is never sent to a server or written to the URL hash.",
    },
  ],
  nextStep: { slug: "json-formatter", text: "Working with API payloads too? Format or validate JSON next." },
  related: ["html-formatter", "css-formatter", "json-formatter", "xml-formatter", "sql-formatter"],
});
