import numbers from "./catalogue-numbers.json";

/**
 * Every tool's catalogue number. `scripts/gen-registry.mjs` adds a line for a new tool with the next free number;
 * a number never changes, and the line of a removed tool stays so its number is never given to another one.
 */
const NUMBERS: Readonly<Record<string, number>> = numbers;

/** The catalogue number of a tool ("merge-pdf" is tool 85), or 0 for a slug that was never in the catalogue. */
export function toolNumber(slug: string): number {
  return Object.hasOwn(NUMBERS, slug) ? NUMBERS[slug]! : 0;
}

/** The number the next new tool will get. */
export function nextToolNumber(): number {
  return Math.max(0, ...Object.values(NUMBERS)) + 1;
}
