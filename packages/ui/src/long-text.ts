/**
 * Text that is too long for an editable box. It stays in memory as a file, the page shows its start, and the work on it
 * is done in a worker. No React in here, so that a worker can use it.
 */

import { readFileText } from "./files";

/**
 * Longest text to put into an editable box, in characters. At this length a key press took 7 to 80 ms in Chromium,
 * Firefox and WebKit, and with five times as much up to 380 ms, before any work on the text.
 */
export const LONG_TEXT = 1_000_000;

/** How much of a longer text is shown. */
const SHOWN = 100_000;

export interface LongText {
  /** All of it, as UTF-8. */
  blob: Blob;
  /** What the page shows. */
  start: string;
  /** Characters in all of it. */
  length: number;
}

export const isLongText = (text: string): boolean => text.length > LONG_TEXT;

/** The first characters of a text, without cutting one in two. */
export function startOfText(text: string): string {
  const last = text.charCodeAt(SHOWN - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? SHOWN - 1 : SHOWN);
}

/** The text as it is when it fits into a box, and otherwise as a `LongText`. */
export function holdText(text: string): string | LongText {
  return isLongText(text) ? { blob: new Blob([text]), start: startOfText(text), length: text.length } : text;
}

/** Size as UTF-8, in bytes. */
export const textBytes = (text: string | LongText): number => (typeof text === "string" ? new Blob([text]) : text.blob).size;

/** All of the text again. */
export async function wholeText(text: string | LongText | Blob): Promise<string> {
  return typeof text === "string" ? text : readFileText(text instanceof Blob ? text : text.blob);
}
