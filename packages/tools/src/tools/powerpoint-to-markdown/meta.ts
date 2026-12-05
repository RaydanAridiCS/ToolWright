import { Presentation } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "powerpoint-to-markdown",
  name: "PowerPoint to Markdown",
  tagline: "Turn a .pptx deck into Markdown: one heading per slide, with its lists, tables and speaker notes.",
  description:
    "Drop a PowerPoint (.pptx) file and get Markdown back: each slide becomes a heading with its title, bullets keep their levels, numbered points stay numbered, tables become Markdown tables, and speaker notes follow as quotes. The file is read in your browser and never uploaded.",
  primaryKeyword: "powerpoint to markdown",
  seoTitle: "PowerPoint to Markdown: PPTX to MD Free",
  seoDescription:
    "Convert a PowerPoint deck to Markdown with slide titles, nested bullets, tables and speaker notes. Runs in your browser, so the .pptx file is never uploaded.",
  answer:
    "PowerPoint to Markdown reads a .pptx file in your browser and writes one Markdown heading per slide, with its bullets at their levels, numbered lists, tables and, if you want them, speaker notes and picture descriptions. Nothing is uploaded.",
  category: "markdown",
  keywords: ["powerpoint to markdown", "pptx to markdown", "pptx to md", "slides to markdown", "presentation to markdown", "ppt to markdown"],
  icon: Presentation,
  howTo: [
    "Drop a .pptx file saved by PowerPoint, Google Slides, Keynote or LibreOffice.",
    "Choose whether to include slide numbers, speaker notes, picture descriptions and hidden slides.",
    "Copy the Markdown or download it as a .md file.",
  ],
  faq: [
    {
      question: "Why turn slides into Markdown for an AI chat?",
      answer: "A chat that is given the Markdown sees each slide's title, its bullet levels and its tables as text it can quote, and the page shows how many tokens that costs. Uploading the deck itself depends on how each assistant reads slides.",
    },
    {
      question: "What is left out?",
      answer: "Pictures, charts, SmartArt, animations and the slide design. Pictures with alt text can be kept as a description line, and the page says how many charts or diagrams it skipped so you can describe them yourself.",
    },
    {
      question: "Can it read old .ppt files or Google Slides?",
      answer: "It reads .pptx. Save an old .ppt as .pptx in PowerPoint or LibreOffice first. In Google Slides, choose File, Download, Microsoft PowerPoint (.pptx).",
    },
    {
      question: "Is my presentation uploaded?",
      answer: "No. The file is unpacked and read by your browser on your device. Only the text parts are opened; pictures and media inside the file are not even decompressed.",
    },
  ],
  nextStep: { slug: "ai-token-counter", text: "Adding more to the prompt? Count the tokens of the whole thing." },
  related: ["word-to-markdown", "pdf-to-markdown", "image-to-markdown", "ai-token-counter", "markdown-preview"],
});
