import { FileType } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "pdf-to-word",
  name: "PDF to Word",
  tagline: "Turn PDF text into an editable Word document, privately in your browser.",
  description: "Convert a PDF to an editable DOCX with paragraphs, headings, basic aligned tables, supported embedded images and source page breaks. Optional English and Arabic OCR reads scanned pages. Everything runs in your browser, without uploading your PDF. Complex layouts and exact formatting may need correction in Word.",
  primaryKeyword: "pdf to word",
  seoTitle: "PDF to Word: Editable DOCX, No Upload",
  seoDescription: "Convert PDF text and scans to an editable Word document with local English and Arabic OCR. Keep basic tables and images without uploading your PDF.",
  answer: "PDF to Word converts PDF text into editable DOCX paragraphs, headings and basic tables in your browser. Supported embedded images and source page breaks are included. English and Arabic OCR can read scans. Complex layouts may need correction in Word.",
  category: "pdf",
  keywords: ["pdf to word", "pdf to docx", "convert pdf to word", "editable word from pdf", "scanned pdf to word", "arabic pdf to word"],
  icon: FileType,
  howTo: ["Drop a PDF up to 100 MB. Existing-text conversion supports 300 pages; OCR supports 100.", "Choose how to read the PDF, select a language for OCR, and choose whether to include images and detect basic tables.", "Press Convert to Word, download the DOCX, and review its text and formatting in Word."],
  faq: [
    { question: "Is my PDF uploaded?", answer: "No. The PDF reader, OCR engine and Word exporter run locally in your browser. Runtime files load from this site; your document and text never leave your device." },
    { question: "Is the Word document actually editable?", answer: "Yes. Recognized text becomes real Word paragraphs and table cells. The converter does not use pictures of whole PDF pages as a substitute for editable text." },
    { question: "Will it look exactly like my PDF?", answer: "No. PDF stores positioned content rather than Word paragraphs and tables. Text is reflowed into an editable document. Fonts, columns, complex tables, vector graphics, footnotes and precise positioning may need manual correction. Source page breaks are retained, but Word may add pages as text reflows." },
    { question: "Can I convert scanned PDFs and Arabic?", answer: "Yes. Automatic mode uses English or Arabic OCR on pages without existing text. Recognize every page uses OCR throughout, producing plain editable text without recovering the scan's font styling or tables. Check names and numbers carefully. Handwriting may not read well." },
    { question: "Why is an image missing?", answer: "Supported raster images are included in reading order. Page-sized scan images are omitted so the text stays editable. Vector drawings, image masks, some repeated images and very large pictures may be skipped. Turn off Include embedded images if you only need text." },
    { question: "What if a scanned page already has a selectable header?", answer: "Automatic mode treats any existing text as the page's text. If a scan has only a selectable header or an incorrect old OCR layer, choose Recognize every page to read the entire page image." },
  ],
  nextStep: { slug: "word-to-pdf", text: "Finished editing in Word? Turn the .docx back with Word to PDF." },
  related: ["word-to-pdf", "ocr-pdf", "edit-pdf", "pdf-to-text", "extract-pdf-images", "compare-pdf", "image-to-text", "split-pdf"],
});
