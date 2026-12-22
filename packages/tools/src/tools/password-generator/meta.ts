import { ShieldCheck } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "password-generator",
  name: "Password & Passphrase Generator",
  tagline: "Strong random passwords and memorable passphrases, made locally.",
  description:
    "Generate strong random passwords or word-based passphrases with your browser's cryptographic random source. See the real entropy in bits, tune length and character sets, and copy with one click. Nothing is sent or stored.",
  primaryKeyword: "password generator",
  seoTitle: "Password Generator: Strong and Random, Private",
  seoDescription:
    "Generate strong random passwords or passphrases with your browser's secure random source. See the entropy. Nothing is sent or stored.",
  answer:
    "Password & Passphrase Generator makes strong random passwords or word-based passphrases using your browser's cryptographic random source. It shows the entropy in bits, lets you tune the length and character sets, and sends and stores nothing.",
  category: "security",
  keywords: ["password generator", "random password", "strong password", "passphrase generator", "secure password"],
  icon: ShieldCheck,
  popular: true,
  goodToKnow: [
    { label: "Randomness", text: "Uses crypto.getRandomValues, never Math.random, with rejection sampling, so the mapping has no bias. Each enabled set must appear once, so one position per set is redrawn from that set, which makes characters in small sets such as digits slightly likelier." },
    { label: "Passwords", text: "Length 4 to 128 (default 20) from lowercase, uppercase, digits and 27 symbols. Each enabled set appears at least once, and Avoid look-alike drops characters such as O, 0, l and 1." },
    { label: "Passphrases", text: "3 to 12 words from the BIP-39 English list, with a separator of up to three characters and an optional number." },
    { label: "Strength", text: "The strength label is a heuristic, not a guarantee. It assumes 10 billion guesses a second and flags 25 common passwords. The bits shown are length times log2 of the pool size, which slightly overstates a password that must contain every chosen set." },
    { label: "Privacy", text: "Generated passwords are not put in the page address." },
  ],
  uses: [
    "Create a long, unique password for a new account.",
    "Make a memorable passphrase from random words.",
    "Generate a batch of 5 to 20 passwords at once.",
    "Make a password without look-alike characters that is easy to read out.",
  ],
  howTo: ["Choose a password or a passphrase.", "Set the length and the character types.", "Copy the result with one click."],
  faq: [
    { question: "Are these passwords stored or transmitted?", answer: "No. They are generated on your device with crypto.getRandomValues and exist only on this page until you close or refresh it." },
    { question: "Can I make a password from my own words?", answer: "Not here, on purpose. In Passphrase mode the tool picks the words at random from a list of 2,048. Words you choose yourself, such as names, places or a line from a song, are easier to guess, because people pick from a small set and guessing programs try those first." },
    { question: "Is a password of four random words strong enough?", answer: "Four words from this list give 44 bits, which the tool rates as Fair. Use it only where guessing is slowed down, such as a screen lock. For an account, take six words, the setting it starts with, which gives 66 bits." },
    { question: "How long should a password be?", answer: "For random passwords, 16 or more characters is a good default. For passphrases, use at least 5 words from the 2,048-word list (about 55 bits) and 6 or more for important accounts." },
    { question: "What is the difference between a password and a passphrase?", answer: "A random password combines letters, digits and symbols (4 to 128 characters). A passphrase joins 3 to 12 random words with a separator, which is easier to type and remember when long enough." },
    { question: "Can I exclude ambiguous characters like O and 0?", answer: "Yes. Turn on Avoid look-alike characters in Random password mode to omit O, 0, o, I, l and 1 when you need to read or type a password by hand." },
  ],
  nextStep: { slug: "hash-generator", text: "Need to hash a value? Generate SHA-256, MD5 and more." },
  related: ["password-strength-checker", "unique-id-generator", "hash-generator", "base64-encoder", "encrypt-file", "2fa-code-generator"],
});
