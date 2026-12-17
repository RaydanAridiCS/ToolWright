import { TextSearch } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "ai-writing-signs",
  name: "AI Writing Signs",
  tagline: "Mark chat leftovers, hidden characters and stock phrases in a draft, without a score.",
  description:
    "Paste an English text and see the signs that are often linked to AI writing: citation codes and placeholders left over from a chat, hidden characters, stock phrases and repeated patterns. Each one has a reason and a suggestion. There is no score and no verdict, because these signs prove nothing.",
  primaryKeyword: "signs of ai writing",
  seoTitle: "Signs of AI Writing in a Text, Without a Score",
  seoDescription:
    "Find chat leftovers, hidden characters, stock phrases and repeated patterns in your English draft, each with a reason and a tip. No score, no upload.",
  answer:
    "These signs are not proof: people write this way too, and nobody should be accused because of them. AI Writing Signs marks the signs of AI writing that are really in an English text, gives a reason for each one, and shows no score. Use it to edit your own draft.",
  category: "text",
  keywords: [
    "signs of ai writing",
    "ai phrases to avoid",
    "chatgpt words",
    "remove ai phrases from text",
    "contentreference oaicite",
    "turn0search0 meaning",
    "ai text checker",
    "make text less ai",
  ],
  icon: TextSearch,
  howTo: [
    "Paste your English text, or open a text file.",
    "Use Previous and Next to step through the marks. Each one says what it is and why it is marked.",
    "Change what you want in the box. The marks follow while you write.",
  ],
  goodToKnow: [
    { label: "Leftovers", text: "Citation codes, link tags from chat tools, sentences such as “As an AI language model”, placeholders such as [Your Name], and Markdown marks. These usually do not belong in a finished text, whoever wrote it." },
    { label: "Style", text: "Stock phrases, three sentences in a row with the same start, six sentences of nearly the same length, and many long dashes or lists of three. These are weak signs, and good writers use all of them." },
    { label: "Language", text: "English only. In another language the codes and hidden characters are still found, but the phrases and patterns say little." },
    { label: "What it cannot do", text: "It cannot tell who or what wrote a text. A text without any mark can come from AI, and a text full of marks can come from a person." },
  ],
  uses: [
    "Clean up a draft that you wrote with the help of an assistant.",
    "Find the phrases you use too often before you send a text.",
    "Check that no placeholder or citation code is left in a letter.",
    "Learn which patterns make a text sound like a formula.",
  ],
  faq: [
    {
      question: "Is this an AI detector?",
      answer:
        "No. A detector gives a percentage or a verdict, and no method is reliable enough for that. This page shows what is really in the text and leaves the judgement to you. Please do not use it to accuse a student, an author or a colleague.",
    },
    {
      question: "What does contentReference[oaicite:0] or turn0search0 mean?",
      answer:
        "It is a code that a chat tool uses for its own source list. In the chat it becomes a link, but copied as text it stays a code that nobody can follow. Replace it with the real source or delete it.",
    },
    {
      question: "Are long dashes a sign of AI?",
      answer:
        "Only a weak one. Many writers have always liked them. This page marks them when a text has at least three and more than one per 100 words, and then only as something to look at.",
    },
    {
      question: "Why was a phrase marked that I wrote myself?",
      answer:
        "Because assistants learned these phrases from people. The mark means that the phrase is worn out, not that it is not yours. Keep it if you like it.",
    },
    {
      question: "Is my text uploaded or saved?",
      answer: "No. The text is checked in this page, is not added to the page address and is not stored. It is gone when you close or reload the tab.",
    },
  ],
  nextStep: { slug: "ai-text-to-word", text: "Is the text full of asterisks and codes? Copy it with real formatting and without them." },
  related: ["hidden-character-finder", "ai-text-to-word", "readability-score", "clean-text-for-ai"],
});
