import { FileText } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "toml-validator",
  name: "TOML Validator",
  tagline: "Check TOML syntax and convert between TOML and JSON in your browser.",
  description:
    "Validate a TOML 1.0 document and convert it to JSON, or convert JSON objects back to TOML with tables, arrays of tables and multi-line strings. Everything runs in your browser and nothing is uploaded.",
  category: "developer",
  keywords: [
    "toml validator",
    "validate toml",
    "toml to json",
    "json to toml",
    "toml checker",
    "toml linter",
    "toml parser",
    "toml syntax checker",
    "convert toml to json",
    "convert json to toml",
  ],
  icon: FileText,
  goodToKnow: [
    { label: "Dates", text: "JSON has no date type, so TOML dates and times become text, such as \"2026-12-19\"." },
    { label: "Large numbers", text: "A whole number too large for JavaScript to hold exactly is written as text in the JSON, so no digit is lost." },
    { label: "Comments", text: "JSON has no comments, so they are dropped. Keep the TOML file if they matter." },
    { label: "Errors", text: "The check stops at the first mistake and gives its line and column. Defining the same key twice is an error in TOML." },
  ],
  howTo: [
    "Choose TOML → JSON or JSON → TOML.",
    "Paste your document into the left editor and check any validation or conversion errors.",
    "Copy the converted output from the right editor.",
  ],
  faq: [
    {
      question: "Is my TOML uploaded?",
      answer:
        "No. The document is parsed and serialized entirely in your browser. Nothing is sent to a server.",
    },
    {
      question: "Which TOML version is supported?",
      answer: "TOML 1.0. The parser and JSON-to-TOML serializer follow the TOML 1.0 specification.",
    },
    {
      question: "Can it convert JSON back to TOML?",
      answer:
        "Yes. Switch Direction to JSON → TOML to turn JSON objects into TOML tables, arrays of tables and multi-line strings. Because TOML has no null type, null values are reported with their key path.",
    },
  ],
  primaryKeyword: "toml validator",
  seoTitle: "TOML Validator: Check, TOML to JSON & Back",
  seoDescription:
    "Validate TOML 1.0 syntax and convert TOML to JSON or JSON to TOML in your browser. Errors show line and column. Free, no upload, no sign-up.",
  answer:
    "TOML Validator checks your TOML document against the TOML 1.0 specification and converts between TOML and JSON in both directions. Paste TOML to see syntax errors with line and column numbers, or switch to JSON → TOML to serialize objects, tables and arrays of tables locally.",
  nextStep: { slug: "json-formatter", text: "Format or minify the JSON output next." },
  related: ["json-formatter", "yaml-validator", "json-yaml-converter"],
});
