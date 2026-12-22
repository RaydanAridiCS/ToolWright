import { Hash } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "hash-generator",
  name: "Hash Generator",
  tagline: "MD5, SHA-1, SHA-256, SHA-512, CRC-32 and HMAC for text or files.",
  description:
    "Compute MD5, SHA-1, SHA-256, SHA-384, SHA-512 and CRC-32 hashes of text or files, or an HMAC with your secret key. Files are hashed in your browser and are never uploaded.",
  primaryKeyword: "hash generator",
  seoTitle: "Hash Generator: MD5, SHA-256, SHA-1, HMAC",
  seoDescription:
    "Generate MD5, SHA-1, SHA-256, SHA-512 and CRC-32 hashes or an HMAC for text or files. Free, and files are hashed in your browser.",
  answer:
    "Hash Generator computes MD5, SHA-1, SHA-256, SHA-384, SHA-512 and CRC-32 hashes of text or files, and HMACs with your own secret key. Files are hashed in your browser and are never uploaded.",
  category: "encoding",
  keywords: ["hash generator", "md5 generator", "sha256", "checksum", "file hash", "hmac generator", "sha1"],
  icon: Hash,
  popular: true,
  goodToKnow: [
    { label: "Algorithms", text: "MD5, SHA-1, SHA-256, SHA-384, SHA-512 and CRC-32. Hex is shown for all of them and Base64 for all except CRC-32." },
    { label: "Input", text: "Hash text (read as UTF-8) or a file of any type up to 200 MB. A file is read into memory whole." },
    { label: "HMAC", text: "HMAC with SHA-1, SHA-256, SHA-384 or SHA-512 is available for text only, not for files." },
    { label: "Compare", text: "Paste a known hash to compare. The match ignores case and whitespace and checks hex values only, not Base64." },
  ],
  uses: [
    "Check a downloaded file against the SHA-256 the publisher lists.",
    "Get a CRC-32 or MD5 checksum of a file.",
    "Generate an HMAC to test a webhook signature.",
    "Hash a string to see what a stored value should look like.",
  ],
  howTo: ["Type text or drop a file.", "Choose the algorithms, or enter a secret key for an HMAC.", "Copy the hash you need."],
  faq: [
    {
      question: "Can I hash a large file?",
      answer: "Yes. The file is read locally by your browser. Very large files need enough free memory, since the whole file is loaded to compute the hash.",
    },
    {
      question: "Is MD5 secure?",
      answer: "No. MD5 and SHA-1 are broken for security purposes. Use them only for checksums and compatibility; prefer SHA-256 or better.",
    },
    {
      question: "How do I verify a downloaded file's checksum?",
      answer: "Switch to File mode, drop the file, then paste the expected checksum into Compare with a known hash. The tool tells you immediately which algorithm matches.",
    },
    {
      question: "Can I compute an HMAC for a file or only for text?",
      answer: "HMAC-SHA digests are computed in Text mode when you enter a secret key. Your text and secret key stay in this tab and are never uploaded.",
    },
  ],
  nextStep: { slug: "password-generator", text: "Need a strong secret to start from? Generate a password." },
  related: ["jwt-decoder", "base64-encoder", "password-generator", "encrypt-file", "jwt-generator", "certificate-decoder"],
});
