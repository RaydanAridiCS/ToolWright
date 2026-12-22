/** On its own, because `gif-tools.ts` is heavy and only for the worker, and pages need these numbers too. */

/** Limits that keep a tab from running out of memory. Pixel data is 4 bytes per pixel per frame. */
export const GIF_LIMITS = {
  maxFrames: 1000,
  maxSide: 4000,
  /** Total pixels over all frames (width x height x frames). 120 million is about 480 MB of pixel data. */
  maxTotalPixels: 120_000_000,
  /** Above this many pixels the visitor is asked before a GIF is opened. */
  warnTotalPixels: 60_000_000,
  maxFileBytes: 200 * 1024 * 1024,
  /** Browsers show a delay of 10 ms or less as 100 ms, so shorter delays are not worth having. */
  minDelayMs: 20,
} as const;
