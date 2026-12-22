import { FileKey } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "compare-env-files",
  name: "Compare .env Files",
  tagline: "See which names are missing or different, with the values hidden.",
  description:
    "It works on one computer and not on the other? Often a variable is missing. Compare two or more .env files by name, see what is missing, empty or different without showing a value, find lines that programs read differently, and save a .env.example. Nothing is uploaded or stored.",
  primaryKeyword: "compare env files",
  seoTitle: "Compare ENV Files Without Showing Values",
  seoDescription:
    "Compare .env files by name in your browser. See missing, empty and different variables with every value hidden, and make a .env.example. No upload.",
  answer:
    "This page compares two or more .env files and lists each name as missing, empty, different or the same, with the values hidden. It also points out repeated names, stray spaces and missing quotes, and makes a .env.example. The env files stay in your browser and are not stored.",
  category: "developer",
  keywords: ["compare env files", "env file diff", "dotenv compare", "env example generator", "env to json", "missing environment variables"],
  icon: FileKey,
  howTo: [
    "Drop two or more .env files, or paste them one after another. Pasted text goes into the list and not onto the screen.",
    "Read the table: Missing, Empty, and letters for values that differ. Show the values only if you need them.",
    "Look at the lines under Worth a look, such as a name that is there twice.",
    "Copy or download the file without values as your .env.example, or convert a file to JSON or Docker Compose.",
  ],
  faq: [
    {
      question: "Where do my secrets go?",
      answer:
        "Nowhere. The files are read in this page, and nothing of them is uploaded, stored, or put into the address or the title. The values are not in the page until you turn on Show the values or convert a file. What you copy lies on your clipboard, and a browser extension that may read pages can read what is shown.",
    },
    {
      question: "How can it say that two values differ without showing them?",
      answer: "It compares them in the memory of the page and shows only the result. In each row, files with the same letter have the same value, and files with another letter have a different one.",
    },
    {
      question: "Which rules does it read the files by?",
      answer:
        "The documented rules of the dotenv package for Node.js. A # starts a comment anywhere in a value without quotes, \\n is a line break only between double quotes, and the last of two equal names counts. Other programs differ: Docker Compose wants a space before the #. References such as ${HOST} stay as they are written.",
    },
    {
      question: "What does the .env.example contain?",
      answer:
        "The names, comments and empty lines of the file you choose, in their order, and on request the names that only the other files have. Lines that are switched off with a # lose their value too. A comment that repeats a value or looks like a password is left out. Read the rest before you share it.",
    },
    {
      question: "Why does it warn about spaces and quotes?",
      answer: "Because the same line can mean two things. dotenv reads NAME = two words without trouble, but a shell that loads the file does not. With quotes around the value and no spaces beside the equals sign, both read the same.",
    },
    {
      question: "How many files can I compare?",
      answer: "Up to six files of 1 MB with 5,000 names each. The table compares all of them at once.",
    },
  ],
  nextStep: { slug: "json-diff", text: "Settings in JSON instead? Compare two JSON files." },
  related: ["json-diff", "text-diff", "hide-private-data", "yaml-validator", "password-generator"],
});
