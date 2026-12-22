"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollArea, cn } from "@toolwright/ui";
import { formatInt } from "./format";

export interface DataTableColumn {
  key: string;
  header: ReactNode;
  /** In pixels. */
  width: number;
  sort?: "ascending" | "descending" | "none";
}

export interface DataTableProps<T> {
  /** Accessible name of the scrolling region and of the table. */
  label: string;
  columns: readonly DataTableColumn[];
  rowCount: number;
  /** Names the rows and their order. When it changes, the table goes back to the top. */
  rowsKey: string | number;
  /** Names the columns that load answers with. When this or rowsKey changes, the rows are fetched again. */
  cellsKey?: string;
  /** Fetches rows, first included, last not. */
  load: (from: number, to: number) => Promise<readonly T[]>;
  /** One node for each column. The first one names the row. */
  cells: (row: T, index: number) => readonly ReactNode[];
  selected?: number | null;
  className?: string;
}

const ROW = 40;
const HEAD = 40;
const BLOCK = 100;
const KEEP_BLOCKS = 30;
/** Browsers stop drawing a box somewhere above 17 million pixels. A longer table scrolls faster than the bar moves. */
const MOST_PIXELS = 12_000_000;

/** Which rows to draw for a scroll position, and how far down to draw them. */
export function visibleRows(rowCount: number, scrollTop: number, viewHeight: number) {
  const full = rowCount * ROW;
  const height = Math.min(full, MOST_PIXELS);
  const most = Math.max(0, height - viewHeight);
  const top = Math.max(0, Math.min(scrollTop, most));
  const scale = most > 0 ? (full - viewHeight) / most : 1;
  const offset = top * Math.max(1, scale);
  const from = Math.max(0, Math.floor(offset / ROW) - 5);
  const to = Math.min(rowCount, Math.ceil((offset + viewHeight) / ROW) + 5);
  const before = Math.max(0, Math.min(top - (offset - from * ROW), height - (to - from) * ROW));
  return { from, to, before, after: Math.max(0, height - before - (to - from) * ROW) };
}

/**
 * A table for any number of rows. Only the rows on screen are in the page, and they are fetched when they come into view,
 * so the rows can stay in a worker. The region takes the focus and scrolls with the keyboard, and screen readers hear the
 * real row numbers. Every row is one line high: show a whole value next to the table.
 */
export function DataTable<T>({ label, columns, rowCount, rowsKey, cellsKey = "", load, cells, selected, className }: DataTableProps<T>) {
  const [scroll, setScroll] = useState({ top: 0, height: 480 });
  const version = `${rowsKey} ${cellsKey}`;
  const [loaded, setLoaded] = useState<{ version: string; blocks: ReadonlyMap<number, readonly T[]> }>({ version, blocks: new Map() });
  // Rows of an earlier version are never drawn.
  const blocks = useMemo(() => (loaded.version === version ? loaded.blocks : new Map<number, readonly T[]>()), [loaded, version]);
  const asked = useRef(new Set<string>());
  const table = useRef<HTMLTableElement>(null);
  const { from, to, before, after } = visibleRows(rowCount, scroll.top, scroll.height);
  const first = Math.floor(from / BLOCK);
  const last = Math.floor(Math.max(from, to - 1) / BLOCK);
  const loadRef = useRef(load);
  const current = useRef(version);
  useEffect(() => {
    loadRef.current = load;
    current.current = version;
  });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // The table stays in the page when its rows change, so that a button in its header keeps the focus.
  useEffect(() => {
    const area = table.current?.parentElement;
    if (area) area.scrollTop = 0;
  }, [rowsKey]);

  useEffect(() => {
    if (!rowCount) return;
    for (let block = first; block <= last; block++) {
      const name = `${version} ${block}`;
      if (blocks.has(block) || asked.current.has(name)) continue;
      asked.current.add(name);
      loadRef.current(block * BLOCK, Math.min(rowCount, (block + 1) * BLOCK)).then(
        (rows) => {
          asked.current.delete(name);
          if (!alive.current || current.current !== version) return;
          setLoaded((old) => {
            const next = new Map(old.version === version ? old.blocks : undefined).set(block, rows);
            for (const key of next.keys()) if (next.size > KEEP_BLOCKS && Math.abs(key - block) > 3) next.delete(key);
            return { version, blocks: next };
          });
        },
        () => asked.current.delete(name),
      );
    }
  }, [first, last, blocks, rowCount, version]);

  const width = useMemo(() => columns.reduce((sum, c) => sum + c.width, 0), [columns]);

  return (
    <ScrollArea
      label={label}
      // Relative, so that text for screen readers inside a cell stays in this box and does not widen the page.
      className={cn("relative max-h-[30rem] border border-border bg-card", className)}
      onScroll={(e) => {
        const { scrollTop, clientHeight } = e.currentTarget;
        setScroll((old) => (Math.abs(old.top - scrollTop) < 1 && old.height === clientHeight ? old : { top: scrollTop, height: clientHeight }));
      }}
    >
      <table ref={table} aria-label={label} aria-rowcount={rowCount + 1} className="table-fixed border-collapse text-left text-[13px]" style={{ width, minWidth: "100%" }}>
        <colgroup>
          {columns.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]">
          <tr aria-rowindex={1} style={{ height: HEAD }}>
            {columns.map((c) => (
              <th key={c.key} scope="col" aria-sort={c.sort} className="overflow-hidden px-3 text-xs font-semibold text-ellipsis whitespace-nowrap">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {before > 0 ? <tr aria-hidden="true" style={{ height: before }} /> : null}
          {Array.from({ length: to - from }, (_, i) => {
            const index = from + i;
            const row = blocks.get(Math.floor(index / BLOCK))?.[index % BLOCK];
            const content = row === undefined ? null : cells(row, index);
            return (
              <tr key={index} aria-rowindex={index + 2} aria-current={selected === index || undefined} style={{ height: ROW }} className={cn("border-b border-border/50", selected === index && "bg-muted")}>
                {content
                  ? content.map((cell, c) => {
                      const Cell = c === 0 ? "th" : "td";
                      return (
                        <Cell key={columns[c]?.key} scope={c === 0 ? "row" : undefined} dir={c === 0 ? undefined : "auto"} className="overflow-hidden px-3 font-normal text-ellipsis whitespace-pre">
                          {cell}
                        </Cell>
                      );
                    })
                  : columns.map((c, at) => (
                      <td key={c.key} className="px-3 text-muted-foreground">
                        {at === 0 ? <span aria-label={`Row ${formatInt(index + 1)} is loading`}>…</span> : null}
                      </td>
                    ))}
              </tr>
            );
          })}
          {after > 0 ? <tr aria-hidden="true" style={{ height: after }} /> : null}
        </tbody>
      </table>
    </ScrollArea>
  );
}

/** A width that fits the name and the first values, within limits. */
export function columnWidth(name: string, samples: readonly string[], extra = 0): number {
  const longest = samples.reduce((most, text) => Math.max(most, Math.min(text.length, 60)), Math.min(name.length, 40) + 1);
  return Math.round(Math.max(72, Math.min(320, longest * 7.6 + 26 + extra)));
}

/** A value on one line: line breaks become a sign, so that they are seen and do not cut the text off. */
export const oneLine = (text: string) => (text.length > 300 ? `${text.slice(0, 300)}…` : text).replace(/\r\n|\r|\n/g, " ↵ ");
