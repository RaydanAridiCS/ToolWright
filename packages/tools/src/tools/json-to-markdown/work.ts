import type { OptionValues } from "@toolwright/ui";
import { jsonToMarkdownTable } from "@toolwright/core/json-to-markdown";

const table = (input: string, o: OptionValues) => jsonToMarkdownTable(input, { flatten: Boolean(o.flatten), alignNumbers: Boolean(o.alignNumbers) });

export const transform = (input: string, o: OptionValues): string => table(input, o).markdown;

export interface TableSummary {
  rows: number;
  columns: number;
  /** Where in the JSON the list was found, when it is not the whole text. */
  path: string | null;
}

export function details(input: string, o: OptionValues): TableSummary | null {
  try {
    const { rows, columns, path } = table(input, o);
    return rows ? { rows, columns, path: path || null } : null;
  } catch {
    return null; // the message is shown in place of the result
  }
}
