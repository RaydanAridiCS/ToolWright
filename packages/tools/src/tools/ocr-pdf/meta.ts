import { ScanText } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "ocr-pdf",
  name: "Searchable PDF (OCR)",
  tagline: "Make scanned PDFs searchable and selectable while keeping their appearance.",
  description: "Add an invisible English or Arabic text layer to a scanned PDF so you can search and select its words. The original pages, images and layout are kept. Everything runs in your browser; your PDF is never uploaded. OCR can make mistakes, so review important names and numbers.",
  primaryKeyword: "ocr pdf",
  seoTitle: "OCR PDF: Make Scanned PDFs Searchable",
  seoDescription: "Make scanned PDFs searchable and selectable with English and Arabic OCR. Keep the original page appearance, privately in your browser with no upload.",
  answer: "OCR PDF adds an invisible text layer to scanned pages so you can search and select their words. English and Arabic recognition runs in your browser without uploading your PDF. Original page appearance is preserved; recognized text may contain mistakes.",
  category: "pdf",
  keywords: ["ocr pdf", "searchable pdf", "make pdf searchable", "scanned pdf ocr", "arabic pdf ocr", "select text in scanned pdf"],
  icon: ScanText,
  howTo: ["Drop a scanned PDF up to 100 MB and 100 pages. It stays on your device.", "Choose English, Arabic or both. Keep Skip pages with existing text on to avoid adding duplicate text, then press Make searchable PDF.", "Download the searchable PDF, open it in your PDF reader, and try searching for a word."],
  faq: [
    { question: "Does my PDF leave my device?", answer: "No. The OCR engine and language files load from this site. Your PDF and its recognized text are processed in your browser and never uploaded." },
    { question: "How long does a long scan take?", answer: "Minutes, because every page is read on your own device. In our test on a laptop, 100 scanned pages took about five minutes in Chromium and eight in Firefox. The time left is shown after the first pages. You can stop at any time and keep a PDF in which the finished pages are searchable." },
    { question: "Will the pages look different?", answer: "The original pages are kept and a text layer is added invisibly. Images and vector content are not replaced by lower-resolution page pictures. The file will usually become larger." },
    { question: "What if my PDF already contains text?", answer: "Pages containing any non-whitespace text are skipped by default, including pages with earlier OCR. A page with a selectable header and a scanned body is also skipped. Turn off the switch to recognize every page; existing text will remain and may then be duplicated." },
    { question: "Does it work with Arabic?", answer: "Yes. Choose Arabic or English and Arabic. Recognition and reading order depend on the scan and the PDF reader. Check copied Arabic text, names and numbers before relying on them." },
    { question: "Can I edit the recognized words?", answer: "This tool adds searchable text without changing the visible scan. To review and edit extracted plain text, use Image to Text. This does not convert the document to Word." },
  ],
  nextStep: { slug: "pdf-to-text", text: "Extract the text from your searchable PDF as a plain text file." },
  related: ["image-to-text", "photo-to-scanned-pdf", "pdf-to-text", "compress-pdf", "remove-blank-pages", "split-pdf"],
});
