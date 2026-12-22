import { Binary } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "base64-encoder",
  name: "Base64 Encode & Decode",
  tagline: "Encode text to Base64 or decode it back, UTF-8 safe.",
  description:
    "Encode or decode Base64 with full Unicode support, URL-safe output and optional padding removal. Handy for JWTs, data URIs and API payloads. Everything stays in your browser.",
  primaryKeyword: "base64 encode",
  seoTitle: "Base64 Encode & Decode Online (UTF-8 Safe)",
  seoDescription:
    "Encode text to Base64 or decode Base64 back to text online. Handles Unicode and URL-safe Base64. Free, no sign-up, runs in your browser.",
  answer:
    "Base64 Encode & Decode turns text into Base64, or Base64 back into text, in your browser. It handles Unicode (UTF-8) and can write URL-safe output without padding. Nothing you paste is uploaded.",
  category: "encoding",
  keywords: ["base64 encode", "base64 decode", "base64 converter", "url safe base64", "base64url", "decode base64"],
  icon: Binary,
  popular: true,
  goodToKnow: [
    { label: "Text only", text: "Encodes and decodes text as UTF-8. Decoded bytes that are not valid UTF-8 text are rejected, so it does not decode images or other binary files." },
    { label: "Alphabets", text: "Standard or URL-safe alphabet, with the = padding kept or dropped. Decoding accepts both alphabets and ignores whitespace." },
    { label: "Files", text: "A text file of up to 50 MB can be opened instead of pasting." },
  ],
  uses: [
    "Decode a Base64 string found in a config file, log or email header.",
    "Encode a short text for a URL or a data field using the URL-safe alphabet.",
    "Check what a Base64 value from an API response actually contains.",
  ],
  howTo: ["Paste your text or a Base64 string.", "Choose to encode or decode, and turn on URL-safe output if you need it.", "Copy the result."],
  faq: [
    {
      question: "What is URL-safe Base64?",
      answer: "It swaps + and / for - and _ so the result can be used in URLs and filenames without escaping, and often drops the = padding. JWTs use this variant.",
    },
    {
      question: "Is Base64 encryption?",
      answer: "No. Anyone can decode a Base64 string without a key. It encodes bytes into ASCII characters for transport in JSON, URLs or headers and provides no secrecy.",
    },
    {
      question: "Does it handle emoji and non-English text?",
      answer: "Yes. Text is encoded as UTF-8 bytes before Base64 encoding and decoded back as UTF-8, so accented letters, Arabic, CJK characters and emoji round-trip intact.",
    },
    {
      question: "Is the text I paste uploaded?",
      answer: "No. Nothing is sent to a server; encoding and decoding run in your browser tab. Your input is kept in this page's link after the #, so do not share the link if it holds something private.",
    },
  ],
  nextStep: { slug: "image-to-base64", text: "Want to embed a picture instead of text? Convert an image to a Base64 data URI." },
  related: ["image-to-base64", "jwt-decoder", "hex-binary-converter", "url-encoder", "certificate-decoder"],
});
