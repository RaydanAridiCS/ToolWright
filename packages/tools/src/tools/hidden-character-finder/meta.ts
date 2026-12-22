import { ScanSearch } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "hidden-character-finder",
  name: "Hidden Character Finder",
  tagline: "Show and remove invisible characters, odd spaces and look-alike letters.",
  description:
    "Paste a text and see every character that is hidden in it: zero-width characters, unusual spaces, direction controls, look-alike letters and whole messages written in invisible tag characters. Choose what to clean and copy the result. The text stays in your browser.",
  primaryKeyword: "invisible character detector",
  seoTitle: "Invisible Character Detector & Remover",
  seoDescription:
    "Find zero-width spaces, odd spaces, look-alike letters and hidden messages in a text, see where they are and clean them. Nothing is uploaded.",
  answer:
    "Hidden Character Finder is an invisible character detector: it marks zero-width characters, unusual spaces, direction controls and look-alike letters in a text, decodes hidden messages, and cleans what you choose. It runs in your browser. It cannot tell whether AI wrote the text.",
  category: "security",
  keywords: [
    "invisible character detector",
    "hidden characters in text",
    "zero width space remover",
    "invisible character remover",
    "non-breaking space finder",
    "chatgpt watermark",
    "homoglyph detector",
    "ascii smuggling",
    "unicode tag characters",
  ],
  icon: ScanSearch,
  howTo: [
    "Paste your text, or open a text file.",
    "Use Previous and Next to step through what was found. Each one is marked in the text with a short name and an explanation.",
    "Switch off the groups you want to keep, then copy or download the cleaned text.",
  ],
  goodToKnow: [
    { label: "What it finds", text: "Zero-width characters, 17 kinds of unusual spaces, direction controls, tag characters, loose variation selectors, control and private-use characters, and Cyrillic, Greek or Armenian look-alikes inside a Latin word, or the other way round." },
    { label: "What it leaves", text: "Joiners inside emoji, flag emoji, joiners in Arabic, Persian and Indic words, direction marks in right-to-left lines, French spacing around punctuation, and the wide space in Chinese and Japanese. They are listed with the reason." },
    { label: "Cleaning", text: "An unusual space becomes a normal space and is never deleted, because that would join two words. A look-alike letter becomes the letter it looks like." },
    { label: "Limits", text: "Opens text files up to 20 MB. A look-alike is found only in a word that mixes alphabets, so a word written completely in another alphabet is not marked." },
  ],
  uses: [
    "Find out why a search, a form or a script does not accept a text that looks right.",
    "Check a text for a hidden message before you give it to an AI tool.",
    "Clean odd spaces out of an answer copied from a chat or a web page.",
    "See whether a name or a link uses letters from another alphabet.",
  ],
  faq: [
    {
      question: "Is this a ChatGPT watermark remover?",
      answer:
        "No. Text copied from a chat can hold unusual spaces and other hidden characters, and this page shows and cleans those. They are not proof of AI, and cleaning them does not change whether an AI detector or the maker of a watermark recognises the text. A text watermark is in the choice of words, which this page cannot see.",
    },
    {
      question: "How can a message be hidden in a text?",
      answer:
        "Unicode has an invisible copy of the keyboard characters, called tag characters. A sentence written with them takes up no room on the screen, but a program or an AI tool that reads the text receives it. This page decodes such a run and shows it as plain text.",
    },
    {
      question: "Why are some hidden characters not removed?",
      answer:
        "Because they do a job. A zero-width joiner holds a family emoji together, and a zero-width non-joiner is part of correct spelling in Persian. Those are listed under Left alone with the reason, and a switch changes them too if you want that.",
    },
    {
      question: "Is my text uploaded or saved?",
      answer: "No. The text is checked in this page, is not added to the page address and is not stored. It is gone when you close or reload the tab.",
    },
    {
      question: "What is a look-alike letter?",
      answer:
        "A letter from another alphabet that looks the same as a Latin one, such as the Cyrillic letter that looks like a. It is used to disguise a name or an address as a known one. Ordinary Cyrillic or Greek text is not marked, only a word that mixes alphabets.",
    },
  ],
  nextStep: { slug: "clean-text-for-ai", text: "Broken lines and page numbers in the text too? Clean it up for AI." },
  related: ["clean-text-for-ai", "whitespace-cleaner", "unicode-escape", "word-counter"],
});
