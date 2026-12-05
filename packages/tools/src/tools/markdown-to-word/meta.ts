import { FileType } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "markdown-to-word",
  name: "Markdown to Word",
  tagline: "Turn Markdown or an AI chat answer into an editable Word document.",
  description:
    "Paste Markdown, such as an answer from ChatGPT, Claude or Gemini, and get an editable .docx that uses Word's own heading styles, numbered and bulleted lists, tables, links, code and quotes. Opens in Word, Google Docs and LibreOffice. It runs in your browser, so the text is never uploaded.",
  primaryKeyword: "markdown to word",
  seoTitle: "Markdown to Word Converter (MD to DOCX)",
  seoDescription:
    "Convert Markdown or an AI chat answer into an editable Word .docx with real headings, lists, tables and links. Free, and your text never leaves your device.",
  answer:
    "Markdown to Word turns Markdown, such as an answer copied from ChatGPT, Claude or Gemini, into an editable .docx with Word's own heading styles, numbered and bulleted lists, tables, links and code. It runs in your browser, so the text is never uploaded.",
  category: "markdown",
  keywords: ["markdown to word", "markdown to docx", "md to docx", "chatgpt answer to word", "convert markdown to word", "pandoc alternative"],
  icon: FileType,
  howTo: [
    "Paste your Markdown, open a .md file, or try the sample.",
    "Optionally set a title and the page size.",
    "Create the Word document and download the .docx.",
  ],
  faq: [
    {
      question: "How do I get a ChatGPT, Claude or Gemini answer into Word?",
      answer: "Copy the answer with the copy button under it (ChatGPT and Claude copy answers as Markdown), paste it here and create the document.",
    },
    {
      question: "Do headings work in Word's navigation pane?",
      answer: "Yes. Headings use Word's built-in Heading 1 to Heading 6 styles, so they appear in the navigation pane and a table of contents picks them up.",
    },
    {
      question: "Does it handle Arabic, Hebrew, Chinese or Japanese?",
      answer: "Yes. Word lays out the text itself, so any language your installed fonts cover prints. Paragraphs in Arabic or Hebrew are set right to left.",
    },
    {
      question: "Can I open the file in Google Docs?",
      answer: "Yes. Upload the .docx to Google Drive and open it with Google Docs. It also opens in LibreOffice and Pages.",
    },
    {
      question: "Is my text uploaded?",
      answer: "No. The document is built in your browser with the open-source docx library. Nothing is sent to a server.",
    },
  ],
  nextStep: { slug: "markdown-to-pdf", text: "Need a file to send as it is? Make a PDF instead." },
  related: ["markdown-to-pdf", "word-to-markdown", "markdown-preview", "pdf-to-word", "html-to-markdown"],
});
