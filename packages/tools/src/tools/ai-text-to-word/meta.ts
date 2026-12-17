import { ClipboardType } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "ai-text-to-word",
  name: "AI Text to Word and Email",
  tagline: "Copy an AI answer with its formatting, or as plain text without the marks.",
  description:
    "Paste an answer from an AI chat and copy it as formatted text for Word, Google Docs or an email, with real headings, lists, links and tables. Or copy it as plain text without asterisks and hash signs. Citation marks, emoji and tracking tags can be taken out. The text stays in your browser.",
  primaryKeyword: "markdown to rich text",
  seoTitle: "Markdown to Rich Text for Word and Email",
  seoDescription:
    "Turn an AI answer full of asterisks into formatted text for Word or an email, or into clean plain text. Free, and the text stays in your browser.",
  answer:
    "AI Text to Word and Email turns Markdown to rich text: paste an AI answer and copy it with headings, bold, lists, links and tables for a document or an email, or as plain text without any marks. It runs in your browser, so the text is not uploaded.",
  category: "text",
  keywords: [
    "markdown to rich text",
    "copy chatgpt to word",
    "remove asterisks from chatgpt",
    "chatgpt to email",
    "remove markdown formatting",
    "markdown to plain text",
    "paste ai text into outlook",
    "remove citations from chatgpt",
  ],
  icon: ClipboardType,
  howTo: [
    "Paste the answer. Markdown and text copied with its formatting both work.",
    "Choose what to take out, such as citation marks or emoji, and check the result.",
    "Use Copy formatted for Word or an email, or Copy plain for a place that takes only text, and paste it there.",
  ],
  goodToKnow: [
    { label: "Formatted", text: "Headings, bold, italic, links, nested lists, quotes, code and tables with lines. The fonts and colours come from the program you paste into." },
    { label: "Plain", text: "Lists keep a dash or a number. Table columns are lined up with spaces, which needs a fixed-width font to look straight, or separated by tabs." },
    { label: "Code", text: "The text inside code is never changed: no quote, space or citation mark in it is touched." },
    { label: "Limits", text: "Up to 400,000 characters. Pictures become their description, and formulas stay as they were written." },
  ],
  uses: [
    "Put an AI answer into a Word report without cleaning up asterisks by hand.",
    "Send a table or a list from a chat in an email.",
    "Paste an answer into a form or a chat that only takes plain text.",
    "Take citation marks and tracking tags out of a text before you share it.",
  ],
  faq: [
    {
      question: "Why does a ChatGPT answer have asterisks and hash signs in it?",
      answer:
        "Because it is written in Markdown, where **two asterisks** mean bold and a hash sign means a heading. The chat shows it formatted, but the copied text can hold the marks themselves. This page reads the marks and gives you the formatting or the plain words.",
    },
    {
      question: "What is the difference between this and Markdown to Word?",
      answer:
        "Markdown to Word makes a .docx file you download. This page puts the formatted text on your clipboard, so you can paste it into a document you already have open, or into an email.",
    },
    {
      question: "Which citation marks does it remove?",
      answer:
        "Marks in heavy brackets such as 【4†source】, numbers such as [1] or [2, 3], links whose whole text is a number, and a few internal codes that chats leave in copied text. Links with words stay. The numbers at the start of a list of sources stay too.",
    },
    {
      question: "The formatting is missing after I paste. What can I do?",
      answer:
        "Use the normal paste command, not the one for text only. Some programs and web forms take only plain text, and for those Copy plain is the right button. If your browser refuses formatted text, the page says so.",
    },
    {
      question: "Is my text uploaded or saved?",
      answer: "No. The text is read and cleaned in this page, is not added to the page address and is not stored. It is gone when you close or reload the tab.",
    },
  ],
  nextStep: { slug: "markdown-to-word", text: "Need a file instead of something to paste? Make a Word document." },
  related: ["markdown-to-word", "hidden-character-finder", "clean-text-for-ai", "markdown-preview", "url-cleaner"],
});
