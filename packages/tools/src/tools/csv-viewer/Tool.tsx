"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Plus, Sparkles, Undo2, X } from "lucide-react";
import { Alert, Button, Field, Input, LiveRegion, Panel, Select, Toggle, baseName, downloadBlob } from "@toolwright/ui";
import { isFilterReady, type CleanStep, type ColumnFacts, type ColumnFilter, type FilterTest, type StepResult } from "@toolwright/core/csv-clean";
import { SEPARATORS, type Separator } from "@toolwright/core/csv-table";
import { ColumnPicker } from "../../shared/column-picker";
import type { CsvInfo } from "../../shared/csv-info";
import { CsvInput, type CsvGiven } from "../../shared/csv-input";
import type { CsvReadOptions } from "../../shared/csv-source";
import { CsvViewSession, type CleanSummary, type ViewRow } from "../../shared/csv-view-client";
import { DataTable, columnWidth, oneLine } from "../../shared/data-table";
import { errorMessage, formatInt, pluralize } from "../../shared/format";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { RowDetails, wholeText } from "../../shared/row-details";
import { useTextHandoff } from "../../shared/use-text-handoff";

const MAX_MB = 100;
/** More columns than this are in the download, but not in the table. */
const MOST_SHOWN = 60;

const SAMPLE = `id,name,city,joined,notes,score
007,Ada Lovelace, London ,2024-03-09,,91.5
012,Linus Torvalds,Portland,2023-11-20,,88
015,Grace Hopper,New York,2024-01-02,,104
007,Ada Lovelace,London,2024-03-09,,91.5
,,,,,
021,Alan Turing,London,2022-06-23,,9
030,Katherine Johnson,Hampton,2025-08-26`;

const TESTS: { value: FilterTest; label: string }[] = [
  { value: "contains", label: "contains" },
  { value: "lacks", label: "does not contain" },
  { value: "is", label: "is" },
  { value: "is-not", label: "is not" },
  { value: "more", label: "is more than" },
  { value: "less", label: "is less than" },
  { value: "empty", label: "is empty" },
  { value: "filled", label: "is not empty" },
];

const NOTHING: Record<CleanStep["type"], string> = {
  trim: "No value has spaces at its start or end.",
  "empty-rows": "There are no empty rows.",
  "empty-columns": "There are no empty columns.",
  duplicates: "There are no duplicate rows.",
};

function describeStep(step: CleanStep, result: StepResult | undefined, names: readonly string[]): string {
  const rows = result?.rows ?? 0;
  if (step.type === "trim") return `Spaces taken off in ${pluralize(rows, "row")}`;
  if (step.type === "empty-rows") return `${pluralize(rows, "empty row")} removed`;
  if (step.type === "empty-columns") {
    const removed = result?.columns ?? [];
    return `${pluralize(removed.length, "empty column")} removed${removed.length ? `: ${removed.slice(0, 8).map((c) => names[c]).join(", ")}${removed.length > 8 ? " and more" : ""}` : ""}`;
  }
  return `${pluralize(rows, "duplicate row")} removed, compared by ${step.columns.length ? step.columns.map((c) => names[c]).join(" + ") : "the whole row"}`;
}

type Sort = { column: number; descending: boolean } | null;
interface OpenFile {
  source: CsvGiven | null;
  options: CsvReadOptions;
  info: CsvInfo | null;
  error: string | null;
}

export default function Tool() {
  const [file, setFile] = useState<OpenFile>({ source: null, options: {}, info: null, error: null });
  const [steps, setSteps] = useState<CleanStep[]>([]);
  const [cleaned, setCleaned] = useState<CleanSummary | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [duplicatesBy, setDuplicatesBy] = useState<string[]>([]);
  /** Every column of the file, in the order in which it is shown. */
  const [order, setOrder] = useState<number[]>([]);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const [widths, setWidths] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<(ColumnFilter & { id: number })[]>([]);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [sort, setSort] = useState<Sort>(null);
  const [view, setView] = useState<{ rows: number; run: number } | null>(null);
  const [facts, setFacts] = useState<{ run: number; of: ReadonlyMap<number, ColumnFacts> }>({ run: 0, of: new Map() });
  const [selected, setSelected] = useState<{ index: number; row: ViewRow } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [separator, setSeparator] = useState<Separator | null>(null);
  const [mark, setMark] = useState(true);
  const [busy, setBusy] = useState(false);
  const session = useRef<CsvViewSession | null>(null);
  const reads = useRef(0);
  const run = useRef(0);
  const nextFilter = useRef(1);
  const focusNext = useRef<string | null>(null);
  const prefix = useId();

  const worker = () => (session.current ??= new CsvViewSession());
  useEffect(
    () => () => {
      session.current?.close();
      session.current = null;
    },
    [],
  );

  async function read(source: CsvGiven | null, options: CsvReadOptions, again: boolean) {
    const mine = ++reads.current;
    run.current++;
    setCleaned(null);
    setView(null);
    setSteps([]);
    setNote(null);
    setDuplicatesBy([]);
    setSelected(null);
    setFilters([]);
    setSort(null);
    setOnlyProblems(false);
    setHidden(new Set());
    setError(null);
    setFile((old) => ({ source, options, info: again ? old.info : null, error: null }));
    if (!source) return;
    // Pasted text is read when the typing stops.
    if (source.kind === "text" && !again) await new Promise((done) => setTimeout(done, 250));
    if (reads.current !== mine) return;
    try {
      const info = await worker().read(again ? null : source.kind === "file" ? source.file : source.text, options);
      const all = info.columns.map((_, i) => i);
      const first = await worker().rows(0, 60, all);
      if (reads.current !== mine) return;
      setWidths(info.columns.map((name, i) => columnWidth(name, first.map((r) => r.cells[i] ?? ""), 22)));
      setOrder(all);
      setSearch("");
      setFile((old) => ({ ...old, info }));
      setCleaned({ columns: all, rows: info.rows, results: [] });
    } catch (err) {
      if (reads.current === mine) setFile((old) => ({ ...old, info: null, error: errorMessage(err, "This file could not be read.") }));
    }
  }

  useIncomingFileHandoff((files) => files[0] && void read({ kind: "file", file: files[0] }, {}, false), { maxMB: MAX_MB, onReject: (error) => setFile((f) => ({ ...f, error })) });
  const carried = useTextHandoff("csv-viewer");
  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  });
  useEffect(() => {
    if (carried) void readRef.current({ kind: "text", text: carried.text }, {}, false);
  }, [carried]);

  const info = file.info;
  const names = info?.columns ?? [];
  const left = useMemo(() => {
    const still = new Set(cleaned?.columns);
    return order.filter((c) => still.has(c));
  }, [order, cleaned]);
  const visible = useMemo(() => left.filter((c) => !hidden.has(c)), [left, hidden]);
  const shown = visible.slice(0, MOST_SHOWN);
  const searchIn = [...visible].sort((a, b) => a - b).join(",");

  // The rows to show. A search waits until the typing stops.
  const ready = filters.filter((f) => isFilterReady(f) && left.includes(f.column));
  const wanted = JSON.stringify({ search, searchIn: search.trim() ? searchIn : "", filters: ready.map(({ column, test, value }) => ({ column, test, value })), sort: sort && left.includes(sort.column) ? sort : null, onlyProblems });
  useEffect(() => {
    if (!cleaned) return;
    const mine = ++run.current;
    const { searchIn: list, ...query } = JSON.parse(wanted) as { search: string; searchIn: string; filters: ColumnFilter[]; sort: Sort; onlyProblems: boolean };
    const timer = setTimeout(
      () => {
        worker()
          .view({ ...query, searchIn: list ? list.split(",").map(Number) : [] })
          .then(
            (rows) => {
              if (run.current !== mine) return;
              setView({ rows, run: mine });
              setSelected(null);
              setError(null);
            },
            (err: unknown) => {
              if (run.current === mine) setError(errorMessage(err, "The rows could not be shown."));
            },
          );
      },
      query.search || query.filters.length ? 200 : 0,
    );
    return () => clearTimeout(timer);
  }, [cleaned, wanted]);

  // Facts about the columns, one after another, so that rows which come into view do not have to wait for all of them.
  const viewRun = view?.run ?? 0;
  const factColumns = cleaned?.columns;
  useEffect(() => {
    if (!viewRun || !factColumns) return;
    let gone = false;
    void (async () => {
      const found = new Map<number, ColumnFacts>();
      let told = performance.now();
      for (const column of factColumns) {
        const one = await worker()
          .facts(column)
          .catch(() => null);
        if (gone || !one) return;
        found.set(column, one);
        if (performance.now() - told > 200) {
          told = performance.now();
          setFacts({ run: viewRun, of: new Map(found) });
        }
      }
      setFacts({ run: viewRun, of: found });
    })();
    return () => {
      gone = true;
    };
  }, [viewRun, factColumns]);

  // A column that moves takes the focus with it.
  useEffect(() => {
    if (!focusNext.current) return;
    const [up, down] = ["up", "down"].map((way) => document.getElementById(`${prefix}${way}${focusNext.current!.slice(1)}`) as HTMLButtonElement | null);
    const first = focusNext.current[0] === "u" ? up : down;
    (first?.disabled ? (first === up ? down : up) : first)?.focus();
    focusNext.current = null;
  }, [order, prefix]);

  async function clean(next: CleanStep[], added: boolean) {
    const mine = ++run.current;
    setBusy(true);
    setNote(null);
    try {
      const summary = await worker().clean(next);
      if (run.current !== mine) return;
      const last = summary.results.at(-1);
      const nothing = added && last !== undefined && !last.rows && !last.columns.length;
      if (nothing) setNote(NOTHING[last.type]);
      else setSteps(next);
      setCleaned(nothing ? { ...summary, results: summary.results.slice(0, -1) } : summary);
    } catch (err) {
      setError(errorMessage(err, "The clean-up could not be done."));
    } finally {
      setBusy(false);
    }
  }

  function move(column: number, by: -1 | 1) {
    const at = left.indexOf(column);
    const other = left[at + by];
    if (other === undefined) return;
    focusNext.current = `${by === -1 ? "u" : "d"}${column}`;
    setOrder((old) => old.map((c) => (c === column ? other : c === other ? column : c)));
  }

  async function open(index: number) {
    const mine = run.current;
    const [row] = await worker().rows(index, index + 1, left);
    if (row && run.current === mine) setSelected({ index, row });
  }

  const output = separator ?? info?.separator ?? ",";
  async function save() {
    setBusy(true);
    try {
      const name = file.source?.kind === "file" ? baseName(file.source.file.name) : "table";
      downloadBlob(await worker().file(visible, output, mark), `${name}-clean.${output === "\t" ? "tsv" : "csv"}`);
    } catch (err) {
      setError(errorMessage(err, "The file could not be written."));
    } finally {
      setBusy(false);
    }
  }

  const cycle = (column: number) => setSort((old) => (old?.column !== column ? { column, descending: false } : old.descending ? null : { column, descending: true }));
  const show = (column: number, on: boolean) =>
    setHidden((old) => {
      const next = new Set(old);
      if (on) next.delete(column);
      else next.add(column);
      return next;
    });
  const nameList = left.map((c) => names[c] as string);
  const digits = formatInt((info?.rows ?? 0) + 1).length;

  return (
    <div className="flex flex-col gap-6">
      <CsvInput
        title="File"
        maxSizeMB={MAX_MB}
        {...file}
        onSource={(source) => {
          setSeparator(null);
          void read(source, {}, false);
        }}
        onOptions={(options) => void read(file.source, options, true)}
      />
      {file.source ? null : (
        <Button size="sm" variant="outline" className="self-start" onClick={() => void read({ kind: "text", text: SAMPLE }, {}, false)}>
          <Sparkles /> Try a sample file
        </Button>
      )}
      {error ? <Alert tone="error">{error}</Alert> : null}

      {info && cleaned ? (
        <>
          <Panel title="Clean up">
            <div className="grid gap-x-8 gap-y-6 border border-border bg-card p-4 md:grid-cols-2">
              <div className="flex flex-col items-start gap-3">
                <Button variant="outline" disabled={busy} onClick={() => void clean([...steps, { type: "trim" }], true)}>
                  Take off spaces around values
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void clean([...steps, { type: "empty-rows" }], true)}>
                  Remove empty rows
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void clean([...steps, { type: "empty-columns" }], true)}>
                  Remove empty columns
                </Button>
              </div>
              <div className="flex flex-col items-start gap-3">
                <ColumnPicker label="Duplicates have the same" chosen={duplicatesBy.filter((name) => nameList.includes(name))} columns={nameList} none="Whole row. The first one of each is kept." onChange={setDuplicatesBy} />
                <Button variant="outline" disabled={busy} onClick={() => void clean([...steps, { type: "duplicates", columns: duplicatesBy.filter((name) => nameList.includes(name)).map((name) => names.indexOf(name)) }], true)}>
                  Remove duplicate rows
                </Button>
              </div>
            </div>
            <LiveRegion className="text-sm">{note ?? (steps.length ? `${pluralize(cleaned.rows, "row")} and ${pluralize(cleaned.columns.length, "column")} are left.` : "Nothing is changed yet.")}</LiveRegion>
            {steps.length ? (
              <ol aria-label="Clean-up steps" className="border-t border-border">
                {steps.map((step, i) => {
                  const text = describeStep(step, cleaned.results[i], names);
                  return (
                    <li key={i} className="flex items-center justify-between gap-4 border-b border-border py-2 text-sm">
                      <span className="min-w-0 break-words">{text}</span>
                      <Button size="sm" variant="ghost" disabled={busy} aria-label={`Undo: ${text}`} onClick={() => void clean(steps.filter((_, at) => at !== i), false)}>
                        <Undo2 /> Undo
                      </Button>
                    </li>
                  );
                })}
              </ol>
            ) : null}
          </Panel>

          <Panel title="Rows">
            <Field label="Search">{(id) => <Input id={id} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search the shown columns…" className="max-w-md" />}</Field>
            {filters.map((filter, i) => {
              const change = (part: Partial<ColumnFilter>) => setFilters(filters.map((f) => (f.id === filter.id ? { ...f, ...part } : f)));
              return (
                <div key={filter.id} role="group" aria-label={`Filter ${i + 1}`} className="flex flex-wrap items-center gap-2">
                  <Select aria-label={`Filter ${i + 1}, column`} className="w-48" value={filter.column} onChange={(e) => change({ column: Number(e.target.value) })}>
                    {left.map((c) => (
                      <option key={c} value={c}>
                        {names[c]}
                      </option>
                    ))}
                  </Select>
                  <Select aria-label={`Filter ${i + 1}, test`} className="w-44" value={filter.test} onChange={(e) => change({ test: e.target.value as FilterTest })}>
                    {TESTS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                  {filter.test === "empty" || filter.test === "filled" ? null : <Input aria-label={`Filter ${i + 1}, value`} className="w-48" value={filter.value} onChange={(e) => change({ value: e.target.value })} />}
                  <Button variant="ghost" size="icon" className="size-10" aria-label={`Remove filter ${i + 1}`} onClick={() => setFilters(filters.filter((f) => f.id !== filter.id))}>
                    <X />
                  </Button>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <Button size="sm" variant="outline" disabled={!left.length} onClick={() => setFilters([...filters, { id: nextFilter.current++, column: left[0] as number, test: "contains", value: "" }])}>
                <Plus /> Add a filter
              </Button>
              {info.problems.length ? <Toggle label="Only rows with a problem" checked={onlyProblems} onCheckedChange={setOnlyProblems} /> : null}
            </div>
            {view ? (
              <>
                <LiveRegion as="p" className="text-sm font-semibold" data-testid="row-count">
                  {view.rows === cleaned.rows ? pluralize(cleaned.rows, "row") : `${formatInt(view.rows)} of ${pluralize(cleaned.rows, "row")}`}
                </LiveRegion>
                {!shown.length ? (
                  <p className="text-sm text-muted-foreground">Every column is hidden. Turn one on in the list below.</p>
                ) : view.rows ? (
                  <DataTable<ViewRow>
                    rowsKey={view.run}
                    cellsKey={shown.join(",")}
                    label="Rows"
                    rowCount={view.rows}
                    selected={selected?.index ?? null}
                    columns={[
                      { key: "line", header: "Line", width: Math.round(Math.max(digits, 4) * 7.3) + 28 },
                      ...shown.map((c) => {
                        const way = sort?.column !== c ? "none" : sort.descending ? "descending" : "ascending";
                        const Icon = way === "none" ? ArrowUpDown : way === "ascending" ? ArrowUp : ArrowDown;
                        return {
                          key: `c${c}`,
                          width: widths[c] ?? 160,
                          sort: way,
                          header: (
                            <button type="button" title={`Sort by ${names[c]}`} className="tap-tall flex w-full cursor-pointer items-center justify-between gap-2 text-left font-semibold" onClick={() => cycle(c)}>
                              <span className="overflow-hidden text-ellipsis">{names[c]}</span>
                              <Icon aria-hidden className={`size-3.5 shrink-0 ${way === "none" ? "text-muted-foreground" : ""}`} />
                            </button>
                          ),
                        } as const;
                      }),
                    ]}
                    load={(from, to) => worker().rows(from, to, shown)}
                    cells={(row, index) => [
                      <button key="line" type="button" aria-label={`Line ${formatInt(row.line)}, show the whole row`} className="tap-tall cursor-pointer text-left font-mono text-xs underline underline-offset-4" onClick={() => void open(index)}>
                        {formatInt(row.line)}
                      </button>,
                      ...row.cells.map(oneLine),
                    ]}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">No row fits the search and the filters.</p>
                )}
                {view.rows && shown.length ? (
                  <p className="text-sm text-muted-foreground">
                    Press a column name to sort, and a line number to see the whole row.
                    {visible.length > shown.length ? ` You see ${MOST_SHOWN} of ${formatInt(visible.length)} columns. The download has all of them.` : ""}
                  </p>
                ) : null}
                {selected ? <RowDetails title={`Line ${formatInt(selected.row.line)}`} fields={left.map((c, i) => ({ name: names[c] as string, value: wholeText(selected.row.cells[i] ?? "") }))} onClose={() => setSelected(null)} /> : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Opening…</p>
            )}
          </Panel>

          {view && left.length ? (
            <Panel
              title="Columns"
              actions={
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" disabled={visible.length === left.length} onClick={() => setHidden(new Set())}>
                    Show all
                  </Button>
                  <Button size="sm" variant="ghost" disabled={!visible.length} onClick={() => setHidden(new Set(left))}>
                    Hide all
                  </Button>
                </div>
              }
            >
              <DataTable<number>
                rowsKey={left.length}
                label="Columns"
                rowCount={left.length}
                columns={[
                  { key: "name", header: "Show", width: 230 },
                  { key: "move", header: "Move", width: 110 },
                  { key: "filled", header: "With a value", width: 110 },
                  { key: "empty", header: "Empty", width: 90 },
                  { key: "distinct", header: "Different values", width: 130 },
                  { key: "smallest", header: "Smallest", width: 170 },
                  { key: "largest", header: "Largest", width: 170 },
                ]}
                load={(from, to) => Promise.resolve(Array.from({ length: to - from }, (_, i) => from + i))}
                cells={(at) => {
                  const c = left[at] as number;
                  const name = names[c] as string;
                  const fact = facts.run === view.run ? facts.of.get(c) : undefined;
                  return [
                    <Toggle key="name" label={<span className="block overflow-hidden text-ellipsis whitespace-pre">{name}</span>} checked={!hidden.has(c)} onCheckedChange={(on) => show(c, on)} />,
                    <span key="move" className="flex">
                      <Button id={`${prefix}up${c}`} variant="ghost" size="icon" className="size-10" aria-label={`Move ${name} up`} disabled={at === 0} onClick={() => move(c, -1)}>
                        <ArrowUp />
                      </Button>
                      <Button id={`${prefix}down${c}`} variant="ghost" size="icon" className="size-10" aria-label={`Move ${name} down`} disabled={at === left.length - 1} onClick={() => move(c, 1)}>
                        <ArrowDown />
                      </Button>
                    </span>,
                    ...(fact ? [formatInt(fact.filled), formatInt(fact.empty), formatInt(fact.distinct), oneLine(fact.smallest ?? "–"), oneLine(fact.largest ?? "–")] : ["…", "…", "…", "…", "…"]),
                  ];
                }}
              />
              <p className="text-sm text-muted-foreground">The numbers are about the rows above. Smallest and largest are the first and the last value when you sort: numbers by size, then texts by letter.</p>
            </Panel>
          ) : null}

          {view ? (
            <Panel title="Download">
              <div className="flex flex-wrap items-end gap-x-6 gap-y-4 border border-border bg-card p-4">
                <Field label="Separator" className="w-44">
                  {(id) => (
                    <Select id={id} aria-label="Separator of the download" value={output} onChange={(e) => setSeparator(e.target.value as Separator)}>
                      {SEPARATORS.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Toggle className="max-w-sm" label="Mark the file as UTF-8" hint="With it, Excel shows accents and Arabic correctly. Turn it off if another program stumbles over the first field." checked={mark} onCheckedChange={setMark} />
                <Button variant="primary" className="ml-auto" disabled={busy || !visible.length} onClick={() => void save()}>
                  <Download /> Download {pluralize(view.rows, "row")}
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">The file has the rows and columns that are shown, in this order. Every value is written as the text that it is.</p>
            </Panel>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
