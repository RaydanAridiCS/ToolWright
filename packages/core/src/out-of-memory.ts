/**
 * Recognizes a failed memory allocation. In a file of its own because almost every tool page loads it with its error
 * messages: `file-limits.ts` would bring the ZIP and QR code modules along.
 */
const OUT_OF_MEMORY = /array buffer allocation failed|^out of memory$|allocation size overflow|invalid (?:typed )?array (?:buffer )?length|invalid string length|length out of range of buffer|could not allocate memory/i;

/** True for the errors browsers report when a script asks for more memory than there is. A crash of the tab reports nothing. */
export function isOutOfMemory(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return OUT_OF_MEMORY.test(message.trim());
}

export const OUT_OF_MEMORY_MESSAGE = "The browser ran out of memory. Close other tabs and try again, or use a smaller file.";
