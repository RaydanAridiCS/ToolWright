import { KeyRound } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "jwt-generator",
  name: "JWT Generator & Signer",
  tagline: "Create, sign and customize JSON Web Tokens with HMAC or unsecured algorithms.",
  description:
    "Generate and sign JSON Web Tokens locally. Edit payload claims, set expiry timestamps, select HS256, HS384, HS512 or none, and sign with an HMAC secret key. Everything runs in your browser and secrets never leave your device.",
  primaryKeyword: "jwt generator",
  seoTitle: "JWT Generator: Create & Sign Tokens Online",
  seoDescription:
    "Generate and sign JSON Web Tokens with HS256, HS384, HS512 or unsecured algorithms. Customize payload and expiration. Tokens never leave your browser.",
  answer:
    "JWT Generator creates and signs JSON Web Tokens in your browser. Configure payload claims, set expiry dates and sign with an HMAC secret key (HS256, HS384, HS512) or leave unsecured. No data is sent to any server.",
  category: "developer",
  keywords: ["jwt generator", "jwt builder", "jwt signer", "sign jwt online", "create jwt token", "hmac jwt"],
  icon: KeyRound,
  popular: true,
  goodToKnow: [
    { label: "Algorithms", text: "HS256, HS384, HS512 or none. Signing uses the browser's Web Crypto HMAC. A none token has an empty signature and is flagged Unsecured. RS, ES and PS are not offered." },
    { label: "Secret", text: "A secret is required for signed tokens and is read as UTF-8 text or as Base64. Random fills in 32 random bytes as 64 hex characters. No minimum length is enforced." },
    { label: "Payload", text: "The payload must be a JSON object. The default has sub, name, role, iat and an exp one hour after iat, and buttons set exp to one or 24 hours from now." },
    { label: "Header", text: "alg is always set to the chosen algorithm and typ defaults to JWT. A custom header can be added under Advanced." },
    { label: "Privacy", text: "Nothing is put in the page address." },
  ],
  uses: [
    "Make a test token for a local API.",
    "Create tokens with different exp values to test expiry handling.",
    "Build tokens with custom claims for unit tests.",
    "Copy a token as an Authorization header.",
  ],
  howTo: [
    "Edit or paste your payload JSON, or use the quick buttons to set iat and exp timestamps.",
    "Choose your signing algorithm (HS256, HS384, HS512 or none) and enter your secret key.",
    "Copy the signed JWT or use the cURL authorization header shortcut.",
  ],
  faq: [
    {
      question: "Is it safe to enter my secret key here?",
      answer: "Signing happens in your browser with the Web Crypto API, and the page makes no network request with your token or secret. Still, use a test secret rather than a production key: anything you type into a web page can be read by a browser extension or malware on your device.",
    },
    {
      question: "What is an unsecured JWT?",
      answer: "An unsecured JWT uses the algorithm 'none', meaning the third part (the signature) is left blank. It is useful for local debugging or when signatures are handled at another layer.",
    },
    {
      question: "Can I verify the generated token?",
      answer: "Yes! Use the 'Open in JWT Decoder' link to verify and inspect the token in Toolwright's JWT Decoder.",
    },
    {
      question: "Does it support RS256 or ES256 signing?",
      answer: "No. It signs tokens with symmetric HMAC algorithms (HS256, HS384 and HS512) using a plain or Base64-encoded secret, or creates unsecured tokens with algorithm none.",
    },
  ],
  nextStep: { slug: "jwt-decoder", text: "Want to inspect or verify an existing token? Try JWT Decoder." },
  related: ["jwt-decoder", "base64-encoder", "hash-generator", "json-formatter"],
});
