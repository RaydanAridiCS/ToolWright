import type { CsvProblem, CsvProblemKind, CsvTable, Separator } from "@toolwright/core/csv-table";
import type { TextEncodingName } from "@toolwright/core/text-encoding";
import { formatInt, pluralize } from "./format";

/** What the page needs to know about a file whose rows stay in a worker. */
export interface CsvInfo {
  separator: Separator;
  hasHeader: boolean;
  /** Null for pasted text. */
  encoding: TextEncodingName | null;
  columns: string[];
  rows: number;
  emptyLines: number;
  problems: { kind: CsvProblemKind; total: number; first: CsvProblem[] }[];
}

export function tableInfo(table: CsvTable, encoding: TextEncodingName | null): CsvInfo {
  const kinds = new Map<CsvProblemKind, CsvInfo["problems"][number]>();
  for (const problem of table.problems) {
    const kind = kinds.get(problem.kind) ?? { kind: problem.kind, total: 0, first: [] };
    kind.total++;
    if (kind.first.length < 5) kind.first.push(problem);
    kinds.set(problem.kind, kind);
  }
  return { separator: table.separator, hasHeader: table.hasHeader, encoding, columns: table.columns, rows: table.rows.length, emptyLines: table.emptyLines, problems: [...kinds.values()] };
}

const WORDS: Record<CsvProblemKind, (n: number) => string> = {
  short: (n) => `${pluralize(n, "row")} with too few fields`,
  long: (n) => `${pluralize(n, "row")} with too many fields`,
  "other-separator": (n) => `${pluralize(n, "row")} with another separator`,
  "open-quote": () => `A quote that is never closed, so everything after it is one field`,
  "broken-letters": (n) => `${pluralize(n, "row")} with broken letters, such as Ã© in place of é`,
  "stray-quote": (n) => `${pluralize(n, "field")} with text after the closing quote`,
};

/** One line for each kind of problem: "2 rows with too few fields: lines 4 and 9." */
export function describeProblems({ problems }: CsvInfo): string[] {
  return problems.map(({ kind, total, first }) => {
    const lines = [...new Set(first.map((p) => formatInt(p.line)))];
    const more = total > first.length;
    const places = lines.length === 1 && !more ? `line ${lines[0]}` : `lines ${more ? `${lines.join(", ")} and more` : `${lines.slice(0, -1).join(", ")} and ${lines.at(-1)}`}`;
    return `${WORDS[kind](total)}: ${places}.`;
  });
}
