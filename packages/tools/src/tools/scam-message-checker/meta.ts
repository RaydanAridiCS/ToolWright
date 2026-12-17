import { MessageSquareWarning } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "scam-message-checker",
  name: "Scam Message Checker",
  tagline: "Paste a text message or email and see the signs of a scam, each explained in one sentence.",
  description:
    "Paste an English text message, chat message or email. The page marks time pressure, threats, requests for a code or a card number, gift cards, parcel fees, new-number stories and tricks in the writing, checks every link without opening it, and tells you what to do next. Nothing is uploaded, and there is no score.",
  primaryKeyword: "scam message checker",
  seoTitle: "Scam Message Checker: See the Signs in a Text",
  seoDescription:
    "Got an odd text or email? Paste it and see the signs of a scam, each explained in one sentence, and what to do now. Your message is not uploaded.",
  answer:
    "Scam Message Checker marks the signs of a scam in an English text message or email, such as time pressure, a request for a code or a parcel fee, and explains each one in a sentence. It cannot tell you that a message is honest, so check with the sender another way.",
  category: "security",
  keywords: [
    "scam message checker",
    "is this text a scam",
    "scam text checker",
    "phishing email checker",
    "fake parcel text",
    "hi mum scam",
    "smishing checker",
    "check suspicious message",
  ],
  icon: MessageSquareWarning,
  howTo: [
    "Copy the message without tapping a link in it, and paste it here.",
    "Read the signs. Use Previous and Next to see where each one is in the message.",
    "Look at the domain of each link at the bottom of the page.",
    "Follow the steps under What to do now, also if no sign was found.",
  ],
  goodToKnow: [
    { label: "What it looks for", text: "Deadlines, threats, requests for codes, passwords or card details, gift cards, crypto and transfers, a new-number story, prizes and refunds, parcel fees, secrecy, and programs for remote access." },
    { label: "Tricks in writing", text: "Emoji, digits or letters from another alphabet in place of letters, hidden characters, and gaps in a well-known name. Senders use them so that a filter does not recognise a word." },
    { label: "Language", text: "The wording is checked in English only. Links and tricks in the writing are checked in any language." },
    { label: "Limits", text: "The page compares the text with fixed patterns. A new or politely written scam can show no sign, and an ordinary message from a bank or a shop can show one. It does not know who sent the message." },
  ],
  uses: [
    "Check a parcel or bank message before you tap anything.",
    "Show a parent or a friend what gives a message away.",
    "Look at the links in an email without opening them.",
    "Find out what to do after you replied to a message.",
  ],
  faq: [
    {
      question: "Can this page tell me that a message is honest?",
      answer:
        "No. It shows the signs it knows and nothing more. A well-made scam can have none of them. If you did not expect the message, contact the company or the person another way, with a number or an app you already had.",
    },
    {
      question: "I already tapped the link. What now?",
      answer:
        "If you entered nothing, close the page. If you typed card or bank details, call your bank with the number on your card. If you typed a password, change it, and change it everywhere else you use the same one.",
    },
    {
      question: "Is my message uploaded or saved?",
      answer:
        "No. The message is checked in this page. It is not uploaded, not added to the page address and not stored, and it is gone when you close or reload the tab. The links in it are never opened.",
    },
    {
      question: "The message says it is from my child with a new number. Is it?",
      answer:
        "This page cannot know. Call the old number, or ask something only your child can answer. Strangers use this story a lot, and the next message is usually about money for an urgent bill.",
    },
    {
      question: "Why do scam messages use odd letters or emoji?",
      answer:
        "Phone companies and mail services filter known words. A word with a zero for the letter o, an emoji or a letter from another alphabet still reads the same to you, but not to a simple filter.",
    },
  ],
  nextStep: { slug: "suspicious-link-checker", text: "Only want to check a link, or the HTML of an email? Look at the address on its own." },
  related: ["suspicious-link-checker", "hidden-character-finder", "qr-code-scanner", "hide-private-data"],
});
