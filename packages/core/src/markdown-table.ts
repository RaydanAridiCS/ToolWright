/** Markdown table generator: a grid of cells written as a GitHub-flavored Markdown table, and read back from one. */

export type ColumnAlign = "none" | "left" | "center" | "right";

export interface TableGrid {
  header: string[];
  rows: string[][];
  align: ColumnAlign[];
}

export const TABLE_LIMITS = { rows: 500, columns: 30 } as const;

/** One cell as Markdown: pipes escaped, line breaks as <br>, outer spaces trimmed. */
export const tableCell = (text: string) => text.replace(/\|/g, "\\|").replace(/\r\n?|\n/g, "<br>").trim();

const width = (text: string) => [...text].length;

/** A blank grid with headers "Column 1", "Column 2", … */
export function emptyGrid(rows = 3, columns = 3): TableGrid {
  return { header: Array.from({ length: columns }, (_, i) => `Column ${i + 1}`), rows: Array.from({ length: rows }, () => Array<string>(columns).fill("")), align: Array<ColumnAlign>(columns).fill("none") };
}

/** Write the grid as Markdown. With `pad`, columns are lined up with spaces so the source reads like a table. */
export function formatMarkdownTable(grid: TableGrid, options: { pad?: boolean } = {}): string {
  const columns = grid.header.length;
  if (!columns) return "";
  const cells = [grid.header, ...grid.rows].map((row) => Array.from({ length: columns }, (_, c) => tableCell(row[c] ?? "")));
  const marker = (a: ColumnAlign | undefined, size: number) => {
    const dashes = "-".repeat(Math.max(a === "center" ? 1 : a === "left" || a === "right" ? 2 : 3, size - (a === "center" ? 2 : a === "left" || a === "right" ? 1 : 0)));
    return a === "center" ? `:${dashes}:` : a === "left" ? `:${dashes}` : a === "right" ? `${dashes}:` : dashes;
  };
  const sizes = Array.from({ length: columns }, (_, c) => (options.pad ? Math.max(3, ...cells.map((row) => width(row[c]!))) : 0));
  const fit = (text: string, c: number) => {
    if (!options.pad) return text;
    const space = sizes[c]! - width(text);
    const a = grid.align[c];
    if (a === "right") return " ".repeat(space) + text;
    if (a === "center") return " ".repeat(Math.floor(space / 2)) + text + " ".repeat(Math.ceil(space / 2));
    return text + " ".repeat(space);
  };
  const line = (row: string[]) => `| ${row.map((text, c) => fit(text, c)).join(" | ")} |`;
  const [head, ...body] = cells;
  return [line(head!), `| ${sizes.map((size, c) => marker(grid.align[c], size)).join(" | ")} |`, ...body.map(line)].join("\n");
}

/** Split one table line into cells, keeping escaped pipes inside cells. */
function splitRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let cell = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "\\" && text[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (ch === "|") {
      cells.push(cell);
      cell = "";
    } else cell += ch;
  }
  cells.push(cell);
  return cells.map((c) => c.trim().replace(/<br\s*\/?>/gi, "\n"));
}

const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** Read the first Markdown table in `text` into a grid, so an existing table can be edited. */
export function parseMarkdownTable(text: string): TableGrid {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const at = lines.findIndex((line, i) => i > 0 && DELIMITER.test(line) && lines[i - 1]!.includes("|"));
  if (at < 0) throw new Error("No Markdown table was found. A table needs a header row and a line of dashes under it, such as | --- | --- |.");
  const header = splitRow(lines[at - 1]!);
  const align = splitRow(lines[at]!).map((spec): ColumnAlign => {
    const left = spec.startsWith(":"), right = spec.endsWith(":");
    return left && right ? "center" : left ? "left" : right ? "right" : "none";
  });
  const rows: string[][] = [];
  for (const line of lines.slice(at + 1)) {
    if (!line.trim() || !line.includes("|")) break;
    rows.push(splitRow(line));
  }
  const columns = Math.min(TABLE_LIMITS.columns, header.length);
  const fit = (row: string[]) => Array.from({ length: columns }, (_, c) => row[c] ?? "");
  return { header: fit(header), rows: rows.slice(0, TABLE_LIMITS.rows).map(fit), align: Array.from({ length: columns }, (_, c) => align[c] ?? "none") };
}

/** Cells pasted from a spreadsheet (tab-separated lines), for pasting into the grid. Null when it is a single value. */
export function parsePastedCells(text: string): string[][] | null {
  const trimmed = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  if (!trimmed.includes("\t") && !trimmed.includes("\n")) return null;
  return trimmed.split("\n").map((line) => line.split("\t"));
}
