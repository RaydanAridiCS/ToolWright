/** Turns the bytes of a text file into text, also when it is older than UTF-8. */

/** Older encodings that every browser reads. A file does not say which of them it uses. */
export const LEGACY_ENCODINGS = [
  { value: "Windows-1252", name: "Western European" },
  { value: "Windows-1256", name: "Arabic" },
  { value: "Windows-1257", name: "Baltic" },
  { value: "Windows-1250", name: "Central European" },
  { value: "GB18030", name: "Chinese, simplified" },
  { value: "Big5", name: "Chinese, traditional" },
  { value: "Windows-1251", name: "Cyrillic" },
  { value: "Windows-1253", name: "Greek" },
  { value: "Windows-1255", name: "Hebrew" },
  { value: "Shift_JIS", name: "Japanese" },
  { value: "EUC-KR", name: "Korean" },
  { value: "Windows-1254", name: "Turkish" },
  { value: "Windows-1258", name: "Vietnamese" },
] as const;
export type LegacyEncoding = (typeof LEGACY_ENCODINGS)[number]["value"];
export type TextEncodingName = "UTF-8" | "UTF-16" | LegacyEncoding;

/**
 * Turns the bytes of a file into text. Without a mark at the start, bytes that are not valid UTF-8 are read in an older
 * encoding: Windows-1252, which Excel writes in western countries, unless another one is given. That is a guess, and a
 * file from elsewhere then shows wrong letters.
 */
export function decodeText(bytes: Uint8Array, legacy: LegacyEncoding = "Windows-1252"): { text: string; encoding: TextEncodingName } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes), encoding: "UTF-16" };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(bytes), encoding: "UTF-16" };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "UTF-8" };
  } catch {
    return { text: new TextDecoder(legacy).decode(bytes), encoding: legacy };
  }
}
