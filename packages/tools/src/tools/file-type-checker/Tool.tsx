"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { asciiBytes, hexBytes, identifyFile, visibleName, type FileReport } from "@toolwright/core/file-type";
import { toHex } from "@toolwright/core/hash";
import { Sha256 } from "@toolwright/core/sha256-stream";
import { Alert, Button, CopyButton, DownloadButton, FileDropzone, Panel, buttonClasses, cn, formatFileSize } from "@toolwright/ui";
import { canHandOff, handOffFiles } from "../../shared/file-handoff";
import { formatInt, pluralize } from "../../shared/format";

const MB = 1024 * 1024;
const MAX_FILES = 100;
/** Above this size the whole file is only read when asked. */
const AUTO_HASH_BYTES = 100 * MB;
/** Files travel to the next tool in memory. */
const MAX_HANDOFF_BYTES = 150 * MB;
const PIECE = 2 * MB;
const SHOWN_BYTES = 32;

/** What the next tool expects to be told, whatever the name says. */
const MIME: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", gif: "image/gif", heic: "image/heic", svg: "image/svg+xml", zip: "application/zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
};

interface Entry {
  id: number;
  file: File;
  report?: FileReport;
  problem?: string;
  /** A finished checksum, or the share that has been read so far. */
  sha?: string | number;
}

export default function Tool() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const nextId = useRef(0);
  /** Files that were removed, or everything once the page is left, so that reading stops. */
  const kept = useRef(new Set<number>());
  useEffect(() => {
    const ids = kept.current;
    return () => ids.clear();
  }, []);

  const update = (id: number, change: Partial<Entry>) => setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...change } : e)));

  const hash = async ({ id, file }: Entry) => {
    const sum = new Sha256();
    update(id, { sha: 0 });
    try {
      for (let at = 0; at < file.size; at += PIECE) {
        sum.update(new Uint8Array(await file.slice(at, at + PIECE).arrayBuffer()));
        if (!kept.current.has(id)) return;
        if (at % (16 * PIECE) === 0) update(id, { sha: at / file.size });
      }
      update(id, { sha: toHex(sum.digest()) });
    } catch {
      update(id, { sha: undefined, problem: "The file could not be read to its end." });
    }
  };

  const add = async (files: File[]) => {
    const room = Math.max(0, MAX_FILES - kept.current.size);
    setNotice(files.length > room ? `This page checks up to ${MAX_FILES} files at once, so ${pluralize(files.length - room, "file")} ${files.length - room === 1 ? "was" : "were"} left out.` : null);
    const added = files.slice(0, room).map((file): Entry => ({ id: nextId.current++, file }));
    for (const e of added) kept.current.add(e.id);
    setEntries((list) => [...list, ...added]);
    const toHash: Entry[] = [];
    for (const e of added) {
      if (!kept.current.has(e.id)) continue;
      try {
        update(e.id, { report: await identifyFile(e.file.name, e.file.size, async (start, length) => new Uint8Array(await e.file.slice(start, start + length).arrayBuffer())) });
        if (e.file.size <= AUTO_HASH_BYTES) toHash.push(e);
      } catch {
        update(e.id, { problem: "This could not be read. It may be a folder, or the file has been moved or changed." });
      }
    }
    for (const e of toHash) if (kept.current.has(e.id)) await hash(e);
  };

  const remove = (id: number) => {
    kept.current.delete(id);
    setEntries((list) => list.filter((e) => e.id !== id));
  };

  const marked = entries.filter((e) => e.report && (e.report.traps.some((t) => t.tone === "strong") || e.report.fit === "mismatch")).length;

  return (
    <div className="flex flex-col gap-6">
      <FileDropzone multiple onFiles={add} maxSizeMB={1_000_000} label="Drop files here, or click to browse" hint="Any file, any size. Nothing is opened or run." />
      <Alert tone="info" title="This is not a virus scan">
        The page only tells you what kind of file it is. A file can be exactly what its name says and still do harm.
      </Alert>
      {notice ? <Alert tone="warning">{notice}</Alert> : null}

      {entries.length ? (
        <Panel
          title={`${pluralize(entries.length, "file")}${marked ? `, look twice at ${formatInt(marked)}` : ""}`}
          actions={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                kept.current.clear();
                setEntries([]);
                setNotice(null);
              }}
            >
              <X /> Remove all
            </Button>
          }
        >
          <ol aria-label="Checked files" className="border-x border-t border-border">
            {entries.map((entry, i) => (
              <FileRow key={entry.id} entry={entry} number={i + 1} onHash={() => void hash(entry)} onRemove={() => remove(entry.id)} />
            ))}
          </ol>
        </Panel>
      ) : null}
    </div>
  );
}

function FileRow({ entry, number, onHash, onRemove }: { entry: Entry; number: number; onHash: () => void; onRemove: () => void }) {
  const { file, report, problem, sha } = entry;
  const name = visibleName(file.name);
  const bytes = report?.head.subarray(0, SHOWN_BYTES);
  const runs = report?.kind?.group === "program" || report?.kind?.group === "script";
  return (
    <li className="flex gap-4 border-b border-border bg-card px-4 py-4">
      <span aria-hidden className="pt-1 font-mono text-sm text-muted-foreground">
        {String(number).padStart(2, "0")}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 break-all font-mono text-[13px]">
            <span data-testid="file-name">{name}</span>
            <span className="text-muted-foreground"> · {formatFileSize(file.size)}</span>
          </p>
          <Button variant="ghost" size="icon" aria-label={`Remove ${name}`} onClick={onRemove} className="size-8 shrink-0">
            <X />
          </Button>
        </div>

        {problem ? <Alert tone="warning">{problem}</Alert> : null}
        {!report && !problem ? <p className="text-sm text-muted-foreground">Reading…</p> : null}

        {report ? (
          <>
            <div>
              <p className="label-plate">The content is</p>
              <p className="break-words font-display text-2xl font-bold leading-tight" data-testid="file-type">
                {report.label}
              </p>
              <p className={cn("mt-1 break-words text-sm", report.fit === "mismatch" ? "border-l-4 border-l-marker pl-3 font-semibold" : "text-muted-foreground")}>{report.fitText}</p>
              {report.detail ? <p className="break-words text-sm text-muted-foreground">{report.detail}</p> : null}
            </div>

            {report.traps.length ? (
              <ul aria-label="What to look out for" className="flex flex-col gap-2">
                {report.traps.map((t) => (
                  <li key={t.id} className={cn("border-l-4 pl-3 text-sm", t.tone === "strong" ? "border-l-marker" : "border-dashed border-l-border")}>
                    <p className="break-words font-semibold">{t.title}</p>
                    <p className="break-words text-muted-foreground">{t.why}</p>
                  </li>
                ))}
              </ul>
            ) : null}

            {(report.suggestedName && !runs) || report.tool ? (
              <div className="flex flex-wrap gap-2">
                {report.suggestedName && !runs ? <DownloadButton data={file} filename={report.suggestedName} label={`Save with ${report.suggestedName.slice(report.suggestedName.lastIndexOf("."))}`} /> : null}
                {report.tool ? <OpenTool file={file} report={report} tool={report.tool} /> : null}
              </div>
            ) : null}

            <dl className="grid gap-x-6 gap-y-1 border-t border-border pt-3 text-sm sm:grid-cols-[7rem_1fr]">
              <dt className="label-plate pt-1">SHA-256</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-2">
                {typeof sha === "string" ? (
                  <>
                    <span className="min-w-0 break-all font-mono text-[13px]" data-testid="file-sha">
                      {sha}
                    </span>
                    <CopyButton text={sha} aria-label={`Copy SHA-256 of ${name}`} />
                  </>
                ) : typeof sha === "number" ? (
                  <span className="text-muted-foreground">Reading the file, {Math.floor(sha * 100)} of 100 done</span>
                ) : file.size > AUTO_HASH_BYTES ? (
                  <Button size="sm" variant="outline" onClick={onHash}>
                    Calculate, reads all {formatFileSize(file.size)}
                  </Button>
                ) : (
                  <span className="text-muted-foreground">Waiting</span>
                )}
              </dd>
              {bytes?.length ? (
                <>
                  <dt className="label-plate pt-1">First bytes</dt>
                  <dd className="min-w-0 font-mono text-[13px]">
                    <p className="break-words">{hexBytes(bytes)}</p>
                    <p className="text-muted-foreground [line-break:anywhere]">{asciiBytes(bytes)}</p>
                  </dd>
                </>
              ) : null}
            </dl>
          </>
        ) : null}
      </div>
    </li>
  );
}

function OpenTool({ file, report, tool }: { file: File; report: FileReport; tool: NonNullable<FileReport["tool"]> }) {
  const [busy, setBusy] = useState(false);
  const mime = MIME[report.kind?.id ?? ""];
  const label = `Open ${tool.label}`;
  // The names of some tools are longer than a phone is wide.
  const wraps = "h-auto min-h-8 max-w-full whitespace-normal py-1.5 text-left";
  if (!tool.handoff || !mime || file.size > MAX_HANDOFF_BYTES || !canHandOff()) {
    return (
      <a href={`/tools/${tool.slug}`} className={buttonClasses("outline", "sm", wraps)}>
        {label} <ArrowRight />
      </a>
    );
  }
  const open = async () => {
    setBusy(true);
    try {
      // The next tool goes by the ending, so a wrong or missing one is corrected on the way.
      const right = report.fit === "match" ? file.name : `${file.name.replace(/\.[^.]*$/u, "") || "file"}.${report.kind!.ext[0]}`;
      handOffFiles(tool.slug, [{ name: right, mime, bytes: new Uint8Array(await file.arrayBuffer()) }], { fromName: "File Type Checker" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" variant="outline" className={wraps} disabled={busy} onClick={open}>
      {label} with this file <ArrowRight />
    </Button>
  );
}
