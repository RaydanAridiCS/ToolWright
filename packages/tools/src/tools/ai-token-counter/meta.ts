import { Coins } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "ai-token-counter",
  name: "AI Token Counter",
  tagline: "Count the AI tokens in a prompt or document before you paste it into a chat.",
  description:
    "Paste text or open a .txt or .md file to count its tokens with the o200k tokenizer used by GPT-4o and newer OpenAI models, and see how much of common context window sizes it fills. Counting happens in your browser, so nothing is uploaded.",
  primaryKeyword: "token counter",
  seoTitle: "AI Token Counter for ChatGPT Prompts",
  seoDescription:
    "Prompt token counter: paste text to count its GPT tokens with the GPT-4o tokenizer and see how much of a context window it fills. Free, in your browser.",
  answer:
    "AI Token Counter counts the tokens in a prompt or document with the o200k tokenizer used by GPT-4o and newer OpenAI models, and shows how much of an 8K to 1M context window it fills. Claude and Gemini use their own tokenizers, so their counts will differ.",
  category: "markdown",
  keywords: ["token counter", "ai token counter", "chatgpt token counter", "gpt token counter", "tiktoken online", "count tokens", "prompt token calculator", "llm token counter"],
  icon: Coins,
  howTo: [
    "Paste your prompt or document, or open a .txt or .md file.",
    "Read the token count and how much of each context window size it fills.",
    "To cut the count, convert HTML, Word or PDF files to Markdown first and count again.",
  ],
  faq: [
    {
      question: "Which tokenizer does it use?",
      answer: "It uses o200k_base, the encoding OpenAI uses for GPT-4o and newer models, through the open-source gpt-tokenizer library. Chat apps and APIs add a few tokens of their own around each message, so a request can count slightly more.",
    },
    {
      question: "How many tokens is 200 words?",
      answer: "About 250 for ordinary English. We cut our own guides into pieces of 200 words and counted them on 19 December 2026: the middle value was 244 tokens, the lowest 224 and the highest 387. Code, numbers and other languages take more, so paste your own text to know.",
    },
    {
      question: "Is the count right for Claude or Gemini?",
      answer: "Not exactly. Anthropic and Google use their own tokenizers, so their counts for the same text will differ. Use this number as a rough guide for them, and as the real count for OpenAI models.",
    },
    {
      question: "Why does a chat use more tokens than this shows?",
      answer: "A chat also counts the system prompt, earlier messages, any files or images you attach and the model's reply. This tool counts only the text you paste.",
    },
    {
      question: "How do I use fewer tokens?",
      answer: "Send clean text instead of raw formats. HTML, Word files and JSON carry markup the model has to read too. Converting them to Markdown keeps the headings and tables but drops most of that markup, and the converters here show the count before and after.",
    },
    {
      question: "Is my text uploaded?",
      answer: "No. The tokenizer downloads once and runs in your browser, so your text never leaves your device.",
    },
  ],
  nextStep: { slug: "pdf-to-text", text: "Need the text out of a PDF first? Extract it, then count it here." },
  related: ["html-to-markdown", "markdown-preview", "csv-to-markdown", "word-counter"],
});
