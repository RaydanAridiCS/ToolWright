import { ShieldQuestion } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "password-strength-checker",
  name: "Password Strength Checker",
  tagline: "See how easy a password is to guess, and which part of it is weak.",
  description:
    "Type a password and see how a guessing program would go at it: common passwords, names, words, dates, keyboard rows and repeated parts. You get a range for the time it could take, with the assumption next to it, and what would help. The password never leaves the page.",
  primaryKeyword: "password strength checker",
  seoTitle: "Password Strength Checker, Runs on Your Device",
  seoDescription:
    "Check how strong a password is without sending it anywhere. See which part is a common word, name, date or pattern, and how long guessing could take.",
  answer:
    "Password Strength Checker estimates how many guesses a password would take and explains why: common passwords, names, words, dates, keyboard rows and repeats. It runs in your browser, so the password is not sent anywhere. It cannot tell whether a password has leaked.",
  category: "security",
  keywords: ["password strength checker", "password checker", "how strong is my password", "test password strength", "password strength test"],
  icon: ShieldQuestion,
  howTo: [
    "Type the password. It is hidden until you press the show button.",
    "Read the strength, and how long guessing could take in three situations.",
    "See which parts are weak and why, then change them or make a random password.",
  ],
  faq: [
    { question: "Does my password leave this page?", answer: "No. It is checked here. It is not sent, stored or put in the page address. The only thing that loads is the word lists, from this site, before the check. You can turn off your connection once they are loaded. If you still prefer not to type the real one, type one that is built the same way." },
    { question: "How is the strength worked out?", answer: "With zxcvbn-ts, an open-source library that looks for common passwords, names, words, dates, keyboard rows, repeats and swapped letters, and counts how many guesses each part takes. A passphrase is also counted word by word, and the lower number is used. Strong starts at 10 quadrillion guesses." },
    { question: "Why does it not say how many years it takes?", answer: "Because nobody knows. The time depends on how the site protects its passwords and on how the password was chosen, so the page gives a range and the assumption behind it." },
    { question: "Can it tell me whether my password has leaked?", answer: "No. That needs a request to another site, and this page makes none. A strong result only means that the password is hard to guess, not that nobody has it." },
    { question: "Why does a long sentence get a high score?", answer: "The check knows words, but not song lines, quotes or sayings. A sentence that other people know is much easier to guess than the result says. Words only count when they were picked at random." },
    { question: "Does it know words in other languages?", answer: "Only English words, names and countries, plus a list of common passwords. A word in another language, and some names of places and brands, count as unknown characters, so the result can be too good." },
  ],
  nextStep: { slug: "password-generator", text: "Need a better one? Make a random password or passphrase." },
  related: ["password-generator", "encrypt-file", "protect-pdf", "scam-message-checker", "suspicious-link-checker", "hash-generator", "2fa-code-generator"],
});
