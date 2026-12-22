import type { OptionValues } from "@toolwright/ui";
import { cleanTextForAi, type CleanTextOptions, type CleanTextResult } from "@toolwright/core/clean-text";

const OPTION_KEYS = ["joinLines", "joinHyphenated", "removeRepeated", "removePageNumbers", "removeInvisible", "collapseSpace", "plainPunctuation"] as const;
const toOptions = (o: OptionValues): CleanTextOptions => Object.fromEntries(OPTION_KEYS.map((key) => [key, Boolean(o[key])]));

export const transform = (input: string, o: OptionValues): string => cleanTextForAi(input, toOptions(o)).text;

export type Removed = Pick<CleanTextResult, "stats" | "repeatedLines">;

export function details(input: string, o: OptionValues): Removed {
  const { stats, repeatedLines } = cleanTextForAi(input, toOptions(o));
  return { stats, repeatedLines: repeatedLines.slice(0, 8) };
}
