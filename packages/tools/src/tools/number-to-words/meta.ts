import { Type } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "number-to-words",
  name: "Number to Words",
  tagline: "Spell out numbers in English, up to the quintillions.",
  description: "Convert numbers such as 1,234,567 into words (one million two hundred thirty-four thousand five hundred sixty-seven). Useful for cheques, contracts and invoices. Local only.",
  primaryKeyword: "number to words",
  seoTitle: "Number to Words Converter (Cheque Amounts)",
  seoDescription:
    "Spell out any number in English words, up to the quintillions. Useful for cheques, contracts and invoices. Free, in your browser.",
  answer:
    "Number to Words spells out numbers in English, such as 1,234,567 as one million two hundred thirty-four thousand five hundred sixty-seven, up to the quintillions. It is useful for cheques, contracts and invoices, and runs in your browser.",
  category: "calculators",
  keywords: ["number to words", "spell number", "numbers in words", "cheque amount in words", "convert number to text"],
  icon: Type,
  goodToKnow: [
    { label: "1,250", text: "one thousand two hundred fifty. Commas and spaces in the number are ignored, so paste it as it is." },
    { label: "45,600", text: "forty-five thousand six hundred. A hyphen joins tens and units, as in forty-five." },
    { label: "730,000", text: "seven hundred thirty thousand. The words follow US style, without and: British English writes seven hundred and thirty thousand." },
    { label: "1,250.75 on a cheque", text: "One thousand two hundred fifty and 75/100. Type 1250 here, then write the cents yourself as a fraction of 100." },
    { label: "Limits", text: "Whole numbers only, one per line, negative numbers included. A decimal point is refused with a message." },
  ],
  howTo: ["Type a whole number, or several with one on each line.", "Read each number written in words.", "Copy the words."],
  faq: [
    { question: "How do I write a number in words for a cheque?", answer: "Type the whole part of the amount and copy the words, then add the cents as a fraction: 1,250.75 becomes one thousand two hundred fifty and 75/100. Check the words against the figures before you sign." },
    { question: "How large a number can it handle?", answer: "Up to the quintillions." },
    { question: "Does it write the words in English only?", answer: "Yes. The output is English." },
  ],
  nextStep: { slug: "roman-numerals", text: "Want the Roman numeral for a number? Convert it." },
  related: ["roman-numerals", "number-base-converter", "prime-factors"],
});
