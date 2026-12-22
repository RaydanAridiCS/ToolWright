"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { Alert, Button, Field, FileDropzone, FileListItem, Panel, ScrollArea, SegmentedControl, Select, Toggle, baseName, cn, downloadBlob } from "@toolwright/ui";
import type { SheetExportOptions } from "@toolwright/core/sheet-export";
import { ExcelSession, type ExcelBookInfo, type ExcelSheetView } from "../../shared/excel-client";
import { errorMessage, formatInt, pluralize } from "../../shared/format";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";

const MAX_MB = 100;
const START: SheetExportOptions = { format: "csv", separator: ",", mark: true, dates: "iso", skipEmptyRows: false, protect: false, names: true };

type Facts = ExcelSheetView["facts"];

/** Facts about the sheet that change nothing, but explain what the finished file looks like. */
function remarks({ errors, merged, hiddenRows, hiddenCols }: Facts, otherSheets: number): string[] {
  const hidden = [hiddenRows && pluralize(hiddenRows, "hidden row"), hiddenCols && pluralize(hiddenCols, "hidden column")].filter(Boolean).join(" and ");
  return [
    hidden && `${hidden} in this sheet will be in the file too.`,
    merged && `${pluralize(merged, "merged area")}: the value is in the first cell, and the others stay empty.`,
    errors && `${pluralize(errors, "cell")} with an error such as #DIV/0!. The error is written as text.`,
    otherSheets && `${pluralize(otherSheets, "sheet")} without cells, such as a chart, left out.`,
  ].filter((line): line is string => Boolean(line));
}

function Warnings({ facts, options, children }: { facts: Facts; options: SheetExportOptions; children: ReactNode }) {
  return (
    <>
      {facts.uncalculated ? (
        <Alert tone="warning" title={`${pluralize(facts.uncalculated, "formula")} without a saved result`}>
          This page does not calculate formulas, so these fields stay empty: {facts.uncalculatedAt.join(", ")}
          {facts.uncalculated > facts.uncalculatedAt.length ? " and more" : ""}. Open the workbook in Excel or LibreOffice, save it and try again.
        </Alert>
      ) : null}
      {facts.longNumbers ? (
        <Alert tone="warning" title={`${pluralize(facts.longNumbers, "number")} with 16 digits or more`}>
          Excel keeps 15 digits of a number and turns the rest into zeros. If these are card, account or parcel numbers, the last digits may already be lost in the workbook. Compare them with the source.
        </Alert>
      ) : null}
      {facts.risky && options.format !== "json" ? (
        <Alert tone={options.protect ? "info" : "warning"} title={`${pluralize(facts.risky, "text")} that can run as a formula`}>
          {options.protect
            ? "Such texts get a ' in front, so that a spreadsheet does not run them. Every program that opens the file shows the ' too."
            : "Texts that start with =, +, - or @ can run when a spreadsheet opens the file, and a formula can send data to a website. If others filled in this sheet, turn on the protection."}
          {children}
        </Alert>
      ) : null}
    </>
  );
}

export default function Tool() {
  const [file, setFile] = useState<File | null>(null);
  const [book, setBook] = useState<ExcelBookInfo | null>(null);
  const [sheet, setSheet] = useState(0);
  const [view, setView] = useState<ExcelSheetView | null>(null);
  const [options, setOptions] = useState<SheetExportOptions>(START);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const session = useRef<ExcelSession | null>(null);
  const request = useRef(0);

  useEffect(() => () => session.current?.close(), []);

  function clear() {
    request.current++;
    session.current?.close();
    session.current = null;
    setFile(null); setBook(null); setView(null); setError(null); setSaving(null); setSheet(0);
  }

  async function show(nextSheet: number, nextOptions: SheetExportOptions) {
    const id = ++request.current;
    try {
      const next = await session.current!.view(nextSheet, nextOptions);
      if (request.current !== id) return;
      setView(next); setError(null);
    } catch (err) {
      if (request.current !== id) return;
      setView(null); setError(errorMessage(err, "This sheet could not be read."));
    }
  }

  async function open(next: File) {
    clear();
    const id = request.current;
    const mine = new ExcelSession();
    session.current = mine;
    setFile(next);
    try {
      const info = await mine.open(next);
      if (request.current !== id) return;
      const first = Math.max(0, info.sheets.findIndex((s) => !s.hidden));
      setBook(info); setSheet(first);
      await show(first, options);
    } catch (err) {
      if (request.current === id) setError(errorMessage(err, "This workbook could not be read."));
    }
  }

  useIncomingFileHandoff(([first]) => { if (first) void open(first); }, { maxMB: MAX_MB, onReject: setError });

  function change(patch: Partial<SheetExportOptions>) {
    const next = { ...options, ...patch };
    setOptions(next);
    if (book) void show(sheet, next);
  }

  async function save(which: number | "all") {
    const from = session.current;
    if (!from || !file) return;
    setError(null); setSaving("Writing the file…");
    try {
      const made = await from.export(which, baseName(file.name), options, (done, total) => {
        if (session.current === from) setSaving(`Writing sheet ${done + 1} of ${total}…`);
      });
      if (session.current !== from) return;
      downloadBlob(made.blob, made.filename);
    } catch (err) {
      if (session.current === from) setError(errorMessage(err, "The file could not be written."));
    } finally {
      if (session.current === from) setSaving(null);
    }
  }

  const { format } = options;
  const name = format.toUpperCase();
  const facts = view?.facts;
  const notes = facts ? remarks(facts, book?.otherSheets ?? 0) : [];

  return (
    <div className="flex flex-col gap-6">
      {file ? (
        <ul><FileListItem name={file.name} size={file.size} onRemove={clear} /></ul>
      ) : (
        <FileDropzone accept=".xlsx,.xlsm,.xls" maxSizeMB={MAX_MB} label="Drop an Excel workbook (.xlsx), or click to browse" onFiles={(files) => { if (files[0]) void open(files[0]); }} onReject={setError} />
      )}

      <div className="flex flex-col gap-5">
        {book && book.sheets.length > 1 ? (
          <Field label="Sheet">
            {(id) => (
              <Select id={id} value={sheet} onChange={(e) => { const next = Number(e.target.value); setSheet(next); void show(next, options); }}>
                {book.sheets.map((s, i) => <option key={i} value={i}>{s.name}{s.hidden ? " (hidden)" : ""}</option>)}
              </Select>
            )}
          </Field>
        ) : null}
        <div className="grid items-start gap-5 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">Save as</span>
            <SegmentedControl label="Save as" value={format} onValueChange={(next) => change({ format: next })} options={[{ value: "csv", label: "CSV" }, { value: "tsv", label: "TSV" }, { value: "json", label: "JSON" }]} />
          </div>
          {format === "csv" ? (
            <Field label="Separator" hint="Excel expects a semicolon in countries that write 1,5 for one and a half.">
              {(id) => (
                <Select id={id} value={options.separator} onChange={(e) => change({ separator: e.target.value as SheetExportOptions["separator"] })}>
                  <option value=",">Comma ,</option>
                  <option value=";">Semicolon ;</option>
                  <option value="|">Pipe |</option>
                </Select>
              )}
            </Field>
          ) : null}
          <Field label="Dates">
            {(id) => (
              <Select id={id} value={options.dates} onChange={(e) => change({ dates: e.target.value as SheetExportOptions["dates"] })}>
                <option value="iso">2026-12-31 (year first)</option>
                <option value="dmy-slash">31/12/2026 (day first)</option>
                <option value="mdy-slash">12/31/2026 (month first)</option>
                <option value="dmy-dot">31.12.2026 (day first)</option>
                <option value="serial">46387 (the stored number)</option>
              </Select>
            )}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Toggle label="Leave out empty rows" hint="Otherwise they stay, so that the row numbers match Excel." checked={options.skipEmptyRows} onCheckedChange={(skipEmptyRows) => change({ skipEmptyRows })} />
          {format === "json" ? (
            <Toggle label="First row has the names" hint="Each row becomes an object. Otherwise each row is a list." checked={options.names} onCheckedChange={(names) => change({ names })} />
          ) : (
            <>
              <Toggle label="Mark the file as UTF-8" hint="With it, Excel shows accents and Arabic correctly. Turn it off if another program stumbles over the first field." checked={options.mark} onCheckedChange={(mark) => change({ mark })} />
              <Toggle label="Protect against formulas" hint="Puts a ' in front of texts that start with =, +, - or @." checked={options.protect} onCheckedChange={(protect) => change({ protect })} />
            </>
          )}
        </div>
      </div>

      <p className="text-sm text-muted-foreground">Reads .xlsx and .xlsm files up to {MAX_MB} MB from Excel, Google Sheets, LibreOffice and others. Colours, charts, pictures and comments are left out. Files stay on your device.</p>

      <div aria-live="polite" className="empty:hidden">{file && !view && !error ? <p className="text-sm">Reading the workbook…</p> : null}</div>
      {error ? <Alert tone="error">{error}</Alert> : null}

      {view && facts ? (
        <>
          <Warnings facts={facts} options={options}>
            {options.protect ? null : <span className="mt-2 block"><Button size="sm" variant="outline" onClick={() => change({ protect: true })}>Turn on the protection</Button></span>}
          </Warnings>
          {facts.cells ? (
            <Panel title="Preview">
              <p className="text-sm text-muted-foreground" data-testid="sheet-size">
                {pluralize(facts.rows, "row")}, {pluralize(facts.cols, "column")} and {pluralize(facts.cells, "filled cell")}.
                {facts.rows > view.preview.rows.length || facts.cols > view.preview.letters.length ? ` You see the first ${formatInt(view.preview.rows.length)} rows${facts.cols > view.preview.letters.length ? ` and ${formatInt(view.preview.letters.length)} columns` : ""}. The file will have all of them.` : ""}
              </p>
              <ScrollArea label="Preview of the sheet" className="max-h-[28rem] border border-border bg-card">
                <table className="border-collapse text-left text-[13px]">
                  <caption className="sr-only">The first rows as they will be in the file</caption>
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <td className="px-3 py-1.5"><span className="sr-only">Row</span></td>
                      {view.preview.letters.map((letter) => <th key={letter} scope="col" className="border-l border-border/50 px-3 py-1.5 font-mono font-normal">{letter}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {view.preview.rows.map((row) => (
                      <tr key={row.number} className={cn("border-b border-border/50 align-top last:border-b-0")}>
                        <th scope="row" className="px-3 py-1.5 text-right font-mono text-xs font-normal tabular-nums text-muted-foreground">{row.number}</th>
                        {row.fields.map((field, i) => (
                          <td key={i} dir="auto" className="min-w-16 border-l border-border/50 px-3 py-1.5"><span className="line-clamp-3 w-max max-w-64 break-words whitespace-pre-wrap">{field}</span></td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollArea>
              {notes.length ? <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">{notes.map((note) => <li key={note}>{note}</li>)}</ul> : null}
            </Panel>
          ) : (
            <Alert tone="info">This sheet has no cells with anything in them.{book && book.sheets.length > 1 ? " Choose another sheet." : ""}</Alert>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={Boolean(saving) || !facts.cells} onClick={() => void save(sheet)}><Download />Download {name}</Button>
            {book && book.sheets.length > 1 ? <Button variant="outline" disabled={Boolean(saving)} onClick={() => void save("all")}><Download />All {formatInt(book.sheets.length)} sheets as ZIP</Button> : null}
            <p aria-live="polite" className="text-sm">{saving}</p>
          </div>
        </>
      ) : null}
    </div>
  );
}
