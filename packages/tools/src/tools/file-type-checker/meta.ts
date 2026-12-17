import { FileQuestion } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "file-type-checker",
  name: "File Type Checker",
  tagline: "See what a file really is, whatever its name says, and spot names that hide a program.",
  description:
    "Drop one file or many. The page reads the first bytes and names the real type of more than 80 formats, compares it with the ending, and marks tricks such as two endings, a reversed name, spaces before the real ending, scripts and macros. It shows size, SHA-256 and the first bytes. Nothing is uploaded or run.",
  primaryKeyword: "file type checker",
  seoTitle: "File Type Checker: What Is This File Really?",
  seoDescription:
    "Find out what a file without an ending is, or whether a name hides a program. Reads the first bytes in your browser. No upload, any size, many files.",
  answer:
    "File Type Checker reads the first bytes of a file and tells you its real type, whatever the name says. It compares the type with the ending and marks names that hide a program. It is not a virus scan, and a file of the right type can still do harm.",
  category: "security",
  keywords: [
    "file type checker",
    "what type of file is this",
    "identify file type",
    "file without extension",
    "file signature checker",
    "magic bytes checker",
    "check file extension",
    "unknown file type",
  ],
  icon: FileQuestion,
  howTo: [
    "Drop one or more files. They are not opened, run or uploaded.",
    "Read what the content is and whether the ending fits.",
    "Look at the marked tricks, if there are any.",
    "Save a copy with the right ending, or open the tool that fits.",
  ],
  goodToKnow: [
    { label: "How it works", text: "Most formats start with fixed bytes. For Office files, apps and books, which are ZIP archives inside, the page also reads the list of contents at the end." },
    { label: "Not a virus scan", text: "The type says nothing about what a file does. A genuine PDF, picture or Office file can still be made to do harm." },
    { label: "Unknown files", text: "If the bytes fit no type on the list, the answer is Unknown, and you see the first bytes. The page does not guess." },
    { label: "Large files", text: "Only a few small parts are read, so the size does not matter. SHA-256 needs the whole file. Above 100 MB it is calculated only when you ask." },
    { label: "Text and macros", text: "Text formats such as CSV, JSON or code are named plain text, because their bytes are the same. Macros in old PowerPoint files are not noticed." },
  ],
  uses: [
    "Find out which program opens a file that has no ending.",
    "Check an email attachment before you open it.",
    "See whether a download is the type it claims to be.",
    "Compare the SHA-256 of a download with the one on the maker's site.",
  ],
  faq: [
    {
      question: "How can a name hide what a file is?",
      answer:
        "Windows often leaves out the last ending, so invoice.pdf.exe shows as invoice.pdf. A hidden direction mark can turn the end of a name round, and many spaces can push the real ending out of the window. The page marks all three.",
    },
    {
      question: "Is a file harmless if the type is right?",
      answer:
        "No. The page tells you what a file is, not what it does. If you did not expect a file, ask the sender another way and let an antivirus program check it.",
    },
    {
      question: "Can I simply rename a file to change its type?",
      answer:
        "No. A new ending changes which program opens the file, not what is in it. If the page says that the ending is wrong, give the file the right one. To turn one type into another you need a converter.",
    },
    {
      question: "Are my files uploaded?",
      answer:
        "No. The page reads parts of them in your browser. The files, their names and their checksums are not sent anywhere and are gone when you close the tab.",
    },
    {
      question: "What is the SHA-256 for?",
      answer:
        "It is a fingerprint of the whole file. If a maker publishes it next to a download and yours is the same, your copy is identical to theirs. One changed byte gives a completely different value.",
    },
  ],
  nextStep: { slug: "unzip-files", text: "Is it a ZIP archive? Look inside and take out only what you need." },
  related: ["hash-generator", "unzip-files", "mime-types", "suspicious-link-checker"],
});
