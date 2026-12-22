"use client";

import { useState } from "react";
import { SEPARATORS, type ReadCsvOptions } from "@toolwright/core/csv-table";
import { Alert, Button, Field, FileDropzone, FileListItem, Panel, Select, Textarea, Toggle } from "@toolwright/ui";
import { describeProblems, type CsvInfo } from "./csv-info";
import { pluralize } from "./format";

export const CSV_ACCEPT = ".csv,.tsv,.tab,.txt,text/csv,text/tab-separated-values";

export type CsvSource = { kind: "file"; file: File } | { kind: "text"; text: string };

export interface CsvInputProps {
  title: string;
  source: CsvSource | null;
  info: CsvInfo | null;
  options: ReadCsvOptions;
  error: string | null;
  maxSizeMB: number;
  onSource: (source: CsvSource | null) => void;
  onOptions: (options: ReadCsvOptions) => void;
}

const separatorName = (value: string) => SEPARATORS.find((s) => s.value === value)?.name ?? value;

/** Opens or pastes one CSV file, says how it was read, and lets the visitor correct that. */
export function CsvInput({ title, source, info, options, error, maxSizeMB, onSource, onOptions }: CsvInputProps) {
  const [rejected, setRejected] = useState<string | null>(null);
  const take = (next: CsvSource | null) => {
    setRejected(null);
    onSource(next);
  };
  const lower = title.toLowerCase();
  const read = info ? `${pluralize(info.rows, "row")}, ${pluralize(info.columns.length, "column")}` : undefined;
  const problems = info ? describeProblems(info) : [];

  return (
    <Panel
      title={title}
      actions={
        source?.kind === "text" ? (
          <Button size="sm" variant="ghost" onClick={() => take(null)}>
            Clear
          </Button>
        ) : null
      }
    >
      {source?.kind === "file" ? (
        <ul>
          <FileListItem name={source.file.name} size={source.file.size} detail={read} onRemove={() => take(null)} />
        </ul>
      ) : (
        <>
          {source ? null : (
            <FileDropzone accept={CSV_ACCEPT} maxSizeMB={maxSizeMB} label={`Drop the ${lower}, or click to browse`} className="min-h-28 py-6" onFiles={(files) => files[0] && take({ kind: "file", file: files[0] })} onReject={setRejected} />
          )}
          <Textarea aria-label={`${title}, pasted rows`} rows={source ? 6 : 2} mono value={source?.text ?? ""} onChange={(e) => take(e.target.value ? { kind: "text", text: e.target.value } : null)} placeholder="Or paste rows here…" spellCheck={false} />
          {read ? <p className="text-xs text-muted-foreground">{read}</p> : null}
        </>
      )}
      {rejected ? <Alert tone="warning">{rejected}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {info ? (
        <>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <Field label="Separator" className="w-52">
              {(id) => (
                <Select id={id} aria-label={`Separator, ${lower}`} value={options.separator ?? "auto"} onChange={(e) => onOptions({ ...options, separator: e.target.value as ReadCsvOptions["separator"] })}>
                  <option value="auto">Detected: {separatorName(info.separator)}</option>
                  {SEPARATORS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Toggle className="mb-2" label="First row has the names" aria-label={`First row has the names, ${lower}`} checked={info.hasHeader} onCheckedChange={(header) => onOptions({ ...options, header })} />
          </div>
          {problems.length ? (
            <Alert tone="warning" title="Some rows do not fit">
              <ul className="flex flex-col gap-0.5">
                {problems.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
          {info.encoding === "Windows-1252" ? <Alert tone="info">The file is not UTF-8, so it was read as Windows-1252. If letters look wrong, save it as UTF-8 first.</Alert> : null}
        </>
      ) : null}
    </Panel>
  );
}
