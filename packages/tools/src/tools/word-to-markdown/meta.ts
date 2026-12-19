import { FileInput } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "word-to-markdown",
  name: "Word to Markdown",
  tagline: "Convert a Word .docx into clean Markdown and see how many AI tokens it saves.",
  description:
    "Turn a Word document into GitHub-flavored Markdown with its headings, lists, tables, links, bold and italic, ready for an AI chat, a README or a docs site. The page shows the token count before and after. It runs in your browser, so the document is never uploaded.",
  primaryKeyword: "word to markdown",
  seoTitle: "Word to Markdown Converter (DOCX to MD)",
  seoDescription:
    "Convert DOCX to MD: headings, lists, tables and links from a Word file become clean Markdown to copy or download. Free, and the file is never uploaded.",
  answer:
    "Word to Markdown converts a .docx file into clean Markdown (.md) in your browser, keeping headings, lists, tables, links, bold and italic and leaving pictures out. It shows the AI token count of the document as HTML and as Markdown, so you see the saving on your own file.",
  category: "markdown",
  keywords: ["word to markdown", "docx to markdown", "docx to md", "convert word to markdown", "google docs to markdown", "word to md for chatgpt", "mammoth alternative"],
  icon: FileInput,
  howTo: [
    "Drop a .docx file saved by Word, Google Docs or LibreOffice.",
    "Choose whether to keep links.",
    "Check the Markdown and the token count, then copy it or download the .md file.",
  ],
  faq: [
    {
      question: "How do I convert DOCX to MD?",
      answer: "Drop the .docx file here. The Markdown appears at once; press Download .md for the file, or Copy Markdown to paste the text. A line becomes a heading only if it uses a heading style in Word, so set those first if the document has none.",
    },
    {
      question: "Why is Markdown better than a Word file for AI chats?",
      answer: "A .docx is a zip of XML full of styling. Markdown keeps only what carries meaning, such as headings, lists, tables and emphasis, as plain text the model reads directly. The token count before and after is measured on your own document, so you see the difference.",
    },
    {
      question: "What does the token comparison measure?",
      answer: "The same document as clean HTML, the format Word content usually becomes when it is pasted or exported, against the Markdown. Both are counted with the o200k tokenizer used by GPT-4o and newer OpenAI models. Claude and Gemini count differently, so treat their figure as a guide.",
    },
    {
      question: "Is my document uploaded?",
      answer: "No. The document is read and converted in your browser with the open-source Mammoth library. Nothing is sent to a server.",
    },
    {
      question: "Can it convert old .doc files or Google Docs?",
      answer: "It reads .docx only. Open an old .doc in Word or LibreOffice and save it as .docx. In Google Docs, choose File, Download, Microsoft Word (.docx), then drop that file here.",
    },
    {
      question: "What is left out?",
      answer: "Pictures, text boxes, comments, page headers and footers, fonts and colours. Headings come from Word's heading styles, so a line that only looks like a heading because it is big and bold becomes bold text, not a heading.",
    },
  ],
  nextStep: { slug: "markdown-preview", text: "Want to see it rendered or tidy it up? Open it in the Markdown editor." },
  related: ["pdf-to-markdown", "html-to-markdown", "ai-token-counter", "markdown-preview", "pdf-to-word"],
});
