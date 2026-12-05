import { countTokens } from "gpt-tokenizer/encoding/o200k_base";

/**
 * Counts tokens with OpenAI's o200k_base encoding (GPT-4o and newer). The rank table is about 2.4 MB of JavaScript,
 * so only `tokenizer.worker.ts` imports this file: pages reach it through `tokenizer.ts`, never directly.
 */

// Text such as "<|endoftext|>" is counted as ordinary characters instead of throwing, as it would be in a pasted document.
const AS_PLAIN_TEXT = { disallowedSpecial: new Set<string>() };

export const TOKENIZER_NAME = "o200k_base";

export function countO200kTokens(text: string): number {
  return text ? countTokens(text, AS_PLAIN_TEXT) : 0;
}
