import { Diff } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "text-diff",
  name: "Text Diff Checker",
  tagline: "Compare two texts and see exactly what changed.",
  description:
    "Paste two versions of a text or code and see additions and deletions highlighted line by line, word by word or character by character. Side-by-side and inline views, plus a unified patch you can copy. Nothing leaves your browser.",
  primaryKeyword: "diff checker",
  seoTitle: "Diff Checker: Compare Two Texts Online",
  seoDescription:
    "Compare two texts or pieces of code and see additions and deletions line by line, word by word or by character. Free, runs in your browser.",
  answer:
    "Text Diff Checker compares two versions of a text or code and highlights additions and deletions line by line, word by word or character by character. It has side-by-side and inline views and a unified patch you can copy. Nothing leaves your browser.",
  category: "text",
  keywords: ["diff checker", "compare text", "text compare", "find differences", "code diff", "unified diff"],
  icon: Diff,
  popular: true,
  goodToKnow: [
    { label: "Modes", text: "Compare by lines, words or characters. Ignore case works in every mode. Ignore whitespace works in line mode only, where it trims lines and collapses inner spaces." },
    { label: "Views", text: "Side by side (line mode only) or inline, with counts of added, removed and unchanged items." },
    { label: "Patch", text: "A unified patch with 3 lines of context, labelled original and modified. It ignores the case and whitespace switches." },
    { label: "Size", text: "No size limit is set, and the comparison runs on the page itself." },
    { label: "Share link", text: "Both texts go into the page address when they are short enough (6,000 characters once encoded), so a shared link carries your text." },
  ],
  uses: [
    "Compare two versions of a document.",
    "See what changed between two config files.",
    "Produce a unified patch from two pieces of text.",
    "Check an editor's changes word by word.",
  ],
  howTo: ["Paste the original text on the left and the changed text on the right.", "Choose line, word or character comparison.", "Switch between side-by-side and inline views, or copy the unified patch."],
  faq: [
    { question: "How do I compare two texts?", answer: "Paste one version on each side and the differences are highlighted straight away." },
    { question: "Can it compare code?", answer: "Yes. It works on any text, and the line-by-line view suits code." },
    { question: "Is my text uploaded?", answer: "No. The comparison runs in your browser." },
    { question: "Can I ignore capitalization or whitespace differences?", answer: "Yes. Turn on Ignore case in any mode, or Ignore whitespace in line mode, to focus on content changes. You can also copy the output as a standard unified patch." },
  ],
  nextStep: { slug: "json-diff", text: "Comparing JSON? Use the JSON Diff to ignore key order and spacing." },
  related: ["compare-csv", "find-and-replace", "json-formatter", "line-tools", "json-diff", "compare-pdf", "compare-env-files"],
});
