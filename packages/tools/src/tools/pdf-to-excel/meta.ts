import { Table } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "pdf-to-excel",
  name: "PDF to Excel & CSV",
  tagline: "Extract PDF tables to Excel (.xlsx) and CSV in your browser, with column review and no upload.",
  description:
    "Detect aligned tables in invoices, bank statements and reports directly in your browser. Review every table before exporting, merge tables that span pages, drag or nudge column boundaries with the keyboard, and export clean CSV or Excel (.xlsx) files with identifiers and leading zeros kept intact. Nothing is uploaded.",
  primaryKeyword: "pdf to excel",
  seoTitle: "PDF to Excel & CSV Tables, Free and Private",
  seoDescription:
    "Extract PDF tables to Excel (.xlsx) or CSV locally. Review columns, merge multi-page tables and keep IDs intact without uploading your statement.",
  answer:
    "PDF to Excel & CSV extracts aligned tables from PDF statements, invoices and reports in your browser without uploading your file. Review and adjust column boundaries, merge tables across pages, and export CSV or an Excel .xlsx workbook while keeping IDs, leading zeros, dates and currencies intact.",
  category: "pdf",
  keywords: [
    "pdf to excel",
    "pdf to csv",
    "extract tables from pdf",
    "pdf table to excel",
    "bank statement pdf to excel",
    "pdf to xlsx no upload",
  ],
  icon: Table,
  howTo: [
    "Drop a text-based PDF up to 100 MB and 300 pages.",
    "Review each detected table, merge multi-page tables if needed, and drag or arrow-nudge any column divider.",
    "Pick a CSV decimal separator if needed, then download Excel (.xlsx) or CSV.",
  ],
  faq: [
    {
      question: "Are my bank statements or invoices uploaded?",
      answer:
        "No. PDF text reading, table detection, and CSV or .xlsx generation all run in your browser tab. Your statements and figures never leave your device.",
    },
    {
      question: "Will Excel strip leading zeros or turn account numbers into scientific notation?",
      answer:
        "No. Identifiers with leading zeros, numbers of 12 digits or more, dates and currency values are written as explicit text cells in the .xlsx file so Excel, LibreOffice and Google Sheets keep them unchanged.",
    },
    {
      question: "What if a table continues across several pages?",
      answer:
        "Use Merge with previous table on the continuation table in the review step. With Drop repeated header on merge enabled, duplicate header rows at the top of later pages are removed automatically.",
    },
    {
      question: "Does it work on scanned PDFs?",
      answer:
        "No. Scanned PDFs store images rather than positioned text. Run OCR PDF first to add a selectable text layer, then review the extracted tables here.",
    },
    {
      question: "Can automatic table detection get a column wrong?",
      answer:
        "Yes. PDFs store positioned text rather than spreadsheet grids, so narrow column gaps or merged cells can be misread. Use the column divider ruler (mouse drag or Left/Right arrow keys) to adjust splits and always check exported numbers against the source PDF.",
    },
  ],
  nextStep: { slug: "ocr-pdf", text: "Working with a scanned statement? Make it searchable first with OCR PDF." },
  related: ["pdf-to-word", "ocr-pdf", "pdf-to-text", "pdf-to-markdown", "json-csv-converter"],
});
