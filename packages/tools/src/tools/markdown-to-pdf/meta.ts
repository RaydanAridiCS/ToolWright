import { FileDown } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "markdown-to-pdf",
  name: "Markdown to PDF",
  tagline: "Turn Markdown or an AI chat answer into a clean PDF with headings, tables and links.",
  description:
    "Paste Markdown, such as an answer from ChatGPT, Claude or Gemini or a README, and get a PDF with real, selectable text: headings with bookmarks, lists and task lists, tables, code blocks, quotes and clickable links. It runs in your browser, so the text is never uploaded.",
  primaryKeyword: "markdown to pdf",
  seoTitle: "Markdown to PDF Converter, Free and Private",
  seoDescription:
    "Turn Markdown or an AI chat answer into a clean PDF with headings, lists, tables, code and clickable links. Free, and your text never leaves your device.",
  answer:
    "Markdown to PDF turns Markdown, such as an answer copied from ChatGPT, Claude or Gemini, into a PDF with selectable text, headings, lists, tables, code blocks, clickable links and bookmarks. It runs in your browser, so the text is never uploaded.",
  category: "markdown",
  keywords: ["markdown to pdf", "md to pdf", "convert markdown to pdf", "chatgpt answer to pdf", "save ai chat as pdf", "readme to pdf"],
  icon: FileDown,
  howTo: [
    "Paste your Markdown, open a .md file, or try the sample.",
    "Pick the page size and text size, and whether to number the pages.",
    "Create the PDF, check the first-page preview, then download it.",
  ],
  faq: [
    {
      question: "How do I save a ChatGPT, Claude or Gemini answer as a PDF?",
      answer: "Copy the answer with the copy button under it (ChatGPT and Claude copy answers as Markdown), paste it here and create the PDF. Headings, lists, tables and code keep their formatting.",
    },
    {
      question: "Is the text in the PDF selectable and searchable?",
      answer: "Yes. The PDF is made of real text, not pictures of text, so you can search it, select it and copy from it. Headings also become bookmarks in the reader's side panel.",
    },
    {
      question: "Which languages can it print?",
      answer: "English and other Latin-script languages, Vietnamese, Cyrillic and Greek, and Arabic and Hebrew: the letters are joined and set right to left, and right-to-left paragraphs, lists and tables run from the right. Hebrew has not yet been checked by a Hebrew reader. Indic scripts, Thai, Chinese, Japanese and Korean are not supported yet: use Markdown to Word for those. Emoji are left out, and the page lists which characters were dropped.",
    },
    {
      question: "Are images in the Markdown included?",
      answer: "No. Images in Markdown are links to files somewhere else, and fetching them would send requests from your browser. The PDF shows the image's description in their place.",
    },
    {
      question: "Is my text uploaded?",
      answer: "No. The PDF is laid out in your browser. The only download is a font file from this site, and only when the text uses letters outside Western European languages.",
    },
  ],
  nextStep: { slug: "markdown-to-word", text: "Need to edit the document? Make a Word file instead." },
  related: ["word-to-pdf", "markdown-to-word", "markdown-preview", "pdf-to-markdown", "merge-pdf", "pdf-page-numbers", "cv-maker"],
});
