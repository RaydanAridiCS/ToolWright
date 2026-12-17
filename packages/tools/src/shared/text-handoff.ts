/**
 * Carries text into the next tool: from the box on the home page, or from one text tool to another.
 *
 * Built like `./file-handoff.ts`. The text stays in a module variable for one client-side navigation, the tool it is
 * meant for takes it once, and then it is gone. Nothing here writes it to the URL, to storage or to the network, and a
 * tool that takes it stops mirroring its input into the address (see `use-text-handoff.ts`), so a secret cannot end up
 * there. A new tab has its own memory, so the text does not reach one.
 */
import { openTool } from "./file-handoff";

export interface TextHandoff {
  /** Slug of the tool that should receive the text. */
  to: string;
  text: string;
  /** What the text is, when the sender knows ("json", "csv", "base64"…). Converters use it to pick a direction. */
  kind: string | null;
}

let pending: TextHandoff | null = null;

/** Keeps the text for `to`. For a link that does the navigating itself; `handOffText` also opens the tool. */
export function holdText(to: string, text: string, kind: string | null = null): void {
  pending = { to, text, kind };
}

/** Holds the text for `to` and opens that tool. Returns false when the site has not registered a navigator. */
export function handOffText(to: string, text: string, kind: string | null = null): boolean {
  if (text === "") return false;
  holdText(to, text, kind);
  if (openTool(to)) return true;
  pending = null;
  return false;
}

/** Takes the waiting text if it is meant for `slug`. It can be taken once. */
export function takeText(slug: string): TextHandoff | null {
  if (!pending || pending.to !== slug) return null;
  const taken = pending;
  pending = null;
  return taken;
}

export interface TextTarget {
  slug: string;
  label: string;
}

/** Where the result of a text tool can go next. Every target reads the text (`text-handoff.test.tsx` checks it). */
export const TEXT_TARGETS: Readonly<Record<string, readonly TextTarget[]>> = {
  "json-formatter": [
    { slug: "json-to-typescript", label: "Make TypeScript types" },
    { slug: "json-csv-converter", label: "Convert to CSV" },
    { slug: "json-yaml-converter", label: "Convert to YAML" },
  ],
  "clean-text-for-ai": [
    { slug: "ai-token-counter", label: "Count tokens" },
    { slug: "word-counter", label: "Count words" },
  ],
  "html-to-markdown": [
    { slug: "markdown-preview", label: "Preview" },
    { slug: "markdown-to-word", label: "Make a Word file" },
    { slug: "markdown-to-pdf", label: "Make a PDF" },
  ],
  "url-parser": [
    { slug: "url-cleaner", label: "Remove tracking" },
    { slug: "qr-code-generator", label: "Make a QR code" },
  ],
};
