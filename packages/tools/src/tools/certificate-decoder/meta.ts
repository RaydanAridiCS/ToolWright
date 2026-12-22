import { FileBadge } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "certificate-decoder",
  name: "Certificate Decoder",
  tagline: "See when a certificate expires, for which names, and who signed it.",
  description:
    "Paste or open a certificate, a chain or a signing request in PEM or DER. See the names, the days left, the key, the signature and the fingerprint, put a chain in order, and check whether a certificate belongs to a request. Nothing is uploaded.",
  primaryKeyword: "certificate decoder",
  seoTitle: "Certificate Decoder for PEM, DER and CSR",
  seoDescription:
    "Decode a certificate in your browser: names, days left, key, signature and SHA-256 fingerprint. Put a chain in order and match a CSR. No upload.",
  answer:
    "This certificate decoder reads certificates, chains and signing requests in PEM or DER. It shows the names, the issuer, the days left, the key, the signature and the SHA-256 fingerprint, and puts a chain in order. It does not check revocation or whether a browser trusts it.",
  category: "developer",
  keywords: ["certificate decoder", "ssl certificate decoder", "csr decoder", "pem decoder", "certificate chain order", "x509 decoder"],
  icon: FileBadge,
  howTo: [
    "Paste the text that starts with -----BEGIN CERTIFICATE-----, or drop a .pem, .crt, .cer, .der or .csr file.",
    "Read the first box: how many days are left, and who signed each certificate.",
    "If the chain came in another order, copy it in the right one.",
    "Add the signing request to see whether it has the same public key as the certificate.",
  ],
  faq: [
    {
      question: "Does it tell me whether browsers trust the certificate?",
      answer:
        "No. It checks that each signature fits the next certificate in the list. It does not know which root certificates a device trusts, it does not ask whether a certificate was revoked, and it does not look at the server. A chain can fit together here and still be refused by a browser.",
    },
    {
      question: "What happens if I paste a private key?",
      answer:
        "It is taken out of the text box and not decoded, and a warning appears. A certificate is public, but its private key is not: whoever has it can pose as your server. Nothing is uploaded here, but if the key was sent to someone, replace it.",
    },
    {
      question: "What does a missing issuer mean?",
      answer:
        "The certificate names an issuer that is not in your list. For the last one that is normal, because devices already have the root certificates. If an intermediate certificate is missing, some browsers and most programs cannot connect the certificate to a root, so the server should send it.",
    },
    {
      question: "How do I know that a certificate belongs to my signing request?",
      answer: "Put both in the box. If their public keys are the same, the certificate was made for the private key behind that request. If they differ, that private key cannot be used with the certificate.",
    },
    {
      question: "Which files can it read?",
      answer:
        "X.509 certificates and PKCS #10 signing requests, as PEM text, as DER files, or as Base64 without the lines around it. Up to 50 at once and 1 MB for each file. It does not open PKCS #12 files (.p12, .pfx) or PKCS #7 bundles.",
    },
    {
      question: "Which signatures can it check?",
      answer:
        "RSA, RSA-PSS and ECDSA with the curves P-256, P-384 and P-521, and Ed25519 in browsers that support it. For other kinds, such as MD5 or the curve secp256k1, it says that the signature cannot be checked. The other details are still shown.",
    },
  ],
  nextStep: { slug: "http-header-explainer", text: "Checking a server? Explain its response headers too." },
  related: ["jwt-decoder", "http-header-explainer", "hash-generator", "base64-encoder", "url-parser"],
});
