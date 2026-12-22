import type { OptionValues } from "@toolwright/ui";
import { formatJson, minifyJson } from "@toolwright/core/json";
import { repairJsonText } from "@toolwright/core/json-repair";

export function transform(input: string, o: OptionValues): string {
  const indent = o.indent === "tab" ? "tab" : Number(o.indent);
  const sortKeys = Boolean(o.sortKeys);
  if (o.mode === "minify") return sortKeys ? minifyJson(formatJson(input, { sortKeys: true })) : minifyJson(input);
  if (o.mode === "repair") return formatJson(repairJsonText(input).json, { indent, sortKeys });
  return formatJson(input, { indent, sortKeys });
}

/** Lines named for one kind of change before the rest is only counted. */
const MAX_LINES = 40;

export interface RepairReport {
  cutOff: boolean;
  /** Each kind of change, how often it was made, and the lines: the first ones, and how many more there are. */
  kinds: { message: string; count: number; lines: number[]; moreLines: number }[];
}

/** What Repair changed, or null when the text was not repaired. */
export function details(input: string, o: OptionValues): RepairReport | null {
  if (o.mode !== "repair") return null;
  try {
    const { changes, cutOff } = repairJsonText(input);
    const kinds = new Map<string, number[]>();
    for (const { line, message } of changes) {
      const lines = kinds.get(message);
      if (lines) lines.push(line);
      else kinds.set(message, [line]);
    }
    return {
      cutOff,
      kinds: [...kinds].map(([message, all]) => {
        const lines = [...new Set(all)];
        return { message, count: all.length, lines: lines.slice(0, MAX_LINES), moreLines: Math.max(0, lines.length - MAX_LINES) };
      }),
    };
  } catch {
    return null; // the message is shown in place of the result
  }
}
