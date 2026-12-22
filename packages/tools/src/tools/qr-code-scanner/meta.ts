import { ScanLine } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "qr-code-scanner",
  name: "QR Code Scanner",
  tagline: "Scan QR codes from screenshots and image files in your browser. No upload, no camera.",
  description:
    "Read one or several QR codes from a PNG, JPG, WebP or pasted screenshot locally in your browser. See where a link leads with its domain highlighted before opening anything, or read Wi-Fi, contact cards and plain text. Reads images only — no camera access and no upload.",
  primaryKeyword: "qr code scanner from image",
  seoTitle: "QR Code Scanner From Image, Free & Private",
  seoDescription:
    "Scan QR codes from screenshots or image files in your browser with no upload and no camera. Inspect full URLs, Wi-Fi details and contacts safely.",
  answer:
    "QR Code Scanner from image decodes QR codes from screenshots and image files directly in your browser with no upload and no camera access. It detects multiple, rotated, inverted and low-contrast codes and displays full URLs with the domain highlighted as text before you copy or open anything.",
  category: "image",
  keywords: [
    "qr code scanner from image",
    "scan qr code from screenshot",
    "qr code reader online",
    "decode qr code image",
    "read qr code without camera",
    "qr scanner no upload",
  ],
  icon: ScanLine,
  howTo: [
    "Drop an image file, click to browse, or paste a screenshot with Ctrl+V.",
    "Read every decoded QR code and its type (URL, Wi-Fi, contact card, email, SMS, phone, location or plain text).",
    "Copy the decoded text, or inspect a decoded URL in URL Parser before visiting it.",
  ],
  faq: [
    {
      question: "Does QR Code Scanner use my camera or upload my image?",
      answer: "No. This site disables camera access in its Permissions-Policy header, and this tool reads image files and pasted screenshots strictly in your browser tab without uploading anything.",
    },
    {
      question: "Does it check whether a QR code's URL is safe?",
      answer: "No. It reveals the full destination URL and highlights the domain as plain text without opening it automatically, so you can inspect where it leads yourself. It does not judge or rate whether a site is safe.",
    },
    {
      question: "Can it scan rotated, inverted, low-contrast or multiple QR codes in one image?",
      answer: "Yes. It uses the browser's BarcodeDetector where available and falls back to jsQR with normal, inverted, contrast-enhanced, rotated and multi-code passes.",
    },
    {
      question: "Which barcode formats are supported?",
      answer: "This tool scans QR codes (the format produced by QR Code Generator). Linear 1D barcodes such as EAN, UPC or Code 128 and PDF417 or Data Matrix codes are not guaranteed here.",
    },
  ],
  nextStep: { slug: "url-parser", text: "Decoded a link? Check this address in URL Parser before visiting it." },
  related: ["qr-code-generator", "url-parser", "url-cleaner", "barcode-generator", "2fa-code-generator"],
});
