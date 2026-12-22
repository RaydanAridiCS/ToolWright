import { ScanText } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "image-to-text",
  name: "Image to Text (OCR)",
  tagline: "Copy English and Arabic text from pictures, screenshots and scanned PDFs.",
  description: "Read printed English and Arabic text in a picture or scanned PDF, then correct, copy or download it. Recognition runs in your browser using files served by this site; your document never leaves your device. Clear, upright scans work best. Handwriting and complex layouts may not read well.",
  primaryKeyword: "image to text",
  seoTitle: "Image to Text: Free OCR, No Upload",
  seoDescription: "Extract English and Arabic text from pictures, screenshots and scanned PDFs. Correct, copy or download the text privately in your browser.",
  answer: "Image to Text uses OCR to read printed English and Arabic text from images and scanned PDFs in your browser. Copy, edit or download the result without uploading your document. Recognition can make mistakes, especially with handwriting or complex layouts.",
  category: "image",
  keywords: ["image to text", "extract text from image", "ocr", "arabic ocr", "scan to text", "screenshot to text", "scanned pdf to text", "picture to text"],
  icon: ScanText,
  howTo: [
    "Drop a PNG, JPG, WebP or PDF, up to 100 MB and 100 PDF pages.",
    "Choose English, Arabic or both, then press Extract text. The first run loads the engine and language files.",
    "Review and correct the recognized text, then copy it or download a .txt file.",
  ],
  faq: [
    { question: "Are my images or PDFs uploaded?", answer: "No. Recognition runs in a worker on your device. The engine and language files are downloaded from this site; your document and recognized text are never sent to a server." },
    { question: "Does it support Arabic and English together?", answer: "Yes. Choose English and Arabic for a document containing both. Select a single language when possible; it uses less memory and can improve recognition." },
    { question: "Can it read scanned PDFs?", answer: "Yes. Each page is drawn and read in order, up to 100 pages. A long scan takes minutes: the page shows the time left after the first pages, and you can stop and keep what is finished. The result is plain text with page markers, not a searchable PDF or a Word document." },
    { question: "Why are some words wrong?", answer: "OCR is an estimate. Use clear, upright images with strong contrast and review names and numbers carefully. Handwriting, small text and complicated tables may not read correctly. Formatting is not preserved." },
  ],
  nextStep: { slug: "whitespace-cleaner", text: "Clean up extra spaces and line breaks in the extracted text." },
  related: ["ocr-pdf", "pdf-to-text", "image-crop", "word-counter", "pdf-to-images", "hide-part-of-image"],
});
