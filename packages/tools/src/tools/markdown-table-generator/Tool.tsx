"use client";

import { useState, type ClipboardEvent } from "react";
import { Columns3, Eraser, FileInput, Rows3, X } from "lucide-react";
import { Alert, Button, CopyButton, DownloadButton, Input, Panel, Select, Textarea, Toggle, useShareableState } from "@toolwright/ui";
import { emptyGrid, formatMarkdownTable, parseMarkdownTable, parsePastedCells, TABLE_LIMITS, type ColumnAlign, type TableGrid } from "@toolwright/core/markdown-table";

const START: TableGrid = {
  header: ["Feature", "Free", "Team"],
  rows: [["Users", "1", "25"], ["Storage", "5 GB", "1 TB"], ["Support", "Community", "Email"]],
  align: ["none", "center", "center"],
};

export default function Tool() {
  const { state, setState } = useShareableState({ grid: START, pad: true });
  const { grid } = state;
  const [importing, setImporting] = useState(false);
  const [source, setSource] = useState("");
  const [error, setError] = useState<string | null>(null);
  const columns = grid.header.length;
  const markdown = formatMarkdownTable(grid, { pad: state.pad });

  const update = (change: (grid: TableGrid) => TableGrid) => setState((s) => ({ ...s, grid: change(s.grid) }));
  const setCell = (row: number, column: number, value: string) =>
    update((g) => (row < 0 ? { ...g, header: g.header.map((h, c) => (c === column ? value : h)) } : { ...g, rows: g.rows.map((r, i) => (i === row ? r.map((v, c) => (c === column ? value : v)) : r)) }));
  const addRow = () => update((g) => (g.rows.length >= TABLE_LIMITS.rows ? g : { ...g, rows: [...g.rows, Array<string>(g.header.length).fill("")] }));
  const addColumn = () =>
    update((g) => (g.header.length >= TABLE_LIMITS.columns ? g : { header: [...g.header, `Column ${g.header.length + 1}`], rows: g.rows.map((r) => [...r, ""]), align: [...g.align, "none"] }));
  const removeRow = (row: number) => update((g) => ({ ...g, rows: g.rows.filter((_, i) => i !== row) }));
  const removeColumn = (column: number) =>
    update((g) => (g.header.length <= 1 ? g : { header: g.header.filter((_, c) => c !== column), rows: g.rows.map((r) => r.filter((_, c) => c !== column)), align: g.align.filter((_, c) => c !== column) }));
  const setAlign = (column: number, align: ColumnAlign) => update((g) => ({ ...g, align: g.align.map((a, c) => (c === column ? align : a)) }));

  /** Cells copied from a spreadsheet fill the grid from the cell pasted into, growing it as needed. */
  function paste(event: ClipboardEvent<HTMLInputElement>, row: number, column: number) {
    const cells = parsePastedCells(event.clipboardData.getData("text/plain"));
    if (!cells) return;
    event.preventDefault();
    update((g) => {
      const width = Math.min(TABLE_LIMITS.columns, Math.max(g.header.length, column + Math.max(...cells.map((r) => r.length))));
      const header = Array.from({ length: width }, (_, c) => g.header[c] ?? `Column ${c + 1}`);
      const align = Array.from({ length: width }, (_, c) => g.align[c] ?? "none");
      const height = Math.min(TABLE_LIMITS.rows, Math.max(g.rows.length, row + cells.length));
      const rows = Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => g.rows[r]?.[c] ?? ""));
      cells.forEach((line, i) =>
        line.forEach((value, j) => {
          const r = row + i, c = column + j;
          if (c >= width) return;
          if (r < 0) header[c] = value.trim();
          else if (r < height) rows[r]![c] = value.trim();
        }),
      );
      return { header, rows, align };
    });
  }

  function load() {
    try {
      setState((s) => ({ ...s, grid: parseMarkdownTable(source) }));
      setImporting(false);
      setSource("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The table could not be read.");
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={addRow} disabled={grid.rows.length >= TABLE_LIMITS.rows}>
          <Rows3 /> Add row
        </Button>
        <Button size="sm" variant="outline" onClick={addColumn} disabled={columns >= TABLE_LIMITS.columns}>
          <Columns3 /> Add column
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setImporting((open) => !open)} aria-expanded={importing}>
          <FileInput /> Edit an existing table
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setState((s) => ({ ...s, grid: emptyGrid() }))}>
          <Eraser /> Start empty
        </Button>
      </div>

      {importing ? (
        <Panel title="Paste a Markdown table">
          <Textarea aria-label="Markdown table to edit" rows={6} value={source} onChange={(e) => setSource(e.target.value)} placeholder={"| Name | Value |\n| --- | --- |\n| a | 1 |"} />
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="primary" disabled={!source.trim()} onClick={load}>
              Load table
            </Button>
            {error ? <Alert tone="error">{error}</Alert> : null}
          </div>
        </Panel>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border bg-card p-3">
        <table className="border-separate border-spacing-1">
          <thead>
            <tr>
              {grid.header.map((_, c) => (
                <th key={c} scope="col" className="min-w-36 align-bottom font-normal">
                  <div className="flex items-center gap-1">
                    <Select aria-label={`Alignment of column ${c + 1}`} className="text-[13px]" value={grid.align[c] ?? "none"} onChange={(e) => setAlign(c, e.target.value as ColumnAlign)}>
                      <option value="none">Default</option>
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </Select>
                    <Button size="icon" variant="ghost" className="tap-area size-8 shrink-0" aria-label={`Remove column ${c + 1}`} disabled={columns <= 1} onClick={() => removeColumn(c)}>
                      <X />
                    </Button>
                  </div>
                </th>
              ))}
              <td />
            </tr>
            <tr>
              {grid.header.map((value, c) => (
                <th key={c} scope="col" className="font-normal">
                  <Input aria-label={`Header of column ${c + 1}`} className="font-semibold" value={value} onChange={(e) => setCell(-1, c, e.target.value)} onPaste={(e) => paste(e, -1, c)} />
                </th>
              ))}
              <td />
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((row, r) => (
              <tr key={r}>
                {grid.header.map((_, c) => (
                  <td key={c}>
                    <Input aria-label={`Row ${r + 1}, column ${c + 1}`} value={row[c] ?? ""} onChange={(e) => setCell(r, c, e.target.value)} onPaste={(e) => paste(e, r, c)} />
                  </td>
                ))}
                <td>
                  <Button size="icon" variant="ghost" className="tap-area size-8" aria-label={`Remove row ${r + 1}`} onClick={() => removeRow(r)}>
                    <X />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">Tip: copy cells in Excel or Google Sheets and paste them into any cell to fill the grid from there.</p>

      <Panel
        title="Markdown"
        actions={
          <>
            <CopyButton text={markdown} label="Copy Markdown" />
            <DownloadButton data={markdown} filename="table.md" mime="text/markdown" label="Download .md" />
          </>
        }
      >
        <Textarea aria-label="Markdown table" readOnly rows={Math.min(18, grid.rows.length + 3)} value={markdown} />
        <Toggle
          label="Line up the columns"
          hint="Pads cells with spaces so the table reads well as plain text. Turn off for the shortest table, for example to paste into an AI chat."
          checked={state.pad}
          onCheckedChange={(pad) => setState((s) => ({ ...s, pad }))}
        />
      </Panel>
    </div>
  );
}
