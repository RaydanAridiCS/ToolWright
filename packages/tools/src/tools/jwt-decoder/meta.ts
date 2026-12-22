import { KeyRound } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "jwt-decoder",
  name: "JWT Decoder",
  tagline: "Decode and inspect JSON Web Tokens, and verify HMAC signatures.",
  description:
    "Decode the header and payload of any JWT, see expiry and issued-at times in plain English, and verify HS256/HS384/HS512 signatures with your secret. Tokens are decoded locally and never transmitted.",
  primaryKeyword: "jwt decoder",
  seoTitle: "JWT Decoder: Inspect JSON Web Tokens Online",
  seoDescription:
    "Decode a JWT's header and payload, see expiry in plain English and verify HS256, HS384 or HS512 signatures. Tokens never leave your browser.",
  answer:
    "JWT Decoder shows the header and payload of a JSON Web Token, turns the expiry and issued-at times into readable dates and verifies HS256, HS384 and HS512 signatures with your secret. The token is decoded in your browser and never transmitted.",
  category: "developer",
  keywords: ["jwt decoder", "jwt debugger", "decode jwt", "json web token", "jwt expiry", "verify jwt"],
  icon: KeyRound,
  popular: true,
  goodToKnow: [
    { label: "Decoding", text: "Reads a pasted token with exactly three dot-separated parts and strips a leading Bearer. Header and payload must be Base64URL-encoded JSON objects." },
    { label: "Signatures", text: "Checks HS256, HS384 and HS512 only, with the secret read as UTF-8 text. Tokens signed another way can be decoded but not verified." },
    { label: "Time claims", text: "exp, iat and nbf are shown as dates when they are numbers. The Expired and Not valid yet badges compare with your device's clock." },
    { label: "Expiry", text: "The signature check does not look at exp or nbf, so a valid signature does not mean the token is still valid." },
    { label: "Privacy", text: "The token is not put in the page address." },
  ],
  uses: [
    "Inspect the claims of a token from a failing request.",
    "See when a token expires or becomes valid.",
    "Verify an HS256 test token with its secret.",
    "Read the header to see which algorithm a token uses.",
  ],
  howTo: ["Paste the token.", "Read the decoded header and payload, with the expiry in plain English.", "Enter the secret if you want to check an HMAC signature."],
  faq: [
    { question: "Is it safe to paste a real token here?", answer: "Decoding happens entirely in your browser and the page makes no network requests. Even so, treat production tokens as secrets and prefer test tokens when you can." },
    { question: "Does decoding mean the token is valid?", answer: "No. Anyone can decode a JWT. Only verifying the signature with the right key proves it was issued by a trusted party and was not modified." },
    { question: "Which signature algorithms can be verified?", answer: "Symmetric HMAC tokens (HS256, HS384 and HS512) using your shared secret. Asymmetric tokens such as RS256 and ES256 are decoded and inspected, but their signatures are not verified here." },
    { question: "Does the token get saved in the URL?", answer: "No. Tokens and secrets are never written into the address bar, browser history or storage, so you cannot accidentally share one in a link." },
  ],
  nextStep: { slug: "base64-encoder", text: "Want to see what the Base64 parts hold? Decode them by hand." },
  related: ["jwt-generator", "base64-encoder", "json-formatter", "timestamp-converter", "hash-generator", "certificate-decoder"],
});
