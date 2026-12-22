import { Braces } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "json-formatter",
  name: "JSON Formatter & Validator",
  tagline: "Format, validate, minify and repair JSON with exact error positions.",
  description:
    "Pretty-print, minify, sort and validate JSON. Errors point to the exact line and column, and the repair mode fixes JSON copied from code or an AI chat: code fences, comments, missing and trailing commas, quotes, Python words and text that was cut off. Your JSON never leaves your browser.",
  primaryKeyword: "json formatter",
  seoTitle: "JSON Formatter & Validator Online",
  seoDescription:
    "Format, validate, minify and repair JSON online. Errors show the exact line and column. Free, no sign-up, and your JSON never leaves your browser.",
  answer:
    "JSON Formatter & Validator pretty-prints, minifies, sorts and validates JSON in your browser. Errors point to the exact line and column, and repair mode fixes commas, quotes, Python words and answers that an AI chat cut off. Your JSON is never uploaded.",
  category: "developer",
  keywords: ["json formatter", "json validator", "json beautifier", "json pretty print", "minify json", "fix json", "json repair", "json lint"],
  icon: Braces,
  popular: true,
  goodToKnow: [
    { label: "Input", text: "Paste JSON or open a .json or .txt file of up to 20 MB." },
    { label: "Actions", text: "Format with 2 spaces (the default), 4 spaces or a tab, minify, sort keys, or repair and then format. Sorting goes through nested objects and leaves arrays in order." },
    { label: "Repair", text: "Repair handles a code fence and text around the JSON, comments, missing and trailing commas, single and curly quotes, unquoted keys, True, False and None, and text that stops in the middle. undefined, NaN and Infinity become null. Every change is listed with its line." },
    { label: "Not repaired", text: "Where the text could mean two things, such as a quote inside a text without a backslash, Repair stops and says where. It never makes up a value: a key or number that the text stops in is dropped, and the list says so." },
    { label: "Precision", text: "Parsing uses the browser's JSON.parse, so integers beyond 2^53 lose precision. Syntax errors show the line and column." },
  ],
  uses: [
    "Read a minified API response.",
    "Minify a payload before putting it in a request.",
    "Find the line and column of a syntax error.",
    "Sort keys so two JSON files can be compared.",
    "Repair an object pasted from code, or JSON from an AI answer that was cut off.",
  ],
  howTo: ["Paste your JSON into the input.", "Pick Format, Minify or Repair and choose the indentation.", "Copy or download the result. Errors show the line and column."],
  faq: [
    { question: "Is my JSON uploaded anywhere?", answer: "No. Parsing and formatting use your browser's built-in JSON engine, and the page makes no network requests with your data." },
    { question: "What does Repair fix?", answer: "It takes the JSON out of a code fence or a sentence, removes comments and trailing commas, adds missing commas, turns single and curly quotes into double quotes, quotes bare keys, and changes True, False and None to true, false and null. Every change is listed with its line." },
    { question: "Can it repair JSON that was cut off?", answer: "It closes what was still open, so that the part you have can be used. What came after is missing and is not recovered, and the page says so. A key without a value, or a number that may have lost digits, is dropped." },
    { question: "What is a good JSON indentation?", answer: "Two spaces is the most common choice for API payloads and config files because it keeps nested objects readable without wide lines. You can also choose four spaces or tabs." },
    { question: "Can I sort keys or minify JSON?", answer: "Yes. Turn on Sort keys alphabetically to order object keys recursively, or choose Minify to strip whitespace and reduce byte size." },
  ],
  nextStep: { slug: "json-to-typescript", text: "Next, generate TypeScript interfaces from your JSON." },
  related: ["json-to-typescript", "json-yaml-converter", "json-csv-converter", "text-diff", "json-diff", "json-schema-generator", "jsonpath-tester", "xml-formatter"],
});
