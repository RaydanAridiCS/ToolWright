import { Grid3x3 } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "pdf417-generator",
  name: "PDF417 Generator",
  tagline: "Make the wide stacked barcode seen on ID cards and boarding passes, as an SVG.",
  description:
    "Turn text into a PDF417: a wide barcode built from stacked rows of bars, read along its whole width. Download it as an SVG for a document, a badge or a label. It is drawn in your browser.",
  category: "generators",
  keywords: [
    "pdf417 generator",
    "pdf417 barcode",
    "2d barcode generator",
    "create pdf417",
    "pdf417 svg",
    "free pdf417 generator",
    "shipping barcode generator",
  ],
  icon: Grid3x3,
  howTo: [
    "Type or paste the text, up to 1,850 characters.",
    "Click Generate. The barcode is wide and low, so leave a wide strip for it on the page.",
    "Download the SVG, place it with white space on all sides, and test it with the scanner you will use.",
  ],
  faq: [
    {
      question: "Is my data uploaded?",
      answer: "No. The barcode is drawn in your browser from the text you type. Nothing is sent anywhere.",
    },
    {
      question: "How much text fits in a PDF417?",
      answer: "This tool takes up to 1,850 characters. Plain letters reach that; text that keeps switching between letters and digits fills the barcode sooner, at about 1,200 characters, and other alphabets at about 550. If yours is too long, the tool says so.",
    },
    {
      question: "Is a PDF417 related to PDF files?",
      answer: "No, the name is a coincidence. Here PDF stands for portable data file, and 417 describes the pattern: each symbol has 4 bars and 4 spaces and is 17 units wide.",
    },
    {
      question: "Can I make a driving licence or shipping barcode with it?",
      answer: "No. Licences and carrier labels need data in an exact layout that only the issuer or the carrier can give you. This tool encodes the plain text you type, which suits your own badges, tickets, forms and stock records.",
    },
  ],
  primaryKeyword: "pdf417 generator",
  seoTitle: "PDF417 Generator, Free SVG",
  seoDescription:
    "Make a PDF417, the wide stacked barcode seen on ID cards and boarding passes, from up to 1,850 characters of text. Free SVG download, no upload.",
  answer:
    "PDF417 Generator turns up to 1,850 characters of text into the wide, stacked barcode seen on ID cards and boarding passes. Type the text, click Generate and download the SVG. The barcode is drawn in your browser and the text is not uploaded.",
  nextStep: { slug: "barcode-generator", text: "Need a 1D barcode? Try the barcode generator." },
  related: ["barcode-generator", "data-matrix-generator", "qr-code-generator"],
});
