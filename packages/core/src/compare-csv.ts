/**
 * Compares two tables by key, so that a new row order or a new column does not mark everything as changed. Rows whose
 * key comes more than once are reported and not matched by guessing.
 */
import type { CsvTable } from "./csv-table";

export interface CompareOptions {
  /** Columns that say which rows belong together. Empty: the whole row is the key. */
  keys: readonly string[];
  /** Columns whose values are not compared. */
  ignore?: readonly string[];
  ignoreCase?: boolean;
  /** Spaces at the ends, and several spaces in a row. */
  ignoreSpaces?: boolean;
  /** "1.0", "1" and "+1" are the same. Numbers with a comma are only text. */
  sameNumbers?: boolean;
  /** Report rows that stand in another order. */
  order?: boolean;
}

export type RowChangeType = "added" | "removed" | "changed" | "moved" | "repeated";

export interface RowChange {
  type: RowChangeType;
  /** Index of the row in the old and the new table, or -1. */
  before: number;
  after: number;
  /** Names of the columns with another value. */
  cells: string[];
}

export interface CompareResult {
  /** In the order of the new table; removed rows stand where they were in the old one. */
  changes: RowChange[];
  counts: Record<RowChangeType, number>;
  same: number;
  /** Columns that both tables have, in the order of the new one. */
  shared: string[];
  onlyBefore: string[];
  onlyAfter: string[];
  /** Keys that come more than once in a table, with how often. */
  repeatedKeys: { key: string[]; before: number; after: number }[];
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/** "-007.50" becomes "-7.5". Done on the text, so that a long number keeps all its digits. */
function plainNumber(value: string): string {
  const negative = value.startsWith("-");
  const [whole = "", fraction = ""] = value.replace(/^[+-]/, "").split(".");
  const left = whole.replace(/^0+(?=\d)/, "") || "0";
  const right = fraction.replace(/0+$/, "");
  const plain = right ? `${left}.${right}` : left;
  return negative && plain !== "0" ? `-${plain}` : plain;
}

/** How a value counts in the comparison. */
export function normalizer(options: Pick<CompareOptions, "ignoreCase" | "ignoreSpaces" | "sameNumbers">): (value: string) => string {
  return (value) => {
    let out = value;
    if (options.ignoreSpaces) out = out.trim().replace(/\s+/g, " ");
    if (options.sameNumbers && NUMBER.test(out.trim())) out = plainNumber(out.trim());
    if (options.ignoreCase) out = out.toLowerCase();
    return out;
  };
}

/** Columns that both tables have and whose values are filled and different in each table, best first. */
export function suggestKeys(before: CsvTable, after: CsvTable): string[] {
  const unique = (table: CsvTable, name: string) => {
    const at = table.columns.indexOf(name);
    const seen = new Set<string>();
    for (const row of table.rows) {
      const value = (row[at] ?? "").trim();
      if (!value || seen.has(value)) return false;
      seen.add(value);
    }
    return true;
  };
  const shared = before.columns.filter((name) => after.columns.includes(name));
  const fits = shared.filter((name) => before.rows.length > 0 && after.rows.length > 0 && unique(before, name) && unique(after, name));
  const named = (name: string) => (/(?:^|[\s_-])(?:id|key|code|sku|number|no|nr|uuid|email|e-mail)$/i.test(name) || /(?:Id|ID)$/.test(name) ? 0 : 1);
  // Values that the tables have in common make a column a key. A price can be unique by chance.
  const common = (name: string) => {
    const at = after.columns.indexOf(name);
    const values = new Set(after.rows.map((row) => (row[at] ?? "").trim()));
    const from = before.columns.indexOf(name);
    return before.rows.reduce((n, row) => n + (values.has((row[from] ?? "").trim()) ? 1 : 0), 0) / before.rows.length;
  };
  return fits
    .map((name) => ({ name, score: common(name) - named(name) * 0.05 }))
    .sort((a, b) => b.score - a.score)
    .map((c) => c.name);
}

/** Places of the longest run of numbers that goes up. What is not in it has moved. */
function risingRun(values: readonly number[]): Set<number> {
  const tails: number[] = [];
  const previous = new Array<number>(values.length).fill(-1);
  values.forEach((value, i) => {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((values[tails[middle] as number] as number) < value) low = middle + 1;
      else high = middle;
    }
    if (low > 0) previous[i] = tails[low - 1] as number;
    tails[low] = i;
  });
  const run = new Set<number>();
  for (let i = tails[tails.length - 1] ?? -1; i !== -1; i = previous[i] as number) run.add(i);
  return run;
}

export function compareTables(before: CsvTable, after: CsvTable, options: CompareOptions): CompareResult {
  const plain = normalizer(options);
  const shared = after.columns.filter((name) => before.columns.includes(name));
  const ignored = new Set(options.ignore);
  const keys = options.keys.length ? options.keys : shared.filter((name) => !ignored.has(name));
  for (const key of keys) if (!shared.includes(key)) throw new Error(`The column "${key}" is not in both files, so it cannot be a key.`);
  if (keys.length === 0) throw new Error("The two files have no column in common. Is the first row a header in both?");
  const compared = shared.filter((name) => !ignored.has(name) && !keys.includes(name)).map((name) => ({ name, a: before.columns.indexOf(name), b: after.columns.indexOf(name) }));

  const group = (table: CsvTable) => {
    const places = keys.map((name) => table.columns.indexOf(name));
    const groups = new Map<string, number[]>();
    table.rows.forEach((row, i) => {
      const id = JSON.stringify(places.map((at) => plain(row[at] ?? "")));
      const rows = groups.get(id);
      if (rows) rows.push(i);
      else groups.set(id, [i]);
    });
    return groups;
  };
  const old = group(before);
  const now = group(after);

  const byAfter = new Map<number, RowChange>();
  const removed: RowChange[] = [];
  const repeatedKeys: CompareResult["repeatedKeys"] = [];
  const pairs: { a: number; b: number; cells: string[] }[] = [];
  const differences = (a: number, b: number) => {
    const x = before.rows[a] as string[];
    const y = after.rows[b] as string[];
    return compared.filter((c) => (x[c.a] ?? "") !== (y[c.b] ?? "") && plain(x[c.a] ?? "") !== plain(y[c.b] ?? "")).map((c) => c.name);
  };

  const content = (table: CsvTable, row: number, side: "a" | "b") => JSON.stringify(compared.map((c) => plain((table.rows[row] as string[])[c[side]] ?? "")));

  for (const [id, b] of now) {
    const a = old.get(id) ?? [];
    if (a.length <= 1 && b.length === 1) {
      if (a.length) pairs.push({ a: a[0] as number, b: b[0] as number, cells: differences(a[0] as number, b[0] as number) });
      else byAfter.set(b[0] as number, { type: "added", before: -1, after: b[0] as number, cells: [] });
      continue;
    }
    // Rows that are equal belong together, whatever their key. The others are not matched by guessing.
    const twins = new Map<string, number[]>();
    for (const row of a) {
      const id = content(before, row, "a");
      const rows = twins.get(id);
      if (rows) rows.push(row);
      else twins.set(id, [row]);
    }
    const matched = new Set<number>();
    const rest = b.filter((row) => {
      const twin = twins.get(content(after, row, "b"))?.shift();
      if (twin === undefined) return true;
      matched.add(twin);
      pairs.push({ a: twin, b: row, cells: [] });
      return false;
    });
    const left = a.filter((row) => !matched.has(row));
    if (options.keys.length) {
      repeatedKeys.push({ key: keys.map((name) => (after.rows[b[0] as number] as string[])[after.columns.indexOf(name)] ?? ""), before: a.length, after: b.length });
      for (const row of rest) byAfter.set(row, { type: "repeated", before: -1, after: row, cells: [] });
      for (const row of left) removed.push({ type: "repeated", before: row, after: -1, cells: [] });
    } else {
      for (const row of rest) byAfter.set(row, { type: "added", before: -1, after: row, cells: [] });
      for (const row of left) removed.push({ type: "removed", before: row, after: -1, cells: [] });
    }
  }
  for (const [id, a] of old) {
    if (now.has(id)) continue;
    if (a.length > 1 && options.keys.length) repeatedKeys.push({ key: keys.map((name) => (before.rows[a[0] as number] as string[])[before.columns.indexOf(name)] ?? ""), before: a.length, after: 0 });
    for (const row of a) removed.push({ type: a.length > 1 && options.keys.length ? "repeated" : "removed", before: row, after: -1, cells: [] });
  }

  pairs.sort((x, y) => x.b - y.b);
  const inOrder = options.order ? risingRun(pairs.map((p) => p.a)) : null;
  let same = 0;
  pairs.forEach(({ a, b, cells }, i) => {
    if (cells.length) byAfter.set(b, { type: "changed", before: a, after: b, cells });
    else if (inOrder && !inOrder.has(i)) byAfter.set(b, { type: "moved", before: a, after: b, cells: [] });
    else same++;
  });

  // A removed row follows the row that it followed in the old table, so that both lists read from top to bottom.
  const changes: RowChange[] = [];
  const rowAfter = new Map(pairs.map((p) => [p.a, p.b]));
  const place = new Map<number, RowChange[]>();
  let at = 0;
  let row = 0;
  for (const change of removed.sort((x, y) => x.before - y.before)) {
    for (; row < change.before; row++) {
      const twin = rowAfter.get(row);
      if (twin !== undefined) at = twin + 1;
    }
    const list = place.get(at);
    if (list) list.push(change);
    else place.set(at, [change]);
  }
  for (let row = 0; row <= after.rows.length; row++) {
    for (const change of place.get(row) ?? []) changes.push(change);
    const change = byAfter.get(row);
    if (change) changes.push(change);
  }

  const counts: CompareResult["counts"] = { added: 0, removed: 0, changed: 0, moved: 0, repeated: 0 };
  for (const change of changes) counts[change.type]++;
  return { changes, counts, same, shared, onlyBefore: before.columns.filter((name) => !after.columns.includes(name)), onlyAfter: after.columns.filter((name) => !before.columns.includes(name)), repeatedKeys };
}

/* The result as rows to show and to save ------------------------------------------------------------------------ */

export interface ResultColumn {
  name: string;
  where: "both" | "before" | "after";
  isKey: boolean;
  /** Rows in which its value changed. */
  changes: number;
}

export interface ResultCell {
  text: string;
  /** The old value, when it changed. */
  before?: string;
}

export interface ResultRow {
  type: RowChangeType;
  /** Lines in the files, or null where the row is missing. */
  lineBefore: number | null;
  lineAfter: number | null;
  cells: ResultCell[];
}

export const CHANGE_NAMES: Record<RowChangeType, string> = { added: "added", removed: "removed", changed: "changed", moved: "moved", repeated: "repeated key" };

export class CompareView {
  /** The key first, then the columns of the new table, then those that only the old one has. */
  readonly columns: ResultColumn[];
  private readonly places: { a: number; b: number }[];
  private readonly all: readonly RowChange[];
  private filtered: { type: RowChangeType | "all"; changes: readonly RowChange[] };

  constructor(
    private readonly before: CsvTable,
    private readonly after: CsvTable,
    result: CompareResult,
    keys: readonly string[],
  ) {
    const changes = new Map<string, number>();
    for (const change of result.changes) for (const name of change.cells) changes.set(name, (changes.get(name) ?? 0) + 1);
    const shared = new Set(result.shared);
    const names = [...keys, ...after.columns.filter((name) => !keys.includes(name)), ...result.onlyBefore];
    const old = new Set(result.onlyBefore);
    this.columns = names.map((name) => ({ name, where: shared.has(name) ? "both" : old.has(name) ? "before" : "after", isKey: keys.includes(name), changes: changes.get(name) ?? 0 }));
    const placeIn = (table: CsvTable) => new Map(table.columns.map((name, i) => [name, i]));
    const [a, b] = [placeIn(before), placeIn(after)];
    this.places = names.map((name) => ({ a: a.get(name) ?? -1, b: b.get(name) ?? -1 }));
    this.all = result.changes;
    this.filtered = { type: "all", changes: result.changes };
  }

  private of(type: RowChangeType | "all"): readonly RowChange[] {
    if (this.filtered.type !== type) this.filtered = { type, changes: type === "all" ? this.all : this.all.filter((c) => c.type === type) };
    return this.filtered.changes;
  }

  private row(change: RowChange, columns: readonly number[]): ResultRow {
    const old = change.before < 0 ? null : (this.before.rows[change.before] as string[]);
    const now = change.after < 0 ? null : (this.after.rows[change.after] as string[]);
    const changed = change.cells.length ? new Set(change.cells) : null;
    return {
      type: change.type,
      lineBefore: old && (this.before.lines[change.before] as number),
      lineAfter: now && (this.after.lines[change.after] as number),
      cells: columns.map((i) => {
        const { a, b } = this.places[i] as { a: number; b: number };
        const was = old?.[a] ?? "";
        // A row in both files shows the new value, and the old one for a column that only the old file has.
        if (!now || b < 0) return { text: was };
        const text = now[b] ?? "";
        return changed?.has((this.columns[i] as ResultColumn).name) ? { text, before: was } : { text };
      }),
    };
  }

  rows(type: RowChangeType | "all", from: number, to: number, columns: readonly number[]): ResultRow[] {
    return this.of(type).slice(from, to).map((change) => this.row(change, columns));
  }

  /** The rows of a CSV file: what happened, both line numbers, and every column. One that changed has its old value next to it. */
  *file(type: RowChangeType | "all"): Generator<string[]> {
    const all = this.columns.map((_, i) => i);
    yield ["Change", "Line in old file", "Line in new file", ...this.columns.flatMap(({ name, changes }) => (changes ? [name, `${name} (old)`] : [name]))];
    for (const change of this.of(type)) {
      const { lineBefore, lineAfter, cells } = this.row(change, all);
      yield [CHANGE_NAMES[change.type], String(lineBefore ?? ""), String(lineAfter ?? ""), ...cells.flatMap((cell, i) => ((this.columns[i] as ResultColumn).changes ? [cell.text, cell.before ?? ""] : [cell.text]))];
    }
  }
}
