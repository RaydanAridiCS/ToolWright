import { Sheet } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "excel-to-csv",
  name: "Excel to CSV, TSV & JSON",
  tagline: "Turn the sheets of an Excel workbook into CSV, TSV or JSON files.",
  description:
    "Open an .xlsx workbook, choose a sheet, look at the first rows and save it as CSV, TSV or JSON, or save all sheets in one ZIP. Dates come out in the style you choose, Arabic and accents stay intact, and the page warns about long numbers, formulas without a result and texts that could run as a formula.",
  primaryKeyword: "excel to csv",
  seoTitle: "Excel to CSV Converter for XLSX Files",
  seoDescription:
    "Convert an Excel workbook to CSV, TSV or JSON in your browser. Choose the sheet, separator and date style, or save all sheets as a ZIP. No upload.",
  answer:
    "Excel to CSV opens an .xlsx workbook in your browser and saves a sheet as CSV, TSV or JSON, or all sheets as a ZIP. You choose the separator, the date style and what happens to empty rows. The file is not uploaded.",
  category: "data",
  keywords: ["excel to csv", "xlsx to csv", "xlsx to json", "excel to json", "convert excel to csv", "xlsx to tsv"],
  icon: Sheet,
  howTo: [
    "Drop an .xlsx file on the page.",
    "Choose the sheet, the format, the separator and the date style, and check the preview.",
    "Read the notes about long numbers, formulas and hidden rows, if there are any.",
    "Download the sheet, or all sheets as a ZIP.",
  ],
  goodToKnow: [
    { label: "Files", text: "Reads .xlsx and .xlsm up to 100 MB. Old .xls files, .xlsb, .ods and workbooks with a password are refused, with a note on what to do." },
    { label: "Formulas", text: "Formulas are not calculated. You get the result that was saved last. A formula without a saved result leaves an empty field, and the page says where." },
    { label: "Long numbers", text: "Excel keeps 15 digits of a number and drops zeros in front. What Excel already changed is gone from the file, and no converter can bring it back." },
    { label: "Numbers", text: "Numbers are written with a point, without currency signs or rounding, and 25% as 0.25. An Excel that uses a decimal comma can misread 1.5 as a date." },
    { label: "Dates", text: "Excel stores dates as day numbers from 1900, or from 1904 in older Mac files. Both are read, and you choose how dates are written." },
  ],
  uses: [
    "Import a spreadsheet into a shop, a database or an accounting program.",
    "Turn an Excel sheet into JSON for a script.",
    "Save every sheet of a workbook as its own file.",
    "Make a CSV file that Excel opens with correct accents and Arabic.",
  ],
  faq: [
    {
      question: "Why does Excel show strange characters when I open a CSV?",
      answer:
        "Without a mark at the start, Excel may read a UTF-8 file in an older encoding, and é becomes Ã©. This page adds the mark unless you turn it off. If all text lands in one column, choose the other separator.",
    },
    {
      question: "What happened to the zeros in front of my numbers?",
      answer:
        "If a cell was stored as text, 00420 stays 00420. If it was stored as a number, Excel kept only 420. When the cell has a format such as 00000, the page puts the zeros back. Excel drops them again if you open the CSV with a double click, so import it and set that column to text.",
    },
    {
      question: "What does the protection against formulas do?",
      answer:
        "A text that starts with =, +, - or @ can run as a formula when someone opens the CSV, and formulas can send data to a website. The protection puts a ' in front of such texts. It is off at first, because other programs then see the ' too.",
    },
    {
      question: "Can it open old .xls files or files with a password?",
      answer:
        "No. Open the file in Excel or LibreOffice, remove the password if there is one, and save it as .xlsx. Then you can convert it here.",
    },
    {
      question: "Is my workbook uploaded?",
      answer:
        "No. It is unpacked, read and converted in your browser. The workbook and its contents are not sent anywhere and are gone when you close the tab.",
    },
  ],
  nextStep: { slug: "csv-to-markdown", text: "Need the table in a document or a prompt? Turn the CSV into a Markdown table." },
  related: ["csv-viewer", "compare-csv", "json-csv-converter", "csv-delimiter-converter", "pdf-to-excel", "csv-to-markdown"],
});
