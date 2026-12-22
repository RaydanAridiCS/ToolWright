import { FileSpreadsheet } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "json-csv-converter",
  name: "JSON to CSV Converter",
  tagline: "Turn JSON arrays into CSV and CSV into JSON.",
  description:
    "Convert an array of JSON objects to CSV (nested objects are flattened to dotted columns) or parse CSV and TSV into typed JSON. Choose delimiters and headers. Large files are handled locally in your browser.",
  primaryKeyword: "json to csv",
  seoTitle: "JSON to CSV Converter, and CSV to JSON",
  seoDescription:
    "Convert a JSON array to CSV, or CSV and TSV to JSON. Nested objects become dotted columns. Free, and large files stay in your browser.",
  answer:
    "JSON to CSV Converter turns an array of JSON objects into CSV, flattening nested objects into dotted columns, or parses CSV and TSV into typed JSON. Choose delimiters and headers. It runs in your browser.",
  category: "data",
  keywords: ["json to csv", "csv to json", "convert csv", "json to excel", "tsv to json", "flatten json"],
  icon: FileSpreadsheet,
  popular: true,
  goodToKnow: [
    { label: "Files", text: "Opens .json, .csv, .tsv and .txt files up to 50 MB, or take pasted text. Output can use a comma, tab, semicolon or pipe." },
    { label: "JSON to CSV", text: "Columns are the union of all keys, in the order first seen. A single object becomes one row, and values that are not objects go into a column called value." },
    { label: "Nesting", text: "Flatten is on by default: nested keys become dotted names such as a.b, and array items use numbers, as in a.0. With flatten off, nested values are written as JSON text." },
    { label: "CSV to JSON", text: "The delimiter is detected automatically. Convert numbers and booleans is on by default, and Rebuild nested objects from a.b headers is off." },
    { label: "Formulas", text: "Cells that start with = are written as they are, so a spreadsheet may read them as formulas." },
  ],
  uses: [
    "Turn an API response into a spreadsheet.",
    "Convert a CSV export into JSON for code or tests.",
    "Flatten nested JSON into columns.",
    "Switch a file between comma, tab, semicolon and pipe separated.",
  ],
  howTo: ["Paste your JSON array or your CSV.", "Choose the direction, delimiter and header options.", "Copy or download the result."],
  faq: [
    { question: "How do I convert JSON to CSV?", answer: "Paste a JSON array of objects, choose the delimiter and copy or download the CSV." },
    { question: "What happens to nested objects?", answer: "They are flattened into columns with dotted names, such as address.city." },
    { question: "Can it convert CSV to JSON?", answer: "Yes. Switch direction and paste CSV or TSV to get a JSON array." },
    { question: "Which delimiters are supported?", answer: "Comma, tab, semicolon and pipe for JSON to CSV, and automatic delimiter detection when converting CSV or TSV back to JSON." },
  ],
  nextStep: { slug: "json-formatter", text: "Want to check the JSON first? Validate and format it." },
  related: ["csv-viewer", "json-yaml-converter", "csv-to-markdown", "csv-delimiter-converter", "excel-to-csv", "json-merge"],
});
