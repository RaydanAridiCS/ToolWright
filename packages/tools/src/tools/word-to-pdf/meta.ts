import { FileOutput } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "word-to-pdf",
  name: "Word to PDF",
  tagline: "Convert Word .docx files to clean, selectable PDFs in your browser, with no upload.",
  description:
    "Reflow one or more Word .docx files into clean PDFs with selectable text, headings, lists, simple tables, embedded images, clickable links and bookmarks. Runs locally in your browser without uploading your documents. Exact Word fonts, columns, text boxes, headers and footers, tracked changes and old .doc files are not preserved.",
  primaryKeyword: "word to pdf",
  seoTitle: "Word to PDF Converter, Free and No Upload",
  seoDescription:
    "Convert Word .docx documents to selectable PDFs with headings, tables, links and images. Free, private, and files never leave your browser.",
  answer:
    "Word to PDF reflows Word .docx files into clean, selectable PDF documents in your browser with headings, lists, simple tables, images, clickable links and manual page breaks. Files never leave your device. It does not reproduce exact Word layouts or read pre-2007 .doc files.",
  category: "pdf",
  keywords: [
    "word to pdf",
    "docx to pdf",
    "convert word to pdf",
    "convert docx to pdf",
    "word to pdf no upload",
    "private word to pdf",
  ],
  icon: FileOutput,
  howTo: [
    "Drop one or more Word (.docx) files up to 100 MB each.",
    "Choose the page size (A4 or US Letter), margins, and whether to keep manual page breaks or add page numbers.",
    "Click Convert to PDF, check the first-pages preview, and download each PDF or continue in another PDF tool.",
  ],
  faq: [
    {
      question: "Is my Word document uploaded?",
      answer:
        "No. Reading the .docx file and laying out the PDF run inside a browser worker on your device. Only a Noto Sans font file is fetched from this site if your document uses characters outside Western European scripts.",
    },
    {
      question: "Will the PDF look identical to Microsoft Word?",
      answer:
        "No. This tool reflows the document into clean, selectable PDF pages rather than reproducing Word's exact pagination. Text, headings, bold and italic, lists, simple tables, embedded images, clickable links and manual page breaks are kept; exact fonts, multi-column layouts, text boxes, headers and footers, tracked changes and embedded charts are not.",
    },
    {
      question: "Are old .doc files from before 2007 supported?",
      answer:
        "No. Only modern .docx files from Word, Google Docs or LibreOffice are supported. If you have an older .doc file, open it in Word or LibreOffice, save a copy as .docx, and convert that file.",
    },
    {
      question: "Which languages and scripts can it print?",
      answer:
        "English and other Latin-script languages, Vietnamese, Cyrillic and Greek are supported. Documents containing Arabic, Hebrew, Indic scripts, Thai, Chinese, Japanese or Korean are refused with a clear message instead of producing a broken PDF.",
    },
    {
      question: "Can I convert several Word files at once?",
      answer:
        "Yes. Drop up to 25 .docx files (up to 100 MB each) to create one PDF per document. You can preview the first pages of each PDF, download files individually, save them all as one ZIP archive, or hand a PDF straight into Merge PDF or Compress PDF.",
    },
  ],
  nextStep: { slug: "merge-pdf", text: "Converted several documents? Combine them with Merge PDF." },
  related: ["pdf-to-word", "markdown-to-pdf", "merge-pdf", "compress-pdf", "compare-pdf", "word-to-markdown", "cv-maker"],
});
