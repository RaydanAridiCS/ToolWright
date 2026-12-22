"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Download, Plus, Sparkles, X } from "lucide-react";
import { Alert, Badge, Button, Panel, ResultSlab, SegmentedControl, Select, Stat, StatGrid, Toggle, downloadBlob, type BadgeTone } from "@toolwright/ui";
import type { ResultCell, ResultColumn, ResultRow, RowChangeType } from "@toolwright/core/compare-csv";
import type { ReadCsvOptions } from "@toolwright/core/csv-table";
import { CsvCompareSession, type ChangeFilter, type CompareSummary, type Side } from "../../shared/csv-compare-client";
import type { CsvInfo } from "../../shared/csv-info";
import { CsvInput, type CsvSource } from "../../shared/csv-input";
import { DataTable, columnWidth, oneLine } from "../../shared/data-table";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

const MAX_MB = 50;
/** More columns than this are in the download only. */
const MOST_SHOWN = 60;
/** A wider table starts with the key and the columns that have changes. */
const FEW_COLUMNS = 10;

const SAMPLE: Record<Side, string> = {
  before: "id,name,city,plan\n007,Ada Lovelace,London,basic\n012,Linus Torvalds,Portland,pro\n015,Grace Hopper,New York,pro\n021,Alan Turing,London,basic",
  after: 'name;id;plan;city;since\nGrace Hopper;015;pro;New York;2024\nAda Lovelace;007;pro;"London; UK";2023\nKatherine Johnson;030;basic;Hampton;2026\nLinus Torvalds;012;pro;Portland;2021',
};

const TITLES: Record<Side, string> = { before: "Old file", after: "New file" };
const TYPES: Record<RowChangeType, { sign: string; label: string; stat: string; tone: BadgeTone }> = {
  added: { sign: "+", label: "added", stat: "Added", tone: "success" },
  removed: { sign: "−", label: "removed", stat: "Removed", tone: "danger" },
  changed: { sign: "~", label: "changed", stat: "Changed", tone: "accent" },
  moved: { sign: "↕", label: "moved", stat: "Moved", tone: "neutral" },
  repeated: { sign: "!", label: "repeated key", stat: "Repeated key", tone: "neutral" },
};

interface OpenFile {
  source: CsvSource | null;
  options: ReadCsvOptions;
  info: CsvInfo | null;
  error: string | null;
}
const EMPTY: OpenFile = { source: null, options: {}, info: null, error: null };

/** Picks some of many columns, one select for each. */
function ColumnPicker({ label, chosen, columns, none, onChange }: { label: string; chosen: readonly string[]; columns: readonly string[]; none: string; onChange: (next: string[]) => void }) {
  const free = columns.filter((name) => !chosen.includes(name));
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold">{label}</span>
      {chosen.length === 0 ? <p className="text-sm text-muted-foreground">{none}</p> : null}
      {chosen.map((name, i) => (
        <div key={name} className="flex gap-2">
          <Select aria-label={`${label}, column ${i + 1}`} value={name} onChange={(e) => onChange(chosen.map((c) => (c === name ? e.target.value : c)))}>
            {columns.filter((c) => c === name || free.includes(c)).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Button variant="ghost" size="icon" className="size-10" aria-label={`Remove ${name}`} onClick={() => onChange(chosen.filter((c) => c !== name))}>
            <X />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" className="self-start" disabled={!free.length} onClick={() => onChange([...chosen, free[0] as string])}>
        <Plus /> Add a column
      </Button>
    </div>
  );
}

const lineOf = ({ lineBefore, lineAfter }: ResultRow) =>
  lineBefore !== null && lineAfter !== null ? `Line ${formatInt(lineBefore)} → ${formatInt(lineAfter)}` : lineBefore !== null ? `Old line ${formatInt(lineBefore)}` : `New line ${formatInt(lineAfter ?? 0)}`;

function Value({ cell, whole = false }: { cell: ResultCell; whole?: boolean }): ReactNode {
  const show = whole ? (text: string) => text.replace(/\r\n?/g, "\n") : oneLine;
  if (cell.before === undefined) return show(cell.text);
  return (
    <>
      <del className="text-muted-foreground decoration-danger">{show(cell.before) || <span className="italic">empty</span>}</del>
      <span aria-hidden className="px-1.5 text-muted-foreground">→</span>
      <span className="sr-only"> changed to </span>
      <ins className="font-semibold no-underline">{show(cell.text) || <span className="font-normal italic">empty</span>}</ins>
    </>
  );
}

const headerOf = (column: ResultColumn) => (
  <span title={column.name}>
    {column.name}
    {column.where === "both" ? null : <span className="font-normal text-muted-foreground"> ({column.where === "before" ? "old" : "new"} only)</span>}
  </span>
);

export default function Tool() {
  const [files, setFiles] = useState<Record<Side, OpenFile>>({ before: EMPTY, after: EMPTY });
  // The key belongs to two files. With another file, a new one is suggested before anything is compared.
  const [match, setMatch] = useState<{ keys: string[]; before: CsvInfo; after: CsvInfo } | null>(null);
  const [ignore, setIgnore] = useState<string[]>([]);
  const [same, setSame] = useState({ ignoreCase: false, ignoreSpaces: false, sameNumbers: false, order: false });
  const [outcome, setOutcome] = useState<{ summary: CompareSummary; run: number; widths: number[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ChangeFilter>("all");
  const [showAll, setShowAll] = useState<boolean | null>(null);
  const [selected, setSelected] = useState<{ index: number; row: ResultRow } | null>(null);
  const [saving, setSaving] = useState(false);
  const session = useRef<CsvCompareSession | null>(null);
  const reads = useRef({ before: 0, after: 0 });
  const run = useRef(0);

  const worker = () => (session.current ??= new CsvCompareSession());
  useEffect(
    () => () => {
      session.current?.close();
      session.current = null;
    },
    [],
  );

  const patch = (side: Side, change: Partial<OpenFile>) => setFiles((old) => ({ ...old, [side]: { ...old[side], ...change } }));

  async function read(side: Side, source: CsvSource | null, options: ReadCsvOptions, again: boolean) {
    const mine = ++reads.current[side];
    run.current++;
    setOutcome(null);
    setSelected(null);
    setError(null);
    patch(side, { source, options, error: null, ...(again ? {} : { info: null }) });
    if (!source) return;
    // Pasted text is read when the typing stops.
    if (source.kind === "text" && !again) await new Promise((done) => setTimeout(done, 250));
    if (reads.current[side] !== mine) return;
    try {
      const info = await worker().read(side, again ? null : source.kind === "file" ? source.file : source.text, options);
      if (reads.current[side] === mine) patch(side, { info });
    } catch (err) {
      if (reads.current[side] === mine) patch(side, { info: null, error: errorMessage(err, "This file could not be read.") });
    }
  }

  const before = files.before.info;
  const after = files.after.info;
  const shared = useMemo(() => {
    const old = new Set(before?.columns);
    return after?.columns.filter((name) => old.has(name)) ?? [];
  }, [before, after]);
  const keys = match && match.before === before && match.after === after ? match.keys : null;

  // Both files are there: take the best key, unless the chosen one still fits.
  useEffect(() => {
    if (!before || !after) return;
    let gone = false;
    worker()
      .suggest()
      .then(
        (names) => {
          if (!gone) setMatch((old) => ({ before, after, keys: old?.keys.length && old.keys.every((name) => shared.includes(name)) ? old.keys : names.slice(0, 1) }));
        },
        (err: unknown) => {
          if (!gone) setError(errorMessage(err, "These files could not be compared."));
        },
      );
    return () => {
      gone = true;
    };
  }, [before, after, shared]);

  useEffect(() => {
    if (!keys) return;
    const mine = ++run.current;
    setSelected(null);
    const current = worker();
    current
      .compare({ keys, ignore: ignore.filter((name) => shared.includes(name)), ...same })
      .then(async (summary) => {
        const rows = await current.rows("all", 0, 60, summary.columns.map((_, i) => i));
        if (run.current !== mine) return;
        const widths = summary.columns.map((c, i) => columnWidth(c.name, rows.map(({ cells }) => (cells[i]?.before === undefined ? (cells[i]?.text ?? "") : `${cells[i].before || "empty"}      ${cells[i].text || "empty"}`)), c.where === "both" ? 0 : 60));
        setOutcome({ summary, run: mine, widths });
        setFilter((old) => (old !== "all" && summary.counts[old] === 0 ? "all" : old));
        setError(null);
      })
      .catch((err: unknown) => {
        if (run.current !== mine) return;
        setOutcome(null);
        setError(errorMessage(err, "These files could not be compared."));
      });
  }, [keys, ignore, same, shared]);

  const summary = outcome?.summary;
  const total = summary ? Object.values(summary.counts).reduce((a, b) => a + b, 0) : 0;
  const present = summary ? (Object.keys(TYPES) as RowChangeType[]).filter((type) => summary.counts[type] > 0) : [];
  const rowCount = !summary ? 0 : filter === "all" ? total : summary.counts[filter];
  // An added or removed row has no changed cells, so there is nothing to pick columns by.
  const canPick = summary !== undefined && summary.counts.changed > 0 && (filter === "all" || filter === "changed") && summary.columns.some((c) => !c.isKey && !c.changes);
  const allColumns = !canPick || (showAll ?? summary.columns.length <= FEW_COLUMNS);
  const usable = summary ? summary.columns.map((_, i) => i).filter((i) => allColumns || summary.columns[i]!.isKey || summary.columns[i]!.changes > 0) : [];
  const shown = usable.slice(0, MOST_SHOWN);
  const only = (where: ResultColumn["where"]) => summary?.columns.filter((c) => c.where === where).map((c) => c.name) ?? [];
  const shownKey = shown.join(",");
  // Room for "Line 12 → 14" or "New line 14", in a font with letters of one width.
  const digits = formatInt(Math.max(before?.rows ?? 0, after?.rows ?? 0) + 1).length;
  const rowWidth = Math.round(Math.max(9 + digits, 8 + 2 * digits) * 7.3) + 26;

  const load = (from: number, to: number) => (session.current ? session.current.rows(filter, from, to, shown) : Promise.resolve([]));

  async function open(index: number) {
    if (!summary) return;
    const mine = run.current;
    const [row] = await worker().rows(filter, index, index + 1, summary.columns.map((_, i) => i));
    if (row && run.current === mine) setSelected({ index, row });
  }

  async function save() {
    setSaving(true);
    try {
      downloadBlob(await worker().file(filter), filter === "all" ? "differences.csv" : `differences-${filter}.csv`);
    } catch (err) {
      setError(errorMessage(err, "The file could not be written."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {(["before", "after"] as const).map((side) => (
          <CsvInput
            key={side}
            title={TITLES[side]}
            maxSizeMB={MAX_MB}
            {...files[side]}
            onSource={(source) => void read(side, source, {}, false)}
            onOptions={(options) => void read(side, files[side].source, options, true)}
          />
        ))}
      </div>
      {files.before.source || files.after.source ? null : (
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => {
            for (const side of ["before", "after"] as const) void read(side, { kind: "text", text: SAMPLE[side] }, {}, false);
          }}
        >
          <Sparkles /> Try two sample files
        </Button>
      )}

      {before && after && keys ? (
        <div className="grid gap-x-8 gap-y-6 border border-border bg-card p-4 md:grid-cols-3">
          <ColumnPicker label="Match rows by" chosen={keys} columns={shared} none="The whole row. Rows are then only added or removed, never changed." onChange={(next) => setMatch({ before, after, keys: next })} />
          <ColumnPicker label="Leave out of the comparison" chosen={ignore.filter((c) => shared.includes(c) && !keys.includes(c))} columns={shared.filter((c) => !keys.includes(c))} none="Every column that both files have is compared." onChange={setIgnore} />
          <div className="flex flex-col gap-3">
            <Toggle label="Ignore capital letters" checked={same.ignoreCase} onCheckedChange={(ignoreCase) => setSame({ ...same, ignoreCase })} />
            <Toggle label="Ignore extra spaces" checked={same.ignoreSpaces} onCheckedChange={(ignoreSpaces) => setSame({ ...same, ignoreSpaces })} />
            <Toggle label="1.0 and 1 are the same" hint="007 and 7 are then the same too." checked={same.sameNumbers} onCheckedChange={(sameNumbers) => setSame({ ...same, sameNumbers })} />
            <Toggle label="Ignore the order of rows" checked={!same.order} onCheckedChange={(on) => setSame({ ...same, order: !on })} />
          </div>
        </div>
      ) : null}

      {error ? <Alert tone="error">{error}</Alert> : null}
      {before && after && !summary && !error ? <p className="text-sm text-muted-foreground">Comparing…</p> : null}

      {summary && outcome ? (
        <>
          <ResultSlab size="md" label="Result" value={total ? `${pluralize(total, "row")} ${total === 1 ? "is" : "are"} different` : "No row is different"} valueTestId="csv-result" note={`${pluralize(summary.same, "row")} ${summary.same === 1 ? "is" : "are"} the same in both files.`} />
          {total ? (
            <StatGrid className="sm:grid-cols-4 lg:grid-cols-4">
              {(["added", "removed", "changed"] as const).map((type) => (
                <Stat key={type} label={TYPES[type].stat} value={formatInt(summary.counts[type])} />
              ))}
              {(["moved", "repeated"] as const).filter((type) => summary.counts[type]).map((type) => (
                <Stat key={type} label={TYPES[type].stat} value={formatInt(summary.counts[type])} />
              ))}
            </StatGrid>
          ) : null}
          {summary.repeatedKeys.total ? (
            <Alert tone="warning" title={`${pluralize(summary.repeatedKeys.total, "key")} ${summary.repeatedKeys.total === 1 ? "comes" : "come"} more than once`}>
              <p>
                {summary.repeatedKeys.first.map(({ key, before: a, after: b }) => `${key.map((k) => oneLine(k) || "(empty)").join(" + ")} (${formatInt(a)} in the old file, ${formatInt(b)} in the new)`).join(", ")}
                {summary.repeatedKeys.total > summary.repeatedKeys.first.length ? " and more" : ""}. It is not clear which of these rows belong together, so the ones that differ are listed and not matched. Another column in “Match rows by” can help.
              </p>
            </Alert>
          ) : null}
          {(["before", "after"] as const).map((where) =>
            only(where).length ? (
              <p key={where} className="text-sm break-words">
                <span className="font-semibold">Only in the {where === "before" ? "old" : "new"} file:</span> {only(where).slice(0, 20).join(", ")}
                {only(where).length > 20 ? ` and ${formatInt(only(where).length - 20)} more columns` : ""}
              </p>
            ) : null,
          )}

          {total ? (
            <Panel
              title="Differences"
              actions={
                <Button size="sm" variant="primary" disabled={saving} onClick={() => void save()}>
                  <Download /> Download {filter === "all" ? "as CSV" : `${TYPES[filter].label} rows`}
                </Button>
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                {present.length > 1 ? (
                  <SegmentedControl<ChangeFilter>
                    label="Rows to show"
                    value={filter}
                    onValueChange={(next) => {
                      setFilter(next);
                      setSelected(null);
                    }}
                    options={[{ value: "all", label: `All ${formatInt(total)}` }, ...present.map((type) => ({ value: type, label: `${TYPES[type].stat} ${formatInt(summary.counts[type])}` }))]}
                  />
                ) : null}
                {canPick ? <Toggle label="Show all columns" checked={allColumns} onCheckedChange={setShowAll} /> : null}
              </div>
              <DataTable<ResultRow>
                key={`${outcome.run} ${filter} ${shownKey}`}
                label="Differences"
                rowCount={rowCount}
                selected={selected?.index ?? null}
                columns={[
                  { key: "row", header: "Row", width: rowWidth },
                  { key: "change", header: "Change", width: summary.counts.repeated ? 145 : 115 },
                  ...shown.map((i) => ({ key: `c${i}`, header: headerOf(summary.columns[i]!), width: outcome.widths[i] ?? 160 })),
                ]}
                load={load}
                cells={(row, index) => [
                  <button key="row" type="button" className="tap-tall cursor-pointer text-left font-mono text-xs underline underline-offset-4" onClick={() => void open(index)}>
                    {lineOf(row)}
                  </button>,
                  <Badge key="type" tone={TYPES[row.type].tone}>
                    <span aria-hidden>{TYPES[row.type].sign}</span> {TYPES[row.type].label}
                  </Badge>,
                  ...row.cells.map((cell, i) => <Value key={i} cell={cell} />),
                ]}
              />
              <p className="text-sm text-muted-foreground">
                Press a line number to see the whole row.
                {usable.length > shown.length ? ` You see ${MOST_SHOWN} of ${formatInt(usable.length)} columns. The download has all of them.` : ""}
              </p>
              {selected ? (
                <Panel
                  title={`${lineOf(selected.row)}, ${TYPES[selected.row.type].label}`}
                  actions={
                    <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
                      <X /> Close
                    </Button>
                  }
                >
                  <dl data-testid="whole-row" className="border-x border-t border-border bg-card text-sm">
                    {summary.columns.map((column, i) => (
                      <div key={column.name} className="flex flex-wrap gap-x-6 gap-y-1 border-b border-border px-4 py-2">
                        <dt className="w-40 shrink-0 font-semibold break-words">{column.name}</dt>
                        <dd dir="auto" className="min-w-0 flex-1 basis-48 break-words whitespace-pre-wrap">
                          <Value cell={selected.row.cells[i] ?? { text: "" }} whole />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
              ) : null}
            </Panel>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
