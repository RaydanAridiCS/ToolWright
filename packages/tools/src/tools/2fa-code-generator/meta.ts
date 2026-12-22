import { Smartphone } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "2fa-code-generator",
  name: "2FA Code Generator",
  tagline: "Turn a setup key into the six-digit code, without sending the key anywhere.",
  description:
    "Paste a setup key or an otpauth:// link, or open a picture of the QR code, and see the current and the next code with the seconds left. Make a random key for testing a login, and check how far a clock is off. The key is not uploaded, not stored and not in the address.",
  primaryKeyword: "2fa code generator",
  seoTitle: "2FA Code Generator From a Setup Key or QR",
  seoDescription:
    "Make 2FA codes from a setup key, an otpauth link or a QR picture in your browser. See the seconds left, test a login, check a clock. No upload.",
  answer:
    "This 2FA code generator turns a setup key, an otpauth:// link or a picture of the QR code into the current and next code, with the seconds left. It supports SHA-1, SHA-256 and SHA-512 with 6 to 8 digits. The key stays in your browser. For daily use, an authenticator app is the better place.",
  category: "security",
  keywords: ["2fa code generator", "totp generator", "2fa code from setup key", "otpauth qr code", "totp code checker", "authenticator code online"],
  icon: Smartphone,
  howTo: [
    "Paste the setup key or the otpauth:// link, or drop a picture of the QR code.",
    "Copy the current code. If only a few seconds are left, wait for the next one.",
    "To test a login of your own, choose New random key and scan the QR code with an authenticator app.",
    "If a code is refused, type it under Check a code to see whether a clock is off.",
  ],
  faq: [
    {
      question: "Where does my setup key go?",
      answer:
        "Nowhere. The codes are made in this page with the Web Crypto of your browser. The key is not uploaded, not stored and not put into the address, and it is gone when you close or reload the page. A browser extension that may read pages could still see it.",
    },
    {
      question: "Should I use this in place of an authenticator app?",
      answer:
        "No. It is for testing, and for a moment without your phone. A second factor helps because it is somewhere else than your password. If you keep the setup key in a note beside the password, whoever finds the note has both.",
    },
    {
      question: "Why is my code refused?",
      answer:
        "Most often because of a clock. The code depends on the time, and a device that is a minute off makes another one. Set the time to automatic and try again. Other reasons are a wrong key, other settings, or a code that ran out while you typed it.",
    },
    {
      question: "How does it find out how far a clock is off?",
      answer:
        "It makes the codes for the hour before and after now, and looks for the one you typed. That tells the difference to within one period, which is usually 30 seconds. With six digits, a wrong code can fit some other minute by chance, though rarely.",
    },
    {
      question: "Can I get the setup key back from a code?",
      answer: "No. A code does not contain the key. If you no longer have the key or the phone, use the recovery codes of the service or ask the service for help.",
    },
    {
      question: "Which codes does it not make?",
      answer:
        "Codes that count up with each use (HOTP), codes that a service sends by text message or email, and codes of apps with a system of their own. It does not read the export of an authenticator app that holds several accounts.",
    },
  ],
  nextStep: { slug: "password-generator", text: "The first factor counts too. Make a strong password." },
  related: ["password-generator", "password-strength-checker", "qr-code-scanner", "qr-code-generator", "jwt-decoder"],
});
