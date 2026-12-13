import { Regex } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "regex-tester",
  name: "Regex Tester",
  tagline: "Test JavaScript regular expressions with live match highlighting.",
  description:
    "Write a regular expression and watch matches highlight live. See capture groups, named groups and positions, try replacements, and start from common presets such as email, URL and IP address. Uses your browser's JavaScript regex engine; nothing is uploaded.",
  primaryKeyword: "regex tester",
  seoTitle: "Regex Tester: Test JavaScript Regex Online",
  seoDescription:
    "Write a regular expression and see matches highlight live, with groups, positions and replacements. Free, in your browser.",
  answer:
    "Regex Tester lets you write a regular expression and watch the matches highlight live. It shows capture groups, named groups and positions, tries replacements and offers presets for email, URL and IP address. It uses your browser's JavaScript regex engine and uploads nothing.",
  category: "developer",
  keywords: ["regex tester", "regular expression", "regex101 alternative", "javascript regex", "regex match", "capture groups"],
  icon: Regex,
  popular: true,
  goodToKnow: [
    { label: "Engine", text: "Runs your browser's own JavaScript RegExp, so syntax and results follow that browser. Flag switches cover g, i, m, s, u and y." },
    { label: "Match limit", text: "Stops at 1,000 matches and lists the details of the first 200. Each match shows its index, line, column and numbered and named groups." },
    { label: "Replace", text: "Replacement supports $1, $<name> and $&. Your flags are used as set, so without g only the first match is replaced." },
    { label: "Speed", text: "The test runs on the page itself with no timeout, so a pattern with catastrophic backtracking can freeze the tab." },
  ],
  uses: [
    "Test a validation pattern against sample input.",
    "Try a find-and-replace before running it in your editor.",
    "Pull named groups out of a log line.",
    "Work out why a pattern matches too much.",
  ],
  howTo: ["Enter a pattern and pick flags.", "Paste the text you want to test against.", "Matches highlight live; expand the list to see groups, or try a replacement."],
  faq: [
    { question: "Which regex flavor does it use?", answer: "JavaScript, through your browser's built-in engine. Other flavors such as PCRE or Python can differ in details like lookbehind and named group syntax." },
    { question: "Can I test a replacement?", answer: "Yes. Enter a replacement string, including group references, and see the result." },
    { question: "Is my text uploaded?", answer: "No. Matching runs in your browser." },
    { question: "Does it show capture groups and named groups?", answer: "Yes. Match details show each match's index, line and column position, and list every numbered group ($1, $2) and named group with its matched text. You can reference them in replacements with $1 or $<name>." },
  ],
  nextStep: { slug: "find-and-replace", text: "Ready to apply the pattern? Run a bulk find and replace." },
  related: ["find-and-replace", "text-diff", "cron-explainer"],
});
