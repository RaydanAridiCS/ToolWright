"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { FolderUp, Trash2 } from "lucide-react";
import {
  Alert,
  Button,
  DownloadButton,
  Field,
  FileDropzone,
  Input,
  Panel,
  ResultSlab,
  SegmentedControl,
  Stat,
  StatGrid,
  baseName,
  cn,
  formatFileSize,
} from "@toolwright/ui";
import { ZIP_LEVELS, ZIP_LIMITS, type ZipCompressionLevel } from "@toolwright/core/zip-files";
import { ZipAborted, ZipWorkerSession, type ZipProgress } from "../../shared/zip-archive-client";
import type { BuiltZip } from "../../shared/zip-archive-job";
import { JobError, RunButton, RunProgress, useJob } from "../../shared/pdf-ui";
import { BigFileQuestion, useBigFileGate } from "../../shared/big-file";
import { LONG_LIST_ITEM, useNear } from "../../shared/long-list";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

interface PendingFile {
  id: string;
  file: File;
  entryName: string;
}

const MAX_MB = ZIP_LIMITS.maxArchiveBytes / (1024 * 1024);

const LEVEL_OPTIONS = ZIP_LEVELS.map((item) => ({
  value: String(item.level) as "0" | "1" | "6" | "9",
  label: item.level === 0 ? "Store" : item.label,
}));

function initialEntryName(file: File): string {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return rel && rel.trim().length > 0 ? rel : file.name;
}

function safeArchiveFilename(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/:*?"<>|]/g, "-");
  if (!cleaned) return "archive.zip";
  return cleaned.toLowerCase().endsWith(".zip") ? cleaned : `${cleaned}.zip`;
}

const FileRow = memo(function FileRow({ item, number, onRename, onRemove }: { item: PendingFile; number: number; onRename: (id: string, name: string) => void; onRemove: (id: string) => void }) {
  const row = useRef<HTMLLIElement>(null);
  const near = useNear(row);
  return (
    <li ref={row} className={cn("flex flex-wrap items-center gap-3 py-2.5 [contain-intrinsic-height:auto_60px] first:pt-0 last:pb-0", LONG_LIST_ITEM)}>
      <span className="w-8 font-mono text-xs text-muted-foreground">{String(number).padStart(2, "0")}</span>
      <div className="min-w-0 flex-1">
        <Input aria-label={`Archive path for ${item.file.name}`} value={item.entryName} onChange={(e) => onRename(item.id, e.target.value)} mono />
      </div>
      <span className="font-mono text-xs text-muted-foreground">{formatFileSize(item.file.size)}</span>
      <Button type="button" variant="outline" size="sm" className="min-w-9" aria-label={`Remove ${item.file.name}`} onClick={() => onRemove(item.id)}>
        {near ? <Trash2 className="h-3.5 w-3.5" aria-hidden /> : null}
      </Button>
    </li>
  );
});

export default function Tool() {
  const [items, setItems] = useState<PendingFile[]>([]);
  const [level, setLevel] = useState<ZipCompressionLevel>(6);
  const [archiveName, setArchiveName] = useState("archive.zip");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ZipProgress | null>(null);
  const [cancelled, setCancelled] = useState(false);

  const job = useJob<BuiltZip>();
  const { reset } = job;
  const sessionRef = useRef<ZipWorkerSession | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const nextIdRef = useRef(1);
  const gate = useBigFileGate("zip");

  const release = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    sessionRef.current?.dispose();
    sessionRef.current = null;
  }, []);

  useEffect(() => release, [release]);

  const addFiles = useCallback(
    (incoming: File[]) => {
      if (incoming.length === 0) return;
      setRejectError(null);
      setCancelled(false);
      reset();
      setItems((prev) => {
        const added: PendingFile[] = incoming.map((file) => ({
          id: `f-${nextIdRef.current++}`,
          file,
          entryName: initialEntryName(file),
        }));
        const next = [...prev, ...added];
        if (prev.length === 0 && added.length > 0) {
          const first = added[0]!;
          const topFolder = first.entryName.includes("/") ? first.entryName.split("/")[0] : baseName(first.file.name);
          if (topFolder) setArchiveName(`${topFolder}.zip`);
        }
        return next;
      });
    },
    [reset],
  );


  const removeItem = useCallback(
    (id: string) => {
      reset();
      setCancelled(false);
      setItems((prev) => prev.filter((item) => item.id !== id));
    },
    [reset],
  );

  const renameItem = useCallback(
    (id: string, entryName: string) => {
      reset();
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, entryName } : item)));
    },
    [reset],
  );

  const clearAll = () => {
    release();
    gate.dismiss();
    setItems([]);
    setRejectError(null);
    setProgress(null);
    setCancelled(false);
    setArchiveName("archive.zip");
    job.reset();
  };

  const totalInputBytes = items.reduce((sum, item) => sum + item.file.size, 0);
  const offerFiles = (incoming: File[]) => {
    const refused = gate.admit(incoming, addFiles, totalInputBytes);
    if (refused.length > 0) setRejectError(refused.join(" "));
  };
  useIncomingFileHandoff(offerFiles, { maxMB: MAX_MB, onReject: setRejectError });

  const overLimit = totalInputBytes > ZIP_LIMITS.maxArchiveBytes || items.length > ZIP_LIMITS.maxEntries;

  const createArchive = () => {
    if (items.length === 0 || overLimit) return;
    setRejectError(null);
    setCancelled(false);
    setProgress({ done: 0, total: totalInputBytes });

    job.run(async () => {
      try {
        const session = sessionRef.current ?? (sessionRef.current = new ZipWorkerSession());
        const files = items.map((item) => ({ name: item.entryName.trim() || item.file.name, file: item.file }));
        const task = session.build(files, level, setProgress);
        stopRef.current = task.cancel;
        return await task.promise;
      } catch (err) {
        if (err instanceof ZipAborted) {
          setCancelled(true);
          return null as unknown as BuiltZip;
        }
        throw new Error(errorMessage(err, "Could not build the ZIP archive."));
      } finally {
        stopRef.current = null;
        setProgress(null);
      }
    });
  };

  const result = job.result;
  const savedFraction = result && result.totalInputBytes > 0 ? (result.totalInputBytes - result.outputBytes) / result.totalInputBytes : 0;
  const outputFilename = safeArchiveFilename(archiveName);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <FileDropzone
          multiple
          maxSizeMB={MAX_MB}
          label="Drop files here, or click to browse"
          hint={`Files are compressed in this browser tab and never uploaded. Up to ${MAX_MB} MB total.`}
          disabled={job.busy}
          onReject={setRejectError}
          onFiles={offerFiles}
        />
        <BigFileQuestion gate={gate} />
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={folderInputRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is supported by Chromium, Firefox and Safari for folder selection
            webkitdirectory=""
            className="hidden"
            aria-label="Choose a folder to zip"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              offerFiles(list);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={job.busy}
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderUp className="h-4 w-4" aria-hidden /> Add folder
          </Button>
          {items.length > 0 ? (
            <Button type="button" variant="outline" size="sm" disabled={job.busy} onClick={clearAll}>
              Clear all
            </Button>
          ) : null}
        </div>
      </div>

      <JobError error={rejectError} />

      {items.length > 0 ? (
        <>
          <StatGrid>
            <Stat label="Files" value={formatInt(items.length)} />
            <Stat label="Total size" value={formatFileSize(totalInputBytes)} />
            <Stat label="Compression" value={ZIP_LEVELS.find((l) => l.level === level)?.label ?? "Balanced"} />
          </StatGrid>

          {totalInputBytes > ZIP_LIMITS.maxArchiveBytes ? (
            <Alert tone="error">
              Total size is {formatFileSize(totalInputBytes)}, which exceeds the {MAX_MB} MB browser limit. Remove some files or split them into two archives.
            </Alert>
          ) : null}
          {items.length > ZIP_LIMITS.maxEntries ? (
            <Alert tone="error">
              Too many files ({formatInt(items.length)}). Up to {formatInt(ZIP_LIMITS.maxEntries)} entries are supported in one archive.
            </Alert>
          ) : null}

          <Panel title={`Files to archive (${formatInt(items.length)})`}>
            {/* Switches every row off while the archive is made, without drawing thousands of rows again. */}
            <fieldset disabled={job.busy} className="contents">
              <ul className="flex max-h-80 flex-col divide-y divide-border overflow-auto">
                {items.map((item, i) => (
                  <FileRow key={item.id} item={item} number={i + 1} onRename={renameItem} onRemove={removeItem} />
                ))}
              </ul>
            </fieldset>
          </Panel>

          <div className="flex flex-col gap-4 border border-border bg-card p-4">
            <SegmentedControl
              label="Compression level"
              value={String(level) as "0" | "1" | "6" | "9"}
              onValueChange={(val) => {
                job.reset();
                setLevel(Number(val) as ZipCompressionLevel);
              }}
              options={LEVEL_OPTIONS}
            />
            <p className="text-xs text-muted-foreground">
              Store (0) packs already-compressed files like JPG, PNG, MP4 or PDF fastest. Balanced (6) is best for text, code and documents.
            </p>
            <Field label="Archive file name" hint="Saved directly to your device with a .zip extension.">
              {(id) => (
                <Input
                  id={id}
                  value={archiveName}
                  onChange={(e) => setArchiveName(e.target.value)}
                  placeholder="archive.zip"
                  mono
                  disabled={job.busy}
                />
              )}
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <RunButton busy={job.busy} disabled={overLimit} onClick={createArchive}>
              Create ZIP
            </RunButton>
            {job.busy ? (
              <Button type="button" variant="outline" size="lg" onClick={() => stopRef.current?.()}>
                Cancel
              </Button>
            ) : null}
          </div>

          {job.busy ? (
            <RunProgress
              label={`Archiving ${pluralize(items.length, "file")}…`}
              done={progress?.done ?? 0}
              total={progress?.total ?? 0}
            />
          ) : null}
        </>
      ) : null}

      <JobError error={job.error} />
      {cancelled ? <Alert tone="info">Cancelled. Your files are untouched.</Alert> : null}

      {result ? (
        <>
          <ResultSlab
            label="ZIP archive ready"
            value={`${formatFileSize(result.totalInputBytes)} → ${formatFileSize(result.outputBytes)}`}
            note={
              savedFraction > 0.005
                ? `−${Math.round(savedFraction * 100)}% smaller · ${pluralize(result.entryCount, "file")}`
                : `${pluralize(result.entryCount, "file")} packed (input was already compressed or tiny)`
            }
            valueTestId="zip-result-size"
            size="md"
          />
          <div className="flex flex-wrap items-center justify-between gap-4 border border-l-4 border-foreground border-l-success bg-card p-4 shadow-md">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{outputFilename}</p>
              <p className="text-sm text-muted-foreground">
                {pluralize(result.entryCount, "file")} · {formatFileSize(result.outputBytes)}
              </p>
            </div>
            <DownloadButton
              data={result.blob}
              filename={outputFilename}
              mime="application/zip"
              variant="primary"
              size="md"
              label="Download ZIP"
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
