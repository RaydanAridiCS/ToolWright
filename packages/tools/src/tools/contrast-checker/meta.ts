import { Contrast } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "contrast-checker",
  name: "WCAG Contrast Checker",
  tagline: "Check text and background contrast against WCAG AA and AAA.",
  description:
    "Enter a foreground and background color to see the exact WCAG contrast ratio and whether it passes AA and AAA for normal and large text. Includes a live text preview. Works offline in your browser.",
  primaryKeyword: "contrast checker",
  seoTitle: "WCAG Contrast Checker: AA and AAA Online",
  seoDescription:
    "Check the contrast ratio of text and background colors against WCAG AA and AAA for normal and large text. Free, with a live preview.",
  answer:
    "WCAG Contrast Checker shows the exact contrast ratio between a foreground and a background color and whether it passes WCAG AA and AAA for normal and large text. It includes a live text preview and works offline in your browser.",
  category: "design",
  keywords: ["contrast checker", "wcag contrast", "accessibility color", "color contrast ratio", "aa aaa", "a11y"],
  icon: Contrast,
  popular: true,
  goodToKnow: [
    { label: "Method", text: "Uses the WCAG relative-luminance formula, (L1 + 0.05) divided by (L2 + 0.05). The ratio is shown to two decimals, but each pass mark is tested on the unrounded ratio." },
    { label: "Checks", text: "Four checks: AA normal text at 4.5, AA large text at 3, AAA normal text at 7 and AAA large text at 4.5." },
    { label: "Colours", text: "Accepts HEX, rgb(), hsl() and 33 named colours. Transparency is ignored, and the page says so." },
  ],
  uses: [
    "Check a text and background pair against WCAG AA before you ship it.",
    "Find out whether a brand colour passes AAA on white.",
    "Test the text colours of a dark theme.",
    "Back up an accessibility review with exact ratios.",
  ],
  howTo: ["Enter the text color and the background color.", "Read the contrast ratio and the AA and AAA results for normal and large text.", "Adjust a color until the checks you need pass."],
  faq: [
    { question: "What ratios do WCAG AA and AAA require?", answer: "AA needs 4.5:1 for normal text and 3:1 for large text (18pt, or 14pt bold). AAA needs 7:1 for normal text and 4.5:1 for large text." },
    { question: "Which color formats can I enter?", answer: "HEX (such as #1b1a15 or #fff), rgb(), hsl() and common color names, or choose a color with the picker." },
    { question: "How does it handle transparent colors?", answer: "Transparency is ignored: the ratio is calculated for fully opaque colors, and a note appears if either color has an alpha value below 1." },
    { question: "What counts as large text in WCAG?", answer: "At least 18pt (about 24px) regular text, or 14pt (about 18.67px) bold text. Smaller text is checked against the normal text thresholds." },
  ],
  nextStep: { slug: "color-converter", text: "Need the color in another format? Convert HEX, RGB, HSL and more." },
  related: ["color-converter", "palette-generator", "image-color-picker"],
});
