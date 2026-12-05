/** Pure helpers for showing AI token counts. The counting itself happens in a worker in the tools package. */

/** Common context window sizes, in tokens. Shown as sizes only: models and their limits change too often to name here. */
export const CONTEXT_SIZES = [8_000, 32_000, 128_000, 200_000, 1_000_000] as const;

export interface TokenChange {
  /** Tokens saved; negative when the result is larger. */
  saved: number;
  /** Saved as a whole-number percentage of `before`; negative when the result is larger. 0 when `before` is 0. */
  percent: number;
}

export function tokenChange(before: number, after: number): TokenChange {
  const saved = before - after;
  return { saved, percent: before > 0 ? Math.round((saved / before) * 100) : 0 };
}

/** Share of a context window the text fills, as a percentage rounded to one decimal place. */
export function contextShare(tokens: number, contextSize: number): number {
  if (contextSize <= 0) throw new Error("The context size must be more than zero.");
  return Math.round((tokens / contextSize) * 1000) / 10;
}

/** "8K", "128K", "1M". */
export function formatContextSize(size: number): string {
  return size >= 1_000_000 ? `${size / 1_000_000}M` : `${size / 1_000}K`;
}
