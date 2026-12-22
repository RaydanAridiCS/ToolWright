import { EyeOff } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "hide-private-data",
  name: "Hide Private Data Before AI",
  tagline: "Swap emails, numbers, keys and names for placeholders, then put them back.",
  description:
    "Replace email addresses, phone and card numbers, IBANs, IP addresses, keys and the names you type with placeholders such as [EMAIL_1] before you paste a text into an AI chat. Then paste the answer and the real values go back in. Everything happens in your browser.",
  primaryKeyword: "redact text online",
  seoTitle: "Redact Text Online Before You Use AI",
  seoDescription:
    "Swap emails, phone numbers, IBANs, keys and names for placeholders before you paste a text into an AI chat, then put them back. Nothing is uploaded.",
  answer:
    "Hide Private Data Before AI lets you redact text online without uploading it: emails, phone and card numbers, IBANs, IP addresses, keys and the names you add become numbered placeholders, and the real values go back into the AI's answer. It finds patterns, not everything.",
  category: "security",
  keywords: [
    "redact text online",
    "anonymize text for chatgpt",
    "remove personal information from text",
    "hide private data from ai",
    "pii redaction tool",
    "mask sensitive data in text",
    "replace names in text",
    "redact before chatgpt",
  ],
  icon: EyeOff,
  howTo: [
    "Paste the text, or open a text file.",
    "Add the names, companies and other words to hide. Switch off anything that should stay.",
    "Read the result, copy it and paste it into the AI chat.",
    "Paste the answer at the bottom of this page. The real values go back in place of the placeholders.",
  ],
  goodToKnow: [
    { label: "What it finds", text: "Email addresses, phone numbers, card numbers and IBANs with the right check digits, IP addresses, links that hold a token or a password, private key blocks, JWTs, the key formats of several providers, and a password behind its label." },
    { label: "What it misses", text: "Names you did not add, postal addresses, birth dates, ID and customer numbers, and facts that point to a person. Read the text before you send it." },
    { label: "Placeholders", text: "The same value gets the same placeholder each time, so the AI can still tell who is who. The numbers stay the same for texts you copied earlier." },
    { label: "The list", text: "Which placeholder stands for what is kept only in the memory of this page. Reload or close the tab and it is gone, and an answer can no longer be restored." },
  ],
  uses: [
    "Ask an AI to rewrite an email without giving it the names and numbers in it.",
    "Get help with a log file after taking out IP addresses, tokens and passwords.",
    "Have a contract summarised with the parties shown as [COMPANY_1] and [COMPANY_2].",
    "Share an example in a support forum without your own data.",
  ],
  faq: [
    {
      question: "Is my text anonymous after this?",
      answer:
        "Do not count on it. This page finds patterns and the words you add. A sentence can still say who somebody is through a job, a place or an event. Read the text before you send it, and take out what gives a person away.",
    },
    {
      question: "Does the page find names?",
      answer:
        "Not by itself. A name looks like any other word, and finding names reliably needs a language model. Type each name once and it is hidden everywhere in the text, in capitals or small letters.",
    },
    {
      question: "What happens if the AI changes a placeholder?",
      answer:
        "Small changes are understood: other brackets, small letters, a space or a hyphen instead of the underscore. A placeholder that is not in your list, for example because the AI made up a new number, is left in the answer and listed for you.",
    },
    {
      question: "Where is the list of real values kept?",
      answer:
        "Only in the memory of this page while it is open. It is not uploaded, not saved in the browser and not part of the page address. Forget everything clears it at once, and so does reloading.",
    },
    {
      question: "Why was something hidden that is not private?",
      answer:
        "A pattern can match by chance, for example an order number that looks like a phone number. Switch it off in the list and it goes back into the text.",
    },
  ],
  nextStep: { slug: "hidden-character-finder", text: "Check the text for hidden characters and hidden messages too." },
  related: ["hidden-character-finder", "redact-pdf", "encrypt-file", "clean-text-for-ai", "sanitize-pdf", "find-and-replace", "har-viewer", "compare-env-files"],
});
