import { QrCode } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "data-matrix-generator",
  name: "Data Matrix Generator",
  tagline: "Make a small square barcode for parts, labels and serial numbers, as an SVG.",
  description:
    "Turn a serial number, a part number or any short text into a Data Matrix: a small square barcode that still reads when there is little room for it. Download it as an SVG that prints sharply at any size. It is drawn in your browser.",
  category: "generators",
  keywords: [
    "data matrix generator",
    "data matrix barcode",
    "2d barcode generator",
    "create data matrix",
    "data matrix svg",
    "free data matrix generator",
    "ecc200 generator",
  ],
  icon: QrCode,
  howTo: [
    "Type the serial number, part number or text. Spaces at the start and the end are dropped.",
    "Click Generate. The square grows with the text, so keep it short for a small label.",
    "Download the SVG, print one at its final size and scan it before you print the rest.",
  ],
  faq: [
    {
      question: "Is my data uploaded?",
      answer: "No. The barcode is drawn in your browser from the text you type. Nothing is sent anywhere.",
    },
    {
      question: "How much text fits in a Data Matrix?",
      answer: "Up to 3,116 digits or 2,335 English letters. Mixed sentences and other alphabets hold fewer: about 770 Arabic letters, for example. A label that has to be small should carry far less, because every extra character adds squares.",
    },
    {
      question: "Data Matrix or QR code: which should I use?",
      answer: "Use a QR code when people will scan it with a phone, since phone cameras recognise it. Use a Data Matrix when a machine or a handheld scanner reads it and the space is tiny: for a short text it needs fewer squares than a QR code.",
    },
    {
      question: "Can it make a GS1 DataMatrix for products or medicines?",
      answer: "No. A GS1 DataMatrix starts with a special marker and follows fixed rules for its numbers, and this tool writes plain text only. It suits your own part numbers, serial numbers and stock labels.",
    },
  ],
  primaryKeyword: "data matrix generator",
  seoTitle: "Data Matrix Generator, Free SVG",
  seoDescription:
    "Turn a serial number, part number or short text into a Data Matrix, the small square barcode for tight labels. Free SVG download, made in your browser.",
  answer:
    "Data Matrix Generator draws the small square barcode used on parts, circuit boards and tight labels. Type a serial number or text of up to 3,116 digits or 2,335 letters, and download an SVG that stays sharp at any print size. Nothing is uploaded.",
  nextStep: { slug: "qr-code-generator", text: "Need a QR code instead? Generate one here." },
  related: ["qr-code-generator", "barcode-generator", "pdf417-generator"],
});
