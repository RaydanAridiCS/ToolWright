import { Lock } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "encrypt-file",
  name: "Encrypt & Decrypt File or Text",
  tagline: "Encrypt or decrypt files and text locally with AES-256-GCM and a password.",
  description:
    "Password-encrypt and decrypt files or text in your browser using the standard Web Crypto API (AES-256-GCM with PBKDF2-HMAC-SHA-256 at 600,000 iterations). Files are processed in authenticated 1 MiB chunks; nothing is uploaded, saved by the site or placed in the URL.",
  primaryKeyword: "encrypt file",
  seoTitle: "Encrypt File & Text Online with AES-256-GCM",
  seoDescription:
    "Encrypt and decrypt files or text with a password using Web Crypto AES-256-GCM in your browser. Nothing is uploaded and no password is stored.",
  answer:
    "Encrypt & Decrypt File or Text locks or unlocks files and text with a password using Web Crypto AES-256-GCM and PBKDF2 (600,000 iterations) in your browser. Neither your file nor your password leaves the device; a lost password cannot be recovered, and the filename and approximate size stay visible.",
  category: "security",
  keywords: [
    "encrypt file",
    "decrypt file",
    "encrypt file online",
    "aes 256 file encryption",
    "password encrypt text",
    "encrypt file with password",
    "browser file encryption",
  ],
  icon: Lock,
  howTo: [
    "Choose Encrypt or Decrypt, and select File or Text input.",
    "Drop a file or paste your text, then enter a strong password (confirmed when encrypting).",
    "Click Encrypt or Decrypt to download the .twenc file or copy the result; keep your password safe because it cannot be recovered.",
  ],
  faq: [
    {
      question: "What does this tool protect against — and what does it not?",
      answer:
        "It protects file and text contents against unauthorized reading or tampering using Web Crypto AES-256-GCM and PBKDF2-HMAC-SHA-256 (600,000 iterations), locally with no upload. It does not protect against weak passwords, lost passwords, compromised devices or browser extensions, or filename and approximate file-size disclosure, and it is not a replacement for end-to-end encrypted messaging.",
    },
    {
      question: "Is my password or file stored or put into the URL?",
      answer:
        "No. Nothing is written to the URL hash, localStorage, cookies or any network request. Passwords and messages stay in the memory of the tab. With a big file, your browser may keep parts of the result in a temporary file of its own while the tab is open.",
    },
    {
      question: "What happens if I lose the password or the file is modified?",
      answer:
        "Nobody can recover a lost password. If the password is wrong or even a single bit of the header, ciphertext, tag or chunk order is altered, decryption stops with an error and never outputs partial plaintext.",
    },
    {
      question: "Can I decrypt a .twenc file later without Toolwright?",
      answer:
        "Yes. The TWENC v1 binary format (magic header, PBKDF2 iteration count, salt, base nonce and authenticated 1 MiB AES-256-GCM chunks) is documented in the repository so any standard crypto library can decrypt it.",
    },
    {
      question: "Are the original filename and file size hidden?",
      answer:
        "No. The encrypted .twenc file contains only the encrypted bytes of the file, not its name, and its size is close to the original size. Rename the .twenc file if the original filename reveals sensitive information.",
    },
  ],
  nextStep: { slug: "password-generator", text: "Need a strong, unguessable password first? Generate one locally." },
  related: ["protect-pdf", "hash-generator", "password-generator", "password-strength-checker", "base64-encoder"],
});
