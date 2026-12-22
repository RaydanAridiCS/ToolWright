import { FileJson } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "json-to-typescript",
  name: "JSON to TypeScript",
  tagline: "Generate TypeScript interfaces from a JSON sample.",
  description:
    "Paste JSON and get ready-to-use TypeScript interfaces or type aliases. Nested objects become named interfaces, arrays are merged, and keys missing from some items become optional. Runs entirely in your browser.",
  primaryKeyword: "json to typescript",
  seoTitle: "JSON to TypeScript Interface Generator",
  seoDescription:
    "Paste JSON and get TypeScript interfaces or type aliases. Nested objects become named types. Free, and runs in your browser.",
  answer:
    "JSON to TypeScript turns a JSON sample into ready-to-use TypeScript interfaces or type aliases. Nested objects become named interfaces, arrays are merged and keys missing from some items become optional. It runs in your browser.",
  category: "developer",
  keywords: ["json to typescript", "json to interface", "typescript types from json", "generate types", "quicktype alternative"],
  icon: FileJson,
  popular: true,
  goodToKnow: [
    { label: "Input", text: "Paste JSON or open a .json or .txt file of up to 50 MB." },
    { label: "Options", text: "Root type name (default Root), interface or type alias, export (on by default) and readonly (off by default)." },
    { label: "Arrays", text: "Array items merge into one shape. A key missing from some items becomes optional, conflicting types become a union, and an empty array becomes unknown[]." },
    { label: "Not inferred", text: "A null value stays null. Integers and decimals are not told apart, and dates and enums are not detected." },
    { label: "Names", text: "Keys that are not valid identifiers are quoted. Nested types get PascalCase names, singular for array items, with a number added when two names clash." },
  ],
  uses: [
    "Type an API response so your editor can check it.",
    "Get a first draft of types for a webhook payload.",
    "Model a JSON config file or test fixture.",
  ],
  howTo: ["Paste a sample of your JSON.", "Choose interfaces or type aliases and set the root name.", "Copy the TypeScript."],
  faq: [
    { question: "How do I generate TypeScript types from JSON?", answer: "Paste a sample of the JSON, choose interfaces or type aliases and copy the result." },
    { question: "How does it handle arrays of objects?", answer: "The items are merged into one type. Keys that are missing from some items become optional." },
    { question: "Is my JSON uploaded?", answer: "No. The types are generated in your browser." },
    { question: "Can it generate readonly properties or type aliases?", answer: "Yes. Switch Declaration style between interface and type alias, toggle export keywords on or off, and turn on Readonly properties if you want immutable types." },
  ],
  nextStep: { slug: "json-schema-generator", text: "Need a schema instead of types? Generate a JSON Schema." },
  related: ["json-formatter", "json-yaml-converter", "json-schema-generator", "json-schema-validator", "text-diff"],
});
