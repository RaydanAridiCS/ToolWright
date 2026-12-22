import { Link2Off } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "suspicious-link-checker",
  name: "Suspicious Link Checker",
  tagline: "See which domain a link really goes to, and the tricks used to hide it, without opening it.",
  description:
    "Paste a link, a whole message or HTML and see the domain that decides where each link goes. The page explains look-alike letters, names that are nearly right, a known name in front of another domain, text before an @, short links and hidden targets. No link is ever opened, and nothing is uploaded.",
  primaryKeyword: "suspicious link checker",
  seoTitle: "Suspicious Link Checker: See Where a Link Goes",
  seoDescription:
    "Paste a link or a message and see the domain behind it, look-alike letters, fake names and hidden targets. The link is never opened or uploaded.",
  answer:
    "Suspicious Link Checker shows the domain a link really goes to and explains the signs of a trick in its address, such as look-alike letters or a known name in front of another domain. It never opens the link, and a link without signs can still be harmful.",
  category: "security",
  keywords: [
    "suspicious link checker",
    "phishing link checker",
    "check a link before clicking",
    "is this link a scam",
    "fake url checker",
    "defang url",
    "lookalike domain checker",
    "punycode url checker",
  ],
  icon: Link2Off,
  howTo: [
    "Copy the link without opening it. On a phone, press and hold it and choose Copy link.",
    "Paste it here. You can also paste the whole message, or the HTML of an email.",
    "Read the domain in large letters. Ask yourself if that is the site you expect.",
    "Read the signs below it. To report the link, use Copy defanged.",
  ],
  goodToKnow: [
    { label: "The domain", text: "Only the last part before the first slash decides where a link goes. In paypal.com.login.example the domain is login.example, and the rest is free text that the owner of it can choose." },
    { label: "HTML", text: "In HTML the text of a link can say anything. The page compares an address in the text with the real target and tells you when they differ." },
    { label: "Our own lists", text: "The endings, the well-known names and the link shorteners come from short lists of our own. With a rare ending the domain can be cut in the wrong place, and a name that is not on the list is not noticed." },
    { label: "Limits", text: "The page does not open the link, ask a blocklist or look up who owns the domain. It checks the first 200 links in a text and opens text and HTML files up to 20 MB." },
  ],
  uses: [
    "Check the link in a parcel or bank message before you tap it.",
    "Find out where a button in an email leads, from the HTML of the mail.",
    "See whether a domain uses letters from another alphabet.",
    "Write a link in a report so that nobody opens it by accident.",
  ],
  faq: [
    {
      question: "Does no sign mean that the link is safe?",
      answer:
        "No. A harmful page can have an ordinary address with HTTPS, and a good site can be broken into. If you did not expect the message, open the company's app or type its address yourself instead of using the link.",
    },
    {
      question: "Is the link opened or sent anywhere?",
      answer:
        "No. The page only reads the letters of the address, in your browser. It does not visit the link, ask a list on a server, put the link in the page address or make it clickable.",
    },
    {
      question: "What is a look-alike letter in a domain?",
      answer:
        "Some alphabets have letters that look the same as Latin ones, so a name can be copied with one letter changed. Computers see a different name that starts with xn--. The page shows the odd letters and that form.",
    },
    {
      question: "What does defanged mean?",
      answer:
        "A link that is written so that no program opens it, for example hxxps://example[.]com. People use it in reports to a security team or a help desk. You can paste such a link here as well.",
    },
    {
      question: "Why does a normal newsletter show a sign?",
      answer:
        "Newsletters often count clicks, so the link first goes to another domain, and the visible text differs from it. The page marks that as a fact about the address. It does not say that the sender is dishonest.",
    },
  ],
  nextStep: { slug: "hidden-character-finder", text: "Does the message itself look odd? Find hidden and look-alike characters in it." },
  related: ["qr-code-scanner", "url-parser", "hidden-character-finder", "http-header-explainer"],
});
