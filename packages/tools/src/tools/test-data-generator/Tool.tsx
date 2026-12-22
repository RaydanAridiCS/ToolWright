"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dices, Download, Plus } from "lucide-react";
import { Alert, Button, CopyButton, Field, Input, LiveRegion, Panel, ScrollArea, SegmentedControl, Select, Textarea, downloadBlob, formatFileSize, useShareableState } from "@toolwright/ui";
import { randomString } from "@toolwright/core/ids";
import {
  TEST_DATA_DIALECTS,
  TEST_DATA_LIMITS,
  columnProblems,
  guessColumns,
  safeColumns,
  testDataParts,
  type DataColumn,
  type SqlDialect,
  type TestDataFormat,
  type TestDataOptions,
} from "@toolwright/core/test-data";
import { errorMessage, formatInt, pluralize } from "../../shared/format";
import { ColumnRow } from "./ColumnRow";

const FORMATS: { value: TestDataFormat; label: string }[] = [
  { value: "json", label: "JSON" },
  { value: "csv", label: "CSV" },
  { value: "sql", label: "SQL" },
];
const MIME: Record<TestDataFormat, string> = { json: "application/json", csv: "text/csv;charset=utf-8", sql: "application/sql" };

const COLUMNS: DataColumn[] = [
  { name: "id", type: "row" },
  { name: "name", type: "name", part: "full" },
  { name: "email", type: "email" },
  { name: "phone", type: "phone", empty: 20 },
  { name: "created_at", type: "date", part: "time" },
  { name: "total", type: "number", from: "5", to: "250", decimals: 2 },
  { name: "status", type: "choice", choices: ["open", "paid", "cancelled"] },
];
const INITIAL = { columns: COLUMNS, seed: "toolwright", rows: "100", format: "json" as TestDataFormat, dialect: "postgresql" as SqlDialect, table: "customers" };
const PREVIEW_ROWS = 10;
/** So much can be copied. A larger file is for downloading. */
const COPY_ROWS = 1000;

/** Makes the whole file in short steps, so that the page answers in between. */
async function makeFile(options: TestDataOptions, signal: AbortSignal): Promise<Blob | null> {
  const pieces: string[] = [];
  let since = performance.now();
  for (const piece of testDataParts(options)) {
    pieces.push(piece);
    if (performance.now() - since < 12) continue;
    await new Promise((resolve) => setTimeout(resolve));
    if (signal.aborted) return null;
    since = performance.now();
  }
  return new Blob(pieces, { type: MIME[options.format] });
}

export default function Tool() {
  const { state, setState } = useShareableState(INITIAL);
  const set = (patch: Partial<typeof INITIAL>) => setState((old) => ({ ...old, ...patch }));
  const [sample, setSample] = useState("");
  const [guessed, setGuessed] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  // The address may have been written by anyone.
  const columns = useMemo(() => safeColumns(state.columns), [state.columns]);
  const seed = String(state.seed).slice(0, 60);
  const format = FORMATS.some(({ value }) => value === state.format) ? state.format : "json";
  const dialect = TEST_DATA_DIALECTS.some(({ value }) => value === state.dialect) ? state.dialect : "postgresql";
  const table = String(state.table).slice(0, 120);
  const rows = /^\d+$/.test(String(state.rows).trim()) ? Number(state.rows) : 0;
  const rowsError = rows >= 1 && rows <= TEST_DATA_LIMITS.rows ? null : `The number of rows must be from 1 to ${formatInt(TEST_DATA_LIMITS.rows)}.`;
  const problems = useMemo(() => columnProblems(columns), [columns]);
  const ready = columns.length > 0 && !problems.length && !rowsError;

  const preview = useMemo(() => (ready ? [...testDataParts({ columns, seed, rows: Math.min(rows, PREVIEW_ROWS), format, dialect, table })].join("") : ""), [ready, columns, seed, rows, format, dialect, table]);
  const setColumns = (change: (old: DataColumn[]) => DataColumn[]) => {
    setDone(null);
    setState((old) => ({ ...old, columns: change(safeColumns(old.columns)) }));
  };

  async function download() {
    running.current?.abort();
    const run = new AbortController();
    running.current = run;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const blob = await makeFile({ columns, seed, rows, format, dialect, table }, run.signal);
      if (!blob || run.signal.aborted) return;
      downloadBlob(blob, `test-data.${format}`);
      setDone(`${pluralize(rows, "row")} saved as test-data.${format} (${formatFileSize(blob.size)}).`);
    } catch (err) {
      if (!run.signal.aborted) setError(errorMessage(err, "The file could not be made."));
    } finally {
      if (running.current === run) setBusy(false);
    }
  }
  function guess() {
    const found = guessColumns(sample);
    if (!found.ok) return setGuessed({ ok: false, text: found.error });
    setColumns(() => found.columns);
    if (found.table) set({ table: found.table });
    setGuessed({ ok: true, text: `${pluralize(found.columns.length, "column")} found. Look them over, because the types are guessed from names and values.` });
  }

  return (
    <div className="flex flex-col gap-6">
      <Panel
        title="Columns"
        actions={
          <Button size="sm" variant="ghost" onClick={() => setState(INITIAL)}>
            Reset
          </Button>
        }
      >
        <ol data-testid="columns" className="border-t border-border">
          {columns.map((column, i) => (
            <ColumnRow
              key={i}
              column={column}
              index={i}
              count={columns.length}
              problems={problems.filter((problem) => problem.column === i).map(({ text }) => text)}
              onChange={(next) => setColumns((old) => old.map((other, at) => (at === i ? next : other)))}
              onMove={(to) =>
                setColumns((old) => {
                  const next = [...old];
                  next.splice(to, 0, ...next.splice(i, 1));
                  return next;
                })
              }
              onRemove={() => setColumns((old) => old.filter((_, at) => at !== i))}
            />
          ))}
        </ol>
        {columns.length ? null : <p className="text-sm">There is no column yet.</p>}
        <div>
          <Button variant="outline" disabled={columns.length >= TEST_DATA_LIMITS.columns} onClick={() => setColumns((old) => [...old, { name: `column_${old.length + 1}`, type: "text", words: 6 }])}>
            <Plus /> Add a column
          </Button>
        </div>
      </Panel>

      <details className="border border-border bg-card px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold">Start from a JSON sample or a CREATE TABLE statement</summary>
        <div className="mt-3 flex flex-col gap-3">
          <Textarea aria-label="JSON sample or CREATE TABLE statement" rows={6} value={sample} onChange={(e) => setSample(e.target.value)} placeholder={'CREATE TABLE users (id serial PRIMARY KEY, email varchar(80), created_at timestamp)\n\nor\n\n[{ "id": 1, "email": "ann@example.com" }]'} />
          <div>
            <Button variant="outline" disabled={!sample.trim()} onClick={guess}>
              Guess the columns
            </Button>
          </div>
          {guessed ? <Alert tone={guessed.ok ? "success" : "error"}>{guessed.text}</Alert> : null}
          <p className="text-xs text-muted-foreground">This replaces the columns above. The sample stays out of the link. Only names, ranges, and short values that repeat, such as open and paid, are taken over.</p>
        </div>
      </details>

      <Panel title="File">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Rows" className="w-32">
            {(id) => <Input id={id} inputMode="numeric" value={String(state.rows)} aria-invalid={rowsError ? true : undefined} onChange={(e) => set({ rows: e.target.value.slice(0, 9) })} />}
          </Field>
          <Field label="Seed" className="w-48">
            {(id) => <Input id={id} mono value={seed} maxLength={60} spellCheck={false} autoComplete="off" onChange={(e) => set({ seed: e.target.value })} />}
          </Field>
          <Button variant="outline" onClick={() => set({ seed: randomString(10, "abcdefghijkmnpqrstuvwxyz23456789") })}>
            <Dices /> New seed
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">The same columns with the same seed give the same rows again, also for someone who opens your link.</p>
        {rowsError ? <Alert tone="error">{rowsError}</Alert> : null}
        <SegmentedControl label="Format" value={format} options={FORMATS} onValueChange={(value) => set({ format: value })} />
        {format === "sql" ? (
          <div className="flex flex-wrap gap-4">
            <Field label="Database" className="w-52">
              {(id) => (
                <Select id={id} value={dialect} onChange={(e) => set({ dialect: e.target.value as SqlDialect })}>
                  {TEST_DATA_DIALECTS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Table" className="w-52" hint="A dot separates a schema.">
              {(id) => <Input id={id} mono value={table} maxLength={120} spellCheck={false} autoComplete="off" onChange={(e) => set({ table: e.target.value })} />}
            </Field>
          </div>
        ) : null}

        {ready ? (
          <>
            <ScrollArea label="Preview" className="max-h-96 border border-border bg-card">
              <pre data-testid="preview" className="p-4 font-mono text-xs leading-5">
                {preview}
              </pre>
            </ScrollArea>
            {rows > PREVIEW_ROWS ? <p className="text-xs text-muted-foreground">The first {PREVIEW_ROWS} rows.</p> : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" disabled={busy} onClick={() => void download()}>
                <Download /> {busy ? "Making the file" : `Download ${pluralize(rows, "row")}`}
              </Button>
              {rows <= COPY_ROWS ? <CopyAll options={{ columns, seed, rows, format, dialect, table }} /> : null}
            </div>
          </>
        ) : (
          <p className="text-sm">{columns.length ? "Change what is marked above, and the preview appears here." : "Add a column first."}</p>
        )}
        {done ? <LiveRegion className="text-sm">{done}</LiveRegion> : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
      </Panel>
    </div>
  );
}

function CopyAll({ options }: { options: TestDataOptions }) {
  const { columns, seed, rows, format, dialect, table } = options;
  const text = useMemo(() => [...testDataParts({ columns, seed, rows, format, dialect, table })].join(""), [columns, seed, rows, format, dialect, table]);
  return <CopyButton text={text} label="Copy all" />;
}
