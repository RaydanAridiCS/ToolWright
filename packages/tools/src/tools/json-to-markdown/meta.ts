import { Braces } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "json-to-markdown",
  name: "JSON to Markdown Table",
  tagline: "Turn a JSON array into a Markdown table and see the token count against the JSON.",
  description:
    "Paste a JSON array of objects, such as an API response or an export, and get a GitHub-flavored Markdown table for a README, a docs page or an AI chat. Nested objects can become their own columns. The page compares the tokens of the table with the minified JSON. It runs in your browser, so the data is never uploaded.",
  primaryKeyword: "json to markdown table",
  seoTitle: "JSON to Markdown Table Converter",
  seoDescription:
    "Convert a JSON array into a Markdown table, flatten nested fields and compare its tokens with the JSON. Free, and the data never leaves your device.",
  answer:
    "JSON to Markdown Table converts a JSON array of objects into a GitHub-flavored Markdown table in your browser, with one column per key, nested fields flattened and number columns right-aligned. It shows the token count of the table against the minified JSON.",
  category: "markdown",
  keywords: ["json to markdown table", "json to markdown", "json to md table", "json array to table", "api response to table", "json table for chatgpt"],
  icon: Braces,
  howTo: [
    "Paste a JSON array, open a .json file, or try the sample.",
    "Choose whether nested objects become columns and number columns are right-aligned.",
    "Copy the Markdown table or download it, and check the token count against the JSON.",
  ],
  faq: [
    {
      question: "Which JSON shapes work?",
      answer: "An array of objects (one row each), an array of arrays (the first row is the header), an array of plain values, or a single object, which becomes a Key and Value table. An object that wraps one list, such as {\"data\": [...]}, is unwrapped.",
    },
    {
      question: "Does a Markdown table use fewer tokens than JSON?",
      answer: "Often, because the keys are written once in the header instead of on every row. Not always: sparse data with many empty columns can come out longer. The page counts both on your data with the o200k tokenizer used by GPT-4o and newer OpenAI models, against the JSON with its spaces removed.",
    },
    {
      question: "What happens to nested objects and arrays?",
      answer: "With flattening on, {\"team\": {\"city\": \"London\"}} becomes a team.city column and list items become numbered columns. With it off, the nested value is written as compact JSON in one cell.",
    },
    {
      question: "Is my data uploaded?",
      answer: "No. The table is made in your browser and nothing is sent to a server.",
    },
  ],
  nextStep: { slug: "markdown-to-pdf", text: "Want the table in a document? Turn the Markdown into a PDF." },
  related: ["csv-to-markdown", "json-formatter", "json-csv-converter", "ai-token-counter", "markdown-preview"],
});
