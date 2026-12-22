/** Checks and clean-up for Word (.docx) to Markdown. The conversion itself runs in the tools package. */

export const DOCX_MAX_MB = 100;

/** Throws a message a person can act on when the file is not a .docx this tool can read. `head` is the first bytes. */
export function checkDocxFile(name: string, bytes: number, head: Uint8Array): void {
  if (!Number.isFinite(bytes) || bytes <= 0) throw new Error("This file is empty. Choose a Word document with content.");
  if (bytes > DOCX_MAX_MB * 1024 * 1024) throw new Error(`Choose a Word document smaller than ${DOCX_MAX_MB} MB.`);
  const zip = head[0] === 0x50 && head[1] === 0x4b;
  const oldWord = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
  if (oldWord || (/\.doc$/i.test(name) && !zip)) throw new Error("This is an old .doc file. Open it in Word or LibreOffice, save it as .docx, and try again.");
  if (!zip) throw new Error("This is not a Word .docx file. Choose a file saved by Word, Google Docs or LibreOffice as .docx.");
}

/** Tidies the Markdown made from a Word document: no runs of blank lines, no empty emphasis, one trailing newline. */
export function tidyWordMarkdown(markdown: string): string {
  const tidy = markdown
    .replace(/\r\n?/g, "\n")
    .replace(/(^|\s)(\*\*|__)\s*\2(?=\s|$)/gm, "$1")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return tidy ? `${tidy}\n` : "";
}

/** Mammoth reports one warning per unrecognised style use; group them so the page shows a short list. */
export function summarizeWarnings(messages: readonly string[], limit = 5): string[] {
  const counts = new Map<string, number>();
  for (const message of messages) counts.set(message, (counts.get(message) ?? 0) + 1);
  return [...counts].slice(0, limit).map(([message, count]) => (count > 1 ? `${message} (${count} times)` : message));
}
