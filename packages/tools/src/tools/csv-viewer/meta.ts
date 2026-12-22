import { TableProperties } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "csv-viewer",
  name: "CSV Viewer and Cleaner",
  tagline: "Open a CSV file as a table, clean it, and save the rows you need.",
  description:
    "Look at a CSV file without a spreadsheet that drops leading zeros or turns codes into dates. Sort, search and filter it, take out duplicates, empty rows and stray spaces, choose the columns, and download the result. Every value stays text, and the file stays on your device.",
  primaryKeyword: "csv viewer",
  seoTitle: "CSV Viewer: Open, Filter and Clean CSV",
  seoDescription:
    "Open a CSV file as a table in your browser. Sort, filter, remove duplicates and empty rows, and keep leading zeros. Nothing is uploaded.",
  answer:
    "CSV Viewer and Cleaner opens a CSV file as a table that you can sort, search and filter, removes duplicate rows, empty rows and extra spaces, and saves what you see. Every value stays text, so 007 stays 007. It works with up to 500,000 rows and runs in your browser, so nothing is uploaded.",
  category: "data",
  keywords: ["csv viewer", "open csv file", "csv reader", "remove duplicates from csv", "clean csv", "csv editor online"],
  icon: TableProperties,
  howTo: [
    "Open or paste a CSV file. The separator and the names in the first row are found for you.",
    "Use the buttons under Clean up. Each step says how many rows it changed, and Undo takes it back.",
    "Search, filter and sort the rows, and choose and order the columns.",
    "Pick a separator and download the rows and columns that are shown.",
  ],
  faq: [
    { question: "Why do leading zeros disappear in a spreadsheet, and not here?", answer: "A spreadsheet turns 007 into the number 7 when it opens a CSV file, and some codes into dates. This page treats every value as text and writes it back unchanged. If you open the download in a spreadsheet, import it and set such columns to text, or it does the same again." },
    { question: "How are values sorted?", answer: "Numbers by size first, then texts by letter, and empty values last. Dates sort correctly when they start with the year, as in 2026-01-31. Dates such as 31/01/2026 are sorted as text. Sorting only changes the order, never a value." },
    { question: "Which problems does it find?", answer: "Rows with too few or too many fields, rows with another separator, quotes that are never closed, and letters that were saved in the wrong encoding, such as Ã© in place of é. It names the lines and can show only those rows. It does not repair them, and it cannot tell whether a value is correct." },
    { question: "What does the download look like?", answer: "It has the rows and columns that are shown, in the same order. A row with too few fields gets empty ones, empty lines are left out, and quotes are written only where they are needed. Lines end the way most programs expect it (CRLF)." },
    { question: "Can I change a single value?", answer: "No. This page cleans, sorts and filters whole rows and columns. To edit single cells, use a spreadsheet or a text editor." },
    { question: "How large can the file be?", answer: "Up to 100 MB, 500,000 rows and 2,000 columns. How large a file really works depends on the memory of your device. The table shows up to 60 columns at a time, and the download has all that are turned on." },
  ],
  nextStep: { slug: "compare-csv", text: "Got a newer version of the same list? See which rows changed." },
  related: ["compare-csv", "excel-to-csv", "csv-delimiter-converter", "json-csv-converter", "csv-to-markdown", "test-data-generator"],
});
