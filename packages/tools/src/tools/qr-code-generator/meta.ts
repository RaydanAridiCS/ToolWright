import { QrCode } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "qr-code-generator",
  name: "QR Code Generator",
  tagline: "Free QR codes for links, Wi-Fi, contacts and more. They never expire.",
  description:
    "Create QR codes for URLs, text, Wi-Fi networks, contact cards (vCard), email, SMS, phone numbers and map locations. Download as SVG or PNG. Codes are generated in your browser, are static (no tracking redirect) and never expire.",
  primaryKeyword: "qr code generator",
  seoTitle: "QR Code Generator: Free, No Expiry, No Sign-Up",
  seoDescription:
    "Make free QR codes for links, Wi-Fi, contacts, email and more. Download SVG or PNG. Static codes that never expire. Nothing is uploaded.",
  answer:
    "QR Code Generator makes QR codes for URLs, text, Wi-Fi networks, contact cards, email, SMS, phone numbers and map locations, and lets you download them as SVG or PNG. The codes are generated in your browser, are static with no tracking redirect, and never expire.",
  category: "design",
  keywords: ["qr code generator", "free qr code", "wifi qr code", "vcard qr", "qr code svg", "qr code png", "static qr code"],
  icon: QrCode,
  popular: true,
  goodToKnow: [
    { label: "Content", text: "URL or text, Wi-Fi, vCard, email, SMS, phone number and map location." },
    { label: "Error correction", text: "L (7%), M (15%, the default), Q (25%) or H (30%). If the content is too long for a QR code, the tool says so." },
    { label: "Output", text: "SVG, or PNG drawn at a scale of about 1,024 pixels divided by the chosen size, which gives 960 pixels at the default size of 320." },
    { label: "Style", text: "Size 128 to 640 pixels, quiet zone 0 to 8 modules (default 4), optional rounded dots and custom colours. A warning shows when the contrast is low." },
    { label: "Wi-Fi password", text: "The Wi-Fi password is left out of the share link. The other fields are kept in the page address." },
  ],
  uses: [
    "Let guests join your Wi-Fi by scanning a code.",
    "Link a poster or flyer to a web page.",
    "Share contact details as a vCard.",
    "Pre-fill an email or an SMS message.",
  ],
  howTo: ["Choose what the code holds, such as a link or Wi-Fi details.", "Fill in the details and pick a size and colors.", "Download the code as SVG or PNG."],
  faq: [
    { question: "Will my QR code stop working?", answer: "No. These are static QR codes: the content is encoded directly in the image, with no redirect service in between. They keep working forever and nothing about scans is tracked." },
    { question: "What error correction level should I choose?", answer: "Medium (M) suits most uses. Choose Quartile or High if the code will be printed small, worn, or have a logo placed over it, at the cost of a denser pattern." },
    { question: "Should I download SVG or PNG?", answer: "Choose SVG for print, posters or design software because it scales sharply to any size. Choose PNG for quick sharing, slides or apps that only accept raster images." },
    { question: "Is my Wi-Fi password uploaded or put in the URL?", answer: "No. Wi-Fi QR codes are generated locally in your browser, and the Wi-Fi password is excluded from shareable links so it never appears in your address bar." },
  ],
  nextStep: { slug: "barcode-generator", text: "Labelling products? Make an EAN or Code 128 barcode." },
  related: ["qr-code-scanner", "utm-builder", "url-cleaner", "barcode-generator", "data-matrix-generator", "image-to-base64", "2fa-code-generator"],
});
