import { IdCard } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "cv-maker",
  name: "CV Maker",
  tagline: "Write a CV in a form, see the pages, and download the PDF.",
  description:
    "Fill in a form and watch the pages of your CV as they will be printed. Move, rename or leave out sections, choose A4 or Letter and one of two plain layouts, and download a PDF with real text in reading order. English, Arabic, Hebrew and more. No account, and nothing is uploaded.",
  primaryKeyword: "cv maker",
  seoTitle: "CV Maker: Free PDF Resume, No Account",
  seoDescription:
    "Write your CV in a form, see each page while you type, and download a PDF with real text. A4 or Letter, English or Arabic. No account, no upload.",
  answer:
    "CV Maker turns a form into a CV as a PDF, in A4 or Letter and in one of two plain layouts with one column. You see the pages while you write. It needs no account, uploads nothing, and keeps nothing unless you save a file or turn on the draft.",
  category: "pdf",
  keywords: ["cv maker", "resume builder", "cv maker pdf", "free resume maker", "cv without sign up", "arabic cv maker"],
  icon: IdCard,
  howTo: [
    "Fill in your name and the sections. Each point about a job goes on a line of its own.",
    "Move sections up or down, write your own headings, and turn off Print for what you leave out.",
    "Choose A4 or Letter and a layout, and check the pages beside the form.",
    "Download the PDF, and press Save to go on later to keep a file that you can open here again.",
  ],
  faq: [
    {
      question: "Where is my CV kept?",
      answer: "Nowhere, to begin with. The page works in your browser, uploads nothing, and forgets the CV when you close or reload it. Press Save to go on later for a file that this page can open again. You can also turn on a draft in this browser and delete it at any time.",
    },
    {
      question: "Can programs read the PDF, for example when I apply online?",
      answer:
        "The PDF holds real text in one column and in reading order, without tables, pictures or text boxes. What a program makes of it depends on that program, so this page promises nothing about it. To see what such a program gets, copy all text out of the PDF and paste it into an empty document.",
    },
    {
      question: "Can I write my CV in Arabic or Hebrew?",
      answer:
        "Yes. The page then runs from right to left, and you can choose the direction yourself. Latin, Cyrillic and Greek letters work too. Chinese, Japanese, Korean, Thai and Indic letters are refused with a message. Some programs that take text out of a PDF swap the letters of joined Arabic pairs such as لا.",
    },
    {
      question: "What is the difference between Modern and Classic?",
      answer: "Modern uses Helvetica and starts at the side. Classic uses Times and puts your name and contact details in the middle. With letters that these two fonts do not have, such as Polish or Arabic, both use the same fonts from this site.",
    },
    {
      question: "How does it choose where a page ends?",
      answer: "A heading stays with the text below it, a job stays with its first point, and a paragraph never leaves a single line behind. If the last page holds only a few lines, shorten a point or leave out a section.",
    },
    {
      question: "Can I add a photo or colours?",
      answer: "No. There is no field for a photo, and the pages are black and grey. For a picture or a signature, open the finished PDF in Edit PDF or Sign PDF.",
    },
  ],
  nextStep: { slug: "merge-pdf", text: "Sending a letter and certificates too? Merge them into one PDF." },
  related: ["merge-pdf", "word-to-pdf", "markdown-to-pdf", "compress-pdf", "invoice-generator"],
});
