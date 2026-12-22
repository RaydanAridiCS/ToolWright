import { ScrollText } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "pdf-to-markdown",
  name: "PDF to Markdown",
  tagline: "Turn a PDF into clean Markdown with headings, lists and tables, ready to paste into an AI chat.",
  description:
    "Convert a PDF into GitHub-flavored Markdown: large text becomes headings, bullets and numbers become lists, aligned rows become tables, and repeated headers, footers and page numbers are dropped. Scanned pages can be read with English or Arabic OCR. Everything runs in your browser, so your PDF is never uploaded.",
  primaryKeyword: "pdf to markdown",
  seoTitle: "PDF to Markdown Converter for AI, No Upload",
  seoDescription:
    "Convert a PDF to clean Markdown with headings, lists and tables, ready for ChatGPT or Claude. Scans work with OCR. Your PDF never leaves your device.",
  answer:
    "PDF to Markdown converts a PDF into clean Markdown in your browser: headings from font sizes, lists, tables from aligned rows, and no repeated headers or page numbers. Scanned pages can be read with OCR. It shows the token count, so you know what you paste into an AI chat.",
  category: "markdown",
  keywords: ["pdf to markdown", "pdf to md", "convert pdf to markdown", "pdf to markdown for ai", "pdf to markdown for chatgpt", "pdf to llm", "scanned pdf to markdown", "markitdown alternative"],
  icon: ScrollText,
  howTo: [
    "Drop a PDF up to 100 MB. Existing text works up to 300 pages; OCR works up to 100.",
    "Choose how to read the PDF, and whether to detect tables, drop repeated headers and footers, and mark pages.",
    "Press Convert to Markdown, check the result, then copy it or download the .md file.",
  ],
  faq: [
    {
      question: "Why convert a PDF to Markdown before giving it to an AI?",
      answer: "Markdown keeps the structure an AI needs to follow a document, such as headings, lists and tables, as plain text it can read directly. Repeated headers, footers and page numbers are left out, so the model reads only the content. The token count shows how much of the context window the text will use.",
    },
    {
      question: "Does Markdown use fewer tokens than a PDF?",
      answer: "Compared with raw HTML or Word markup, Markdown is usually much smaller. Compared with plain text copied out of a PDF it is about the same size, sometimes slightly larger, because the # and | characters count too. The gain for PDFs is the structure and the removed clutter, and the page shows the real count for your file.",
    },
    {
      question: "Is my PDF uploaded?",
      answer: "No. The PDF reader and the OCR engine run in your browser. Their files load from this site; your document and its text never leave your device.",
    },
    {
      question: "How are headings and tables found?",
      answer: "A PDF stores positioned text, not headings or tables. Text clearly larger than the body becomes a heading, a short bold line becomes a sub-heading, and three or more rows of cells that line up become a table. Check complex layouts such as multi-column pages and merged table cells after converting.",
    },
    {
      question: "Can it read scanned PDFs and Arabic?",
      answer: "Yes. Automatic mode uses English or Arabic OCR on pages that have no text. OCR gives plain paragraphs: it does not recover headings or tables from a picture of a page. Check names and numbers carefully.",
    },
    {
      question: "What does Mark pages do?",
      answer: "It adds a line such as <!-- page 3 --> before each page. It is hidden when the Markdown is displayed, but an AI can see it and tell you which page an answer came from.",
    },
  ],
  nextStep: { slug: "ai-token-counter", text: "Combining it with a prompt? Count the whole thing before you paste it." },
  related: ["pdf-to-text", "pdf-to-word", "ai-token-counter", "markdown-preview", "ocr-pdf"],
});
