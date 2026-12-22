/**
 * What a tool page may say about working without a connection.
 *
 * The service worker (`apps/web/public/sw.js`) saves a tool page and every file it has used. Most tools are complete once
 * the page is open. The ones listed here load a worker, a library, a font or language data later, when that part is
 * first used, so they are complete only after that. `packages/tools/tests/offline-claims.test.ts` follows each tool's
 * imports and fails when this list is wrong, so add or remove a slug when it says so.
 */
const LOADS_ON_FIRST_USE: ReadonlySet<string> = new Set(
  `
  2fa-code-generator ai-token-counter alternate-mix-pdf apng-maker clean-text-for-ai compare-csv compare-pdf compress-pdf crop-pdf css-formatter
  csv-viewer cv-maker data-matrix-generator delete-pdf-pages edit-pdf excel-to-csv extract-pdf-images extract-pdf-pages favicon-generator
  fill-pdf-form flatten-pdf gif-editor gif-maker grayscale-pdf har-viewer hash-generator heic-to-jpg hide-part-of-image html-formatter html-to-markdown
  image-to-markdown image-to-svg image-to-text images-to-pdf insert-pdf-pages invoice-generator javascript-formatter
  json-to-markdown markdown-to-pdf markdown-to-word merge-pdf mermaid-editor ocr-pdf passport-photo-maker password-strength-checker pdf-booklet pdf-header-footer
  pdf-metadata-editor pdf-n-up pdf-organizer pdf-page-numbers pdf-to-excel pdf-to-images pdf-to-markdown pdf-to-text
  pdf-to-word pdf-watermark pdf417-generator photo-to-scanned-pdf powerpoint-to-markdown protect-pdf qr-code-scanner redact-pdf
  remove-blank-pages resize-pdf rotate-pdf sanitize-pdf sign-pdf split-pdf svg-optimizer unlock-pdf unzip-files
  video-to-gif word-to-markdown word-to-pdf zip-files
  `
    .trim()
    .split(/\s+/),
);

/** Tools that depend on something outside this site: some browser voices send the text to an online service. */
const USES_BROWSER_VOICES: ReadonlySet<string> = new Set(["text-to-speech"]);

export type OfflineSupport = "once-opened" | "after-first-use" | "local-voices";

export function offlineSupport(slug: string): OfflineSupport {
  if (USES_BROWSER_VOICES.has(slug)) return "local-voices";
  return LOADS_ON_FIRST_USE.has(slug) ? "after-first-use" : "once-opened";
}

/** The two sentences in the status line under a tool: where it runs, and when it works offline. */
export const STATUS_NOTES: Readonly<Record<OfflineSupport, { runs: string; offline: string }>> = {
  "once-opened": { runs: "Runs on this device", offline: "Works offline once opened" },
  "after-first-use": { runs: "Runs on this device", offline: "Works offline after first use" },
  "local-voices": { runs: "Runs in your browser", offline: "Works offline with voices on this device" },
};
