import { Table } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "markdown-table-generator",
  name: "Markdown Table Generator",
  tagline: "Build a Markdown table in a grid, or paste cells from a spreadsheet.",
  description:
    "Type into a grid, set each column's alignment and get a GitHub-flavored Markdown table for a README, docs or an AI chat. Paste cells from Excel or Google Sheets to fill it, or paste an existing Markdown table to edit it. It runs in your browser, so nothing is uploaded.",
  primaryKeyword: "markdown table generator",
  seoTitle: "Markdown Table Generator and Editor",
  seoDescription:
    "Build a Markdown table in a grid, set column alignment, paste cells from a spreadsheet or edit an existing table. Free, and nothing leaves your device.",
  answer:
    "Markdown Table Generator builds a GitHub-flavored Markdown table from a grid you type into, with left, center or right alignment per column. Paste cells from a spreadsheet to fill it or paste an existing table to edit it. It runs in your browser.",
  category: "markdown",
  keywords: ["markdown table generator", "markdown table editor", "create markdown table", "github table generator", "readme table generator", "markdown table maker"],
  icon: Table,
  howTo: [
    "Type into the grid, add rows and columns, and set each column's alignment.",
    "Or paste cells copied from a spreadsheet, or load an existing Markdown table to edit.",
    "Copy the Markdown or download it as a .md file.",
  ],
  faq: [
    {
      question: "How do I set column alignment in a Markdown table?",
      answer: "With colons in the line under the header: :--- for left, :---: for center and ---: for right. Pick the alignment above each column and the line is written for you.",
    },
    {
      question: "Can I paste from Excel or Google Sheets?",
      answer: "Yes. Copy the cells, click the grid cell where they should start and paste. The grid grows to fit them, up to 500 rows and 30 columns.",
    },
    {
      question: "Can I edit a table I already have?",
      answer: "Yes. Choose Edit an existing table, paste the Markdown and load it. Alignment, escaped pipes and <br> line breaks are read back into the grid.",
    },
    {
      question: "Should the columns be lined up?",
      answer: "Lined-up columns are easier to read as plain text, which helps in a README. Without the padding the table is shorter, which suits pasting into an AI chat. Both show the same table once rendered.",
    },
    {
      question: "Is my data uploaded?",
      answer: "No. The table is built in your browser and nothing is sent to a server. The grid is kept in the page address so you can share it, and that part of the address is never sent to the server.",
    },
  ],
  nextStep: { slug: "markdown-preview", text: "Want to see the table rendered? Open it in the Markdown editor." },
  related: ["csv-to-markdown", "json-to-markdown", "markdown-preview", "html-to-markdown", "markdown-to-pdf"],
});
