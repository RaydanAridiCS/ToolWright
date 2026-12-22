import { ReceiptText } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "invoice-generator",
  name: "Invoice Generator",
  tagline: "Create A4 or Letter PDF invoices locally with exact totals and JSON backup.",
  description:
    "Build a clean PDF invoice with selectable text, seller and buyer fields, line items, mixed tax rates, discounts, payment details and an optional PNG or JPEG logo. Everything runs locally in your browser with no account, no upload and opt-in draft saving.",
  primaryKeyword: "invoice generator",
  seoTitle: "Invoice Generator Online Free, PDF, No Upload",
  seoDescription:
    "Create a clean PDF invoice in your browser with automatic tax and discount totals, logo support and JSON backup. Free, no account, no upload.",
  answer:
    "Invoice Generator creates A4 or Letter PDF invoices with selectable text, line-item tax totals, discounts, optional logo and JSON export directly in your browser. Nothing is uploaded and no account is needed; this tool creates a document and does not provide tax or legal advice.",
  category: "generators",
  keywords: [
    "invoice generator",
    "free invoice generator",
    "pdf invoice maker",
    "create invoice online",
    "freelance invoice generator",
    "invoice template pdf",
    "no account invoice generator",
  ],
  icon: ReceiptText,
  howTo: [
    "Fill in seller and buyer details, invoice number, dates, currency formatting and optional logo.",
    "Add line items with quantities, unit prices, per-line tax rates and an optional percentage or fixed discount; watch the live preview update.",
    "Click Generate PDF invoice to download the A4 or Letter PDF, hand it off to Sign PDF or Protect PDF, or export JSON for future edits.",
  ],
  faq: [
    {
      question: "Are my client names, prices or bank details uploaded anywhere?",
      answer:
        "No. The live preview and PDF are built entirely in your browser tab, and invoice fields are never written to the URL. Draft saving in localStorage is off by default and includes a one-click Delete saved data button.",
    },
    {
      question: "Does this tool check local tax laws or VAT compliance?",
      answer:
        "No. Invoice Generator produces a formatted PDF document using integer minor-unit arithmetic for totals, discounts and mixed tax rates. It does not give tax or legal advice and does not know any country's invoicing requirements.",
    },
    {
      question: "Which languages and scripts work in the exported PDF?",
      answer:
        "English and European Latin scripts (including accents, Polish, Czech, Turkish and Vietnamese), Cyrillic and Greek are supported with selectable text. Arabic, Hebrew, CJK and Indic scripts are not supported yet and will show a clear message naming the unsupported characters before download.",
    },
    {
      question: "How can I reuse an invoice later without an account?",
      answer:
        "Click Export JSON to save a portable backup file on your device, and Import JSON whenever you want to load and edit it again. You can also turn on Remember draft in this browser if you prefer local browser storage.",
    },
  ],
  nextStep: { slug: "sign-pdf", text: "Need to sign or stamp your invoice PDF? Open it next in Sign PDF." },
  related: ["sign-pdf", "pdf-watermark", "protect-pdf", "compress-pdf", "cv-maker"],
});
