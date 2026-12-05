import { WrapText } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "clean-text-for-ai",
  name: "Clean Text for AI",
  tagline: "Fix text copied from a PDF or web page before you paste it into an AI chat.",
  description:
    "Paste text copied from a PDF, a web page or an email and get it back clean: lines broken at the page width are rejoined, hyphenated words are mended, running headers, footers and page numbers are removed, and invisible characters and extra spaces are cleared. The page lists what it removed and counts the tokens before and after. It runs in your browser, so the text is never uploaded.",
  primaryKeyword: "clean text for ai",
  seoTitle: "Clean Text for AI: Fix Copied PDF Text",
  seoDescription:
    "Rejoin broken lines, mend hyphenated words and remove headers, footers and page numbers from copied text before an AI chat. Free, nothing is uploaded.",
  answer:
    "Clean Text for AI fixes text copied from a PDF or web page before you paste it into an AI chat: it rejoins lines broken at the page width, mends hyphenated words and removes repeated headers, footers, page numbers and invisible characters, then shows the tokens before and after.",
  category: "markdown",
  keywords: ["clean text for ai", "clean text for chatgpt", "remove line breaks from pdf text", "fix copied pdf text", "remove headers and footers from text", "prepare text for llm"],
  icon: WrapText,
  howTo: [
    "Paste the text you copied from a PDF, web page or email.",
    "Turn off any clean-up you do not want; the list under the result shows what was removed.",
    "Copy the cleaned text into your AI chat, or download it.",
  ],
  faq: [
    {
      question: "Why clean text before pasting it into ChatGPT or Claude?",
      answer: "Text copied from a PDF often has a line break at the end of every printed line, words split with a hyphen, and the page header, footer and page number repeated on every page. The model reads all of it, so it costs tokens and can split sentences in the wrong places.",
    },
    {
      question: "How does it know which lines are headers and footers?",
      answer: "A line counts as a running header or footer when the same words appear on three or more lines, even if a number in it changes, such as \"Report 2025, page 4\". Each removed line is listed, so you can turn the option off if it caught real text.",
    },
    {
      question: "How does it decide which lines to join?",
      answer: "A line is joined to the next when it is nearly as long as the longer lines of the text, which means the PDF broke it only because it reached the page width. Short lines, such as headings and the end of a paragraph, and list items stay on their own line.",
    },
    {
      question: "How much does it save?",
      answer: "It depends on the text. The page counts the tokens of the original and the cleaned text with the o200k tokenizer used by GPT-4o and newer OpenAI models, so you see the difference on your own text. Claude and Gemini count differently.",
    },
    {
      question: "Is my text uploaded?",
      answer: "No. Everything runs in your browser and nothing is sent to a server.",
    },
  ],
  nextStep: { slug: "ai-token-counter", text: "Want to check how much of a context window it fills? Count its tokens." },
  related: ["pdf-to-markdown", "ai-token-counter", "whitespace-cleaner", "pdf-to-text", "find-and-replace"],
});
