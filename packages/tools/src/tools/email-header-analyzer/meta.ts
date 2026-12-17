import { MailSearch } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "email-header-analyzer",
  name: "Email Header Analyzer",
  tagline: "Paste the headers of an email and see its route, its checks and where it really came in from.",
  description:
    "Paste email headers or open a saved .eml file. The page shows each server the mail passed with its time and delay, explains the recorded SPF, DKIM and DMARC results, compares From, Reply-To, Return-Path and the signing domain, and says which lines a sender can forge. Nothing is uploaded or looked up.",
  primaryKeyword: "email header analyzer",
  seoTitle: "Email Header Analyzer: Route, SPF, DKIM, DMARC",
  seoDescription:
    "Paste email headers to see the route with delays, the recorded SPF, DKIM and DMARC results, and which lines can be forged. Nothing is uploaded.",
  answer:
    "Email Header Analyzer reads the headers of an email in your browser. It puts the servers in time order with the delay of each step, explains the SPF, DKIM and DMARC results that the receiving server wrote down, and marks which lines are reliable and which a sender can make up.",
  category: "security",
  keywords: [
    "email header analyzer",
    "email header analysis",
    "message header analyzer",
    "trace email origin",
    "read email headers",
    "spf dkim dmarc results",
    "eml header viewer",
    "received header",
  ],
  icon: MailSearch,
  howTo: [
    "Copy the full headers from your mail program. The page says where to find them.",
    "Paste them, or open a saved .eml file. Only its headers are read.",
    "Look at Came in from: your provider noted that address itself.",
    "Read the three checks, the address comparison and the route.",
  ],
  goodToKnow: [
    { label: "Reliable lines", text: "Each server adds its line at the top. The lines your own provider wrote are reliable. Everything below them came with the mail, so a sender can have made it up." },
    { label: "No lookups", text: "The page reports what the receiving server wrote down. It does not ask DNS and does not verify a DKIM signature, because that would need a connection to other servers." },
    { label: "Return-Path", text: "Another domain in the Return-Path is normal for newsletters and for mail sent through a service. It is where delivery errors go." },
    { label: "Delays", text: "A delay is the difference between the clocks of two servers. A few seconds either way mean nothing, and a step that is more than a minute earlier than the one before is marked." },
    { label: "Broken paste", text: "Lines that lost their indent, empty lines after every line and quoted lines are repaired, and the page says what it did." },
  ],
  uses: [
    "Find out which server handed a suspicious mail to your provider.",
    "See why your own mail fails SPF, DKIM or DMARC at a receiver.",
    "Find the step that held a mail up for an hour.",
    "Check whether an answer would go to another address.",
  ],
  faq: [
    {
      question: "Can I find out who sent an email?",
      answer:
        "You can see which server handed it to your provider, and often which service it was. You cannot see the person. Many senders share one mail service, and a home address in an older line can be made up.",
    },
    {
      question: "Does a pass for SPF, DKIM and DMARC mean that I can trust the mail?",
      answer:
        "No. It means that the domain in the mail stands behind it. Somebody who registers a domain of their own can pass all three. Read the domain itself, letter by letter.",
    },
    {
      question: "Is a fail proof of a forged mail?",
      answer:
        "Not by itself. Forwarding often breaks SPF, and mailing lists that change a mail break DKIM. If DMARC fails for a bank or a shop, do not use the links in the mail and contact the company another way.",
    },
    {
      question: "Are my headers uploaded?",
      answer:
        "No. They are read in this page and are not uploaded, not put into the page address and not stored. From an .eml file only the start is read, up to the first empty line, so the body of the mail never shows up here.",
    },
    {
      question: "Why is a step marked as earlier than the one before?",
      answer:
        "Either the clock of a server is wrong, or one of the two lines was made up. Look at the older line first, because it is the one a sender could have written.",
    },
  ],
  nextStep: { slug: "scam-message-checker", text: "Want to check what the mail says as well? Paste its text and see the signs of a scam." },
  related: ["scam-message-checker", "suspicious-link-checker", "http-header-explainer", "timestamp-converter"],
});
