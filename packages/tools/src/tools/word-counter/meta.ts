import { TextCursorInput } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "word-counter",
  name: "Word & Character Counter",
  tagline: "Count words, characters, sentences and reading time as you type.",
  description:
    "Paste or type text to instantly count words, characters (with and without spaces), sentences, paragraphs, lines and UTF-8 bytes, plus estimated reading and speaking time. Everything is counted in your browser.",
  primaryKeyword: "word counter",
  seoTitle: "Word Counter and Character Counter",
  seoDescription:
    "Count words, characters with and without spaces, sentences, paragraphs and reading time as you type. Free, and private.",
  answer:
    "Word & Character Counter counts words, characters with and without spaces, sentences, paragraphs, lines and UTF-8 bytes as you type, and estimates reading and speaking time. Everything is counted in your browser.",
  category: "text",
  keywords: ["word count", "character count", "letter counter", "text length", "reading time", "sentence counter"],
  icon: TextCursorInput,
  popular: true,
  goodToKnow: [
    { label: "Counts", text: "Words, characters, characters without spaces, sentences, paragraphs, lines and size in UTF-8 bytes. Counts update on every keystroke." },
    { label: "Rules", text: "Words split on whitespace, so Chinese or Japanese text with no spaces counts as one word per run. Characters count code points, so a simple emoji is one, but a flag or a skin-tone emoji is two and a family emoji is seven. A sentence ends at . ! or ?, so Dr. Smith counts as two." },
    { label: "Times", text: "Reading time uses 230 words a minute and speaking time 130." },
    { label: "Share link", text: "Your text goes into the page address when short enough, so a shared link carries it. The limit does not." },
  ],
  uses: [
    "Check an essay against a word limit.",
    "Count characters for a meta description or social post.",
    "Estimate the reading time of an article.",
    "Count the words in a transcript.",
  ],
  howTo: ["Paste or type your text into the box, or open a .txt or .md file.", "Read the live statistics underneath. Copy counts copies them as plain lines.", "Working to a limit? Type it under Limit to see how many words or characters are left or over.", "Use the word frequency tool to see which words you repeat most."],
  faq: [
    { question: "How is reading time calculated?", answer: "Reading time assumes an average adult pace of 230 words per minute; speaking time assumes 130 words per minute." },
    { question: "Does it count emoji and accented letters correctly?", answer: "Mostly. Characters are counted as Unicode code points, not as what you see on screen. A simple emoji and a letter such as é count as one, but a flag or a skin-tone emoji counts as two, a family emoji as seven, and an accent typed as a separate combining mark adds one. The byte count shows the UTF-8 size." },
    { question: "Is the text I paste uploaded?", answer: "No. Nothing is sent to a server; counting runs locally in your browser as you type. Your input is kept in this page's link after the #, so do not share the link if it holds something private." },
    { question: "How are sentences and paragraphs counted?", answer: "Sentences are split on terminal punctuation such as periods, question marks and exclamation points. Paragraphs are non-empty blocks separated by blank lines." },
  ],
  nextStep: { slug: "word-frequency", text: "Want to see which words repeat most? Count word frequency." },
  related: ["readability-score", "word-frequency", "case-converter", "line-tools", "pdf-to-text"],
});
