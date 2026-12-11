import { absoluteUrl, SITE } from "./site";

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** RFC 9116 security.txt body with an Expires date generated at build time one year ahead. */
export function buildSecurityTxt(now = new Date()): string {
  const expires = new Date(now.getTime() + ONE_YEAR_MS).toISOString().replace(/\.\d{3}Z$/, "Z");
  return [
    `Contact: ${SITE.repo}/security/advisories/new`,
    `Expires: ${expires}`,
    "Preferred-Languages: en",
    `Canonical: ${absoluteUrl("/.well-known/security.txt")}`,
    `Policy: ${SITE.repo}/blob/main/SECURITY.md`,
    "",
  ].join("\n");
}
