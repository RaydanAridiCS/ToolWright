import { FileImage } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "image-to-markdown",
  name: "Image to Markdown",
  tagline: "Turn a screenshot or photo of a document into Markdown with headings, lists and tables.",
  description:
    "Drop or paste a screenshot, a slide or a photo of a printed page and get Markdown back: big text becomes a heading, bullets and numbers become lists, and aligned columns become a table. Reads English and Arabic. Text recognition runs in your browser with files served by this site, so the image is never uploaded.",
  primaryKeyword: "image to markdown",
  seoTitle: "Image to Markdown: Screenshot to MD (OCR)",
  seoDescription:
    "Turn a screenshot or photo of a document into Markdown with headings, lists and tables. English and Arabic OCR in your browser, and the image is never uploaded.",
  answer:
    "Image to Markdown reads a screenshot or photo of printed text with OCR in your browser and writes Markdown: larger text becomes headings, bullets and numbers become lists, and aligned columns become tables. It reads English and Arabic, and the image is never uploaded.",
  category: "markdown",
  keywords: ["image to markdown", "screenshot to markdown", "png to markdown", "picture to markdown", "image to md", "ocr to markdown"],
  icon: FileImage,
  howTo: [
    "Drop a PNG, JPG or WebP, or copy a screenshot and press Ctrl+V on the page.",
    "Choose the language of the text and press Convert to Markdown. The first run loads the recognition engine.",
    "Check and correct the Markdown, then copy it or download the .md file.",
  ],
  faq: [
    {
      question: "How is this different from Image to Text?",
      answer: "Image to Text gives you the words as plain lines. Image to Markdown also uses where each line sits and how big it is, so headings, lists and tables come out as Markdown structure that an AI chat or a docs page can follow.",
    },
    {
      question: "What kind of images work best?",
      answer: "Sharp, upright printed text: screenshots, slides and scans or photos of documents taken straight on. Handwriting, text over pictures and very small text read poorly, so check the result before you use it.",
    },
    {
      question: "Why not paste the image into the AI chat directly?",
      answer: "You can, but text you can read, correct and quote is easier to check than a picture, and the chat's own reading of an image cannot be edited before it answers. The page shows the token count of the Markdown.",
    },
    {
      question: "Is my image uploaded?",
      answer: "No. The recognition engine and language data are downloaded from this site the first time, and the image is read in your browser. Nothing is sent to a server.",
    },
  ],
  nextStep: { slug: "clean-text-for-ai", text: "Need to tidy the text further? Clean it for an AI chat." },
  related: ["image-to-text", "pdf-to-markdown", "ai-token-counter", "markdown-preview", "clean-text-for-ai"],
});
