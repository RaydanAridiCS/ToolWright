"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Eye, Sparkles } from "lucide-react";
import { Alert, Button, Field, FileDropzone, FileListItem, Input, LiveRegion, Panel, ScrollArea, SegmentedControl, Select, Toggle, baseName, downloadBlob, formatFileSize } from "@toolwright/ui";
import type { FoundSecret, HarDetails, HarQuery, HarRow, HarType, SecretKind } from "@toolwright/core/har";
import { DataTable, oneLine } from "../../shared/data-table";
import { errorMessage, formatInt, pluralize } from "../../shared/format";
import { HarSession, type CleanSummary, type HarInfo } from "../../shared/har-client";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { RequestDetails } from "./RequestDetails";
import { sampleHar } from "./sample";

const MAX_MB = 100;
const TYPES: Record<HarType, string> = { page: "Page", data: "Data", script: "Script", style: "Style", image: "Picture", font: "Font", media: "Audio or video", socket: "WebSocket", other: "Other" };
const KINDS: Record<SecretKind, { where: string; one: string; more: string }> = {
  cookie: { where: "Cookie", one: "cookie", more: "cookies" },
  header: { where: "Header", one: "header", more: "headers" },
  address: { where: "Address", one: "part of an address", more: "parts of addresses" },
  body: { where: "Body", one: "value in a body", more: "values in bodies" },
};
const EVERYTHING: HarQuery = { search: "", type: "all", status: "all", host: "", sort: { by: "index", down: false } };
type SortBy = Exclude<HarQuery["sort"]["by"], "index">;

const describeTime = (ms: number | null) => (ms === null ? "–" : ms >= 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${formatInt(Math.round(ms))} ms`);
/** "3 cookies, 1 header and 2 values in bodies" */
function describeFound(found: readonly FoundSecret[]): string {
  const parts = (Object.keys(KINDS) as SecretKind[]).flatMap((kind) => {
    const count = found.filter((item) => item.kind === kind).length;
    return count ? [`${formatInt(count)} ${count === 1 ? KINDS[kind].one : KINDS[kind].more}`] : [];
  });
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
}
const flip = (set: ReadonlySet<string>, item: string, on: boolean): ReadonlySet<string> => {
  const next = new Set(set);
  if (on) next.add(item);
  else next.delete(item);
  return next;
};

export default function Tool() {
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<HarInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState<HarQuery>(EVERYTHING);
  const [view, setView] = useState<{ rows: number; run: number } | null>(null);
  const [selected, setSelected] = useState<{ at: number; details: HarDetails } | null>(null);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const [mode, setMode] = useState<"mask" | "remove">("mask");
  const [dropBodies, setDropBodies] = useState(false);
  const [result, setResult] = useState<CleanSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const session = useRef<HarSession | null>(null);
  const reads = useRef(0);
  const run = useRef(0);

  const worker = () => (session.current ??= new HarSession());
  useEffect(
    () => () => {
      session.current?.close();
      session.current = null;
    },
    [],
  );

  async function open(next: File | null) {
    const mine = ++reads.current;
    run.current++;
    setFile(next);
    setInfo(null);
    setError(null);
    setQuery(EVERYTHING);
    setView(null);
    setSelected(null);
    setKept(new Set());
    setDropped(new Set());
    setMode("mask");
    setDropBodies(false);
    setResult(null);
    // The worker holds the whole file. Ending it gives the memory back at once.
    session.current?.close();
    session.current = null;
    if (!next) return;
    try {
      const read = await worker().read(next);
      if (reads.current === mine) setInfo(read);
    } catch (err) {
      if (reads.current === mine) setError(errorMessage(err, "This file could not be read."));
    }
  }
  useIncomingFileHandoff((files) => files[0] && void open(files[0]), { maxMB: MAX_MB, onReject: setError });

  // The requests to show. A search waits until the typing stops.
  useEffect(() => {
    if (!info) return;
    const mine = ++run.current;
    const timer = setTimeout(
      () => {
        worker()
          .view(query)
          .then(
            (rows) => {
              if (run.current !== mine) return;
              setView({ rows, run: mine });
              setSelected(null);
            },
            (err: unknown) => {
              if (run.current === mine) setError(errorMessage(err, "The requests could not be shown."));
            },
          );
      },
      query.search ? 200 : 0,
    );
    return () => clearTimeout(timer);
  }, [info, query]);

  const ask = (part: Partial<HarQuery>) => setQuery((old) => ({ ...old, ...part }));
  const cycle = (by: SortBy) => ask({ sort: query.sort.by !== by ? { by, down: true } : query.sort.down ? { by, down: false } : EVERYTHING.sort });

  async function show(at: number, index: number) {
    const mine = run.current;
    try {
      const details = await worker().details(index);
      if (run.current === mine) setSelected({ at, details });
    } catch (err) {
      if (run.current === mine) setError(errorMessage(err, "The request could not be shown."));
    }
  }

  /** A change to what is cleaned takes the old result away, so that nobody downloads a file made with other choices. */
  const choose = (change: () => void) => {
    setResult(null);
    change();
  };
  async function clean() {
    const mine = reads.current;
    setBusy(true);
    setError(null);
    try {
      const summary = await worker().clean({ mode, keep: [...kept], dropHosts: [...dropped], dropBodies });
      if (reads.current === mine) setResult(summary);
    } catch (err) {
      if (reads.current === mine) setError(errorMessage(err, "The file could not be cleaned."));
    } finally {
      setBusy(false);
    }
  }
  const cleanName = `${file ? baseName(file.name) : "recording"}-clean.har`;
  async function withCleaned(act: (blob: Blob) => void) {
    try {
      act(await worker().file());
    } catch (err) {
      setError(errorMessage(err, "The file could not be written."));
    }
  }

  const sortable = (by: SortBy, name: string) => {
    const way = query.sort.by !== by ? "none" : query.sort.down ? "descending" : "ascending";
    const Icon = way === "none" ? ArrowUpDown : way === "ascending" ? ArrowUp : ArrowDown;
    return {
      sort: way,
      header: (
        <button type="button" title={`Sort by ${name.toLowerCase()}`} className="tap-tall flex w-full cursor-pointer items-center justify-between gap-2 text-left font-semibold" onClick={() => cycle(by)}>
          {name}
          <Icon aria-hidden className={`size-3.5 shrink-0 ${way === "none" ? "text-muted-foreground" : ""}`} />
        </button>
      ),
    } as const;
  };

  return (
    <div className="flex flex-col gap-6">
      <Panel title="File">
        {file ? (
          <ul>
            <FileListItem name={file.name} size={file.size} detail={info ? `${pluralize(info.requests, "request")} to ${pluralize(info.hosts.length, "host")}` : undefined} onRemove={() => void open(null)} />
          </ul>
        ) : (
          <>
            <FileDropzone accept=".har,.json,application/json" maxSizeMB={MAX_MB} label="Drop a HAR file, or click to browse" className="min-h-28 py-6" onFiles={(files) => files[0] && void open(files[0])} onReject={setError} />
            <Button size="sm" variant="outline" className="self-start" onClick={() => void open(sampleHar())}>
              <Sparkles /> Try a sample file
            </Button>
          </>
        )}
        {file && !info && !error ? <p className="text-sm text-muted-foreground">Opening…</p> : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        {info?.missing.length ? <Alert tone="info">Parts that the HAR format asks for are missing, such as {info.missing.slice(0, 3).join(", ")}. Some programs may refuse this file.</Alert> : null}
      </Panel>

      {info ? (
        <>
          <Panel title="Clean">
            {info.found.length ? (
              <>
                <Alert tone="warning" title="Clean this file before you send it">
                  Found: {describeFound(info.found)}. A cookie or a token can let someone else into the account.
                </Alert>
                <DataTable<number>
                  label="Found in the file"
                  rowsKey={info.found.length}
                  rowCount={info.found.length}
                  className="max-h-80"
                  columns={[
                    { key: "name", header: "Hide", width: 270 },
                    { key: "kind", header: "Where", width: 90 },
                    { key: "places", header: "Places", width: 80 },
                    { key: "values", header: "Different values", width: 130 },
                    { key: "first", header: "First in request", width: 130 },
                  ]}
                  load={(from, to) => Promise.resolve(Array.from({ length: to - from }, (_, i) => from + i))}
                  cells={(at) => {
                    const { key, kind, name, places, values, first } = info.found[at] as FoundSecret;
                    return [
                      <Toggle
                        key="name"
                        label={<span className="block overflow-hidden font-mono text-xs leading-5 text-ellipsis whitespace-pre">{oneLine(name)}</span>}
                        aria-label={`Hide ${KINDS[kind].where.toLowerCase()} ${name}`}
                        checked={!kept.has(key)}
                        onCheckedChange={(on) => choose(() => setKept(flip(kept, key, !on)))}
                      />,
                      KINDS[kind].where,
                      formatInt(places),
                      formatInt(values),
                      first < 0 ? "–" : formatInt(first + 1),
                    ];
                  }}
                />
              </>
            ) : (
              <Alert tone="info">No cookie, authorization header or known kind of token was found. That does not mean that nothing private is in the file.</Alert>
            )}
            <div className="grid gap-x-8 gap-y-6 border border-border bg-card p-4 md:grid-cols-2">
              <div className="flex flex-col items-start gap-4">
                <SegmentedControl<"mask" | "remove">
                  label="What was found"
                  value={mode}
                  onValueChange={(next) => choose(() => setMode(next))}
                  options={[
                    { value: "mask", label: "Replace" },
                    { value: "remove", label: "Remove" },
                  ]}
                />
                <p className="text-sm text-muted-foreground">
                  {mode === "mask"
                    ? "Each value becomes HIDDEN_ and a number. The same value gets the same number, so you still see which requests belong together."
                    : "Cookies, headers and parts of addresses are taken out with their names. Values in bodies are replaced by HIDDEN_ and a number."}
                </p>
                <Toggle label="Leave out the text of all bodies" hint="Bodies can hold names, messages and other data that no pattern finds." checked={dropBodies} onCheckedChange={(on) => choose(() => setDropBodies(on))} />
              </div>
              <div role="group" aria-label="Leave out requests to" className="flex min-w-0 flex-col gap-2">
                <span className="text-[13px] font-semibold">Leave out requests to</span>
                <ScrollArea label="Hosts" className="max-h-52 border border-border px-3 py-2">
                  <ul className="flex flex-col gap-2">
                    {info.hosts.map(({ host, requests }) => (
                      <li key={host}>
                        <Toggle label={<span className="break-all">{host || "No host"}</span>} hint={pluralize(requests, "request")} checked={dropped.has(host)} onCheckedChange={(on) => choose(() => setDropped(flip(dropped, host, on)))} />
                      </li>
                    ))}
                  </ul>
                </ScrollArea>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant={result ? "outline" : "primary"} disabled={busy || result !== null || (info.hosts.length > 0 && dropped.size === info.hosts.length)} onClick={() => void clean()}>
                {busy ? "Cleaning…" : "Clean the file"}
              </Button>
              {result ? (
                <>
                  <Button variant="primary" onClick={() => void withCleaned((blob) => downloadBlob(blob, cleanName))}>
                    <Download /> Download cleaned file
                  </Button>
                  <Button variant="outline" onClick={() => void withCleaned((blob) => void open(new File([blob], cleanName, { type: "application/json" })))}>
                    <Eye /> Open it here
                  </Button>
                </>
              ) : null}
            </div>
            <LiveRegion className="flex flex-col gap-1 text-sm" data-testid="clean-result">
              {result ? (
                <>
                  <p>
                    {result.changes ? `Changed in ${pluralize(result.changes, "place")}` : "Nothing had to be hidden"}. {pluralize(result.requests, "request")}
                    {result.dropped ? `, ${formatInt(result.dropped)} left out` : ""}, {formatFileSize(result.bytes)}. {result.missing.length ? "The new file can be read, and lacks the same parts as the old one." : "The new file was read again and is a valid HAR file."}
                  </p>
                  {result.checked ? (
                    <p>
                      {result.left
                        ? `${formatInt(result.left)} of ${formatInt(result.checked)} hidden values can still be found in the new file. Look for them before you send it.`
                        : `The new file was searched for ${result.checked === 1 ? "the hidden value" : `all ${formatInt(result.checked)} hidden values`}, and none is left.`}
                    </p>
                  ) : null}
                  <p className="text-muted-foreground">Only known patterns are found. Look through the bodies yourself before you send the file.</p>
                </>
              ) : null}
            </LiveRegion>
          </Panel>

          <Panel title="Requests">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Search" className="w-full sm:w-64">
                {(id) => <Input id={id} type="search" value={query.search} onChange={(e) => ask({ search: e.target.value })} placeholder="Address, method or status…" />}
              </Field>
              <Field label="Type" className="w-40">
                {(id) => (
                  <Select id={id} value={query.type} onChange={(e) => ask({ type: e.target.value as HarQuery["type"] })}>
                    <option value="all">All types</option>
                    {info.types.map((type) => (
                      <option key={type} value={type}>
                        {TYPES[type]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Status" className="w-44">
                {(id) => (
                  <Select id={id} value={query.status} onChange={(e) => ask({ status: e.target.value as HarQuery["status"] })}>
                    <option value="all">Any status</option>
                    <option value="ok">Fine (1xx, 2xx)</option>
                    <option value="redirect">Redirect (3xx)</option>
                    <option value="failed">Failed (4xx, 5xx, none)</option>
                  </Select>
                )}
              </Field>
              <Field label="Host" className="w-56">
                {(id) => (
                  <Select id={id} value={query.host} onChange={(e) => ask({ host: e.target.value })}>
                    <option value="">All hosts</option>
                    {info.hosts
                      .filter(({ host }) => host)
                      .map(({ host }) => (
                        <option key={host}>{host}</option>
                      ))}
                  </Select>
                )}
              </Field>
            </div>
            {view ? (
              <>
                <LiveRegion as="p" className="text-sm font-semibold" data-testid="request-count">
                  {view.rows === info.requests ? pluralize(info.requests, "request") : `${formatInt(view.rows)} of ${pluralize(info.requests, "request")}`}
                </LiveRegion>
                {view.rows ? (
                  <>
                    <DataTable<HarRow>
                      label="Requests"
                      rowsKey={view.run}
                      rowCount={view.rows}
                      selected={selected?.at ?? null}
                      columns={[
                        { key: "index", header: "No.", width: 64 },
                        { key: "method", header: "Method", width: 84 },
                        { key: "status", width: 96, ...sortable("status", "Status") },
                        { key: "url", header: "Address", width: 420 },
                        { key: "type", header: "Type", width: 110 },
                        { key: "size", width: 100, ...sortable("size", "Size") },
                        { key: "time", width: 100, ...sortable("time", "Time") },
                      ]}
                      load={(from, to) => worker().rows(from, to)}
                      cells={(row, at) => [
                        <button key="index" type="button" aria-label={`Request ${formatInt(row.index + 1)}, show it`} className="tap-tall cursor-pointer text-left font-mono text-xs underline underline-offset-4" onClick={() => void show(at, row.index)}>
                          {formatInt(row.index + 1)}
                        </button>,
                        row.method,
                        row.status || "none",
                        <span key="url" title={row.url.slice(0, 2000)}>
                          {oneLine(row.host + row.path)}
                        </span>,
                        TYPES[row.type],
                        row.size === null ? "–" : formatFileSize(row.size),
                        describeTime(row.time),
                      ]}
                    />
                    <p className="text-sm text-muted-foreground">Press a number to see the headers, the bodies and the timing of a request.</p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">{info.requests ? "No request fits the search and the filters." : "This recording has no requests."}</p>
                )}
                {selected ? <RequestDetails details={selected.details} time={describeTime(selected.details.row.time)} onClose={() => setSelected(null)} /> : null}
              </>
            ) : null}
          </Panel>
        </>
      ) : null}
    </div>
  );
}
