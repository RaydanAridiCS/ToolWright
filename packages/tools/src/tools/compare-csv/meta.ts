import { GitCompareArrows } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "compare-csv",
  name: "Compare Two CSV Files",
  tagline: "See which rows were added, removed or changed between two CSV files.",
  description:
    "Open last month's list and this month's list and see what changed. Rows are matched by a key column, so another row order or a new column does not mark everything as different. Old and new values stand side by side, and the result downloads as CSV. The files stay on your device.",
  primaryKeyword: "compare csv files",
  seoTitle: "Compare CSV Files: See Which Rows Changed",
  seoDescription:
    "Compare two CSV files by a key column. See added, removed and changed rows with old and new values, whatever the row order. Nothing is uploaded.",
  answer:
    "Compare Two CSV Files matches the rows of two files by a key column, such as an ID, and shows which rows were added, removed or changed, with the old and new value. Row order, column order and separators may differ. It runs in your browser, so the files are not uploaded.",
  category: "data",
  keywords: ["compare csv files", "csv diff", "compare two csv files", "csv compare", "find differences between two csv files", "compare two lists"],
  icon: GitCompareArrows,
  howTo: [
    "Open or paste the old file and the new file. The separator and the names in the first row are found for you.",
    "Check the column under Match rows by. It should have a different value in every row, such as an ID.",
    "Look at the added, removed and changed rows, and download them as CSV.",
  ],
  faq: [
    { question: "What is the key column, and which one do I choose?", answer: "The column that says which rows belong together, such as an ID, an email address or an order number. The page suggests one whose values are all different. If no single column is enough, add a second one. Without a key, whole rows are compared, and a row can only be added or removed." },
    { question: "What if a key comes more than once?", answer: "Then it is not clear which rows belong together. Rows that are the same in both files are matched, and the others are listed as repeated key. They are never matched by guessing." },
    { question: "Can the files have different separators or columns?", answer: "Yes. One can use commas and the other semicolons, and the columns can be in another order. Columns are matched by name. A column that only one file has is named above the table and does not count as a change." },
    { question: "Does it treat 1.0 and 1 as the same?", answer: "Only when you turn that on. Every value is text at first, so 007 and 7 are different. With the setting on, 1.0, +1 and 001 are all the same as 1. Numbers with a comma, such as 1,5, are always compared as text." },
    { question: "How large can the files be?", answer: "Up to 50 MB and 500,000 rows each, with at most 2,000 columns. How large a file really works depends on the memory of your device. The table shows up to 60 columns, and the download has all of them." },
    { question: "Can I compare two Excel files?", answer: "Not directly. Save the sheets as CSV first, for example with Excel to CSV on this site, and compare the two CSV files." },
  ],
  nextStep: { slug: "excel-to-csv", text: "Is one of the lists an Excel workbook? Turn it into CSV first." },
  related: ["csv-viewer", "excel-to-csv", "text-diff", "json-diff", "csv-delimiter-converter", "json-csv-converter", "compare-pdf"],
});
