/**
 * Which characters are Arabic or Hebrew. Kept apart from bidi-text.ts so a tool page can ask without loading the
 * bidirectional algorithm.
 */
export type RtlScript = "arabic" | "hebrew";

const ARABIC = /[\u0600-\u06ff\u0750-\u077f\u0870-\u089f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;
const HEBREW = /[\u0590-\u05ff\ufb1d-\ufb4f]/;
const ANY_RTL = /[\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\u0870-\u089f\u08a0-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

/** The right-to-left script a character belongs to, or null for every other character (including digits and spaces). */
export function rtlScriptOf(char: string): RtlScript | null {
  if (ARABIC.test(char)) return "arabic";
  if (HEBREW.test(char)) return "hebrew";
  return null;
}

/** Does the text contain any Arabic or Hebrew character? */
export const hasRtl = (text: string): boolean => ANY_RTL.test(text);

/** The right-to-left scripts used in the text, in the order they first appear. */
export function rtlScriptsIn(text: string): RtlScript[] {
  const found: RtlScript[] = [];
  for (const ch of text) {
    const script = rtlScriptOf(ch);
    if (script && !found.includes(script)) found.push(script);
  }
  return found;
}
