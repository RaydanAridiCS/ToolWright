"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  formatFileSize,
} from "@toolwright/ui";
import {
  ZIP_LEVELS,
  ZIP_LIMITS,
  type ZipCompressionLevel,
  type ZipCreateResult,
} from "@toolwright/core/zip-files";
import { ZipAborted, ZipWorkerSession, type ZipProgress } from "../../shared/zip-archive-client";
import { JobError, RunButton, RunProgress, useJob } from "../../shared/pdf-ui";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

interface PendingFile {
  id: string;
  file: File;
  entryName: string;
}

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

export default function Tool() {
  const [items, setItems] = useState<PendingFile[]>([]);
  const [level, setLevel] = useState<ZipCompressionLevel>(6);
  const [archiveName, setArchiveName] = useState("archive.zip");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ZipProgress | null>(null);
  const [cancelled, setCancelled] = useState(false);

  const job = useJob<ZipCreateResult>();
  const sessionRef = useRef<ZipWorkerSession | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const nextIdRef = useRef(1);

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
      job.reset();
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
    [job],
  );

  useIncomingFileHandoff((incoming) => addFiles(incoming));

  const removeItem = (id: string) => {
    job.reset();
    setCancelled(false);
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const renameItem = (id: string, entryName: string) => {
    job.reset();
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, entryName } : item)));
  };

  const clearAll = () => {
    release();
    setItems([]);
    setRejectError(null);
    setProgress(null);
    setCancelled(false);
    setArchiveName("archive.zip");
    job.reset();
  };

  const totalInputBytes = items.reduce((sum, item) => sum + item.file.size, 0);
  const overLimit = totalInputBytes > ZIP_LIMITS.maxArchiveBytes || items.length > ZIP_LIMITS.maxEntries;

  const createArchive = () => {
    if (items.length === 0 || overLimit) return;
    setRejectError(null);
    setCancelled(false);
    setProgress({ done: 0, total: items.length });

    job.run(async () => {
      try {
        const entries = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i]!;
          const bytes = new Uint8Array(await item.file.arrayBuffer());
          entries.push({ name: item.entryName.trim() || item.file.name, data: bytes });
        }
        const session = sessionRef.current ?? (sessionRef.current = new ZipWorkerSession());
        const task = session.build(entries, level, setProgress);
        stopRef.current = task.cancel;
        return await task.promise;
      } catch (err) {
        if (err instanceof ZipAborted) {
          setCancelled(true);
          return null as unknown as ZipCreateResult;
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
          maxSizeMB={250}
          label="Drop files here, or click to browse"
          hint="Files are compressed in this browser tab and never uploaded. Up to 250 MB total."
          disabled={job.busy}
          onReject={setRejectError}
          onFiles={addFiles}
        />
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
              addFiles(list);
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
              Total size is {formatFileSize(totalInputBytes)}, which exceeds the 250 MB browser limit. Remove some files or split them into two archives.
            </Alert>
          ) : null}
          {items.length > ZIP_LIMITS.maxEntries ? (
            <Alert tone="error">
              Too many files ({formatInt(items.length)}). Up to {formatInt(ZIP_LIMITS.maxEntries)} entries are supported in one archive.
            </Alert>
          ) : null}

          <Panel title={`Files to archive (${formatInt(items.length)})`}>
            <ul className="flex max-h-80 flex-col divide-y divide-border overflow-auto">
              {items.map((item, idx) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="w-8 font-mono text-xs text-muted-foreground">{String(idx + 1).padStart(2, "0")}</span>
                  <div className="min-w-0 flex-1">
                    <Input
                      aria-label={`Archive path for ${item.file.name}`}
                      value={item.entryName}
                      onChange={(e) => renameItem(item.id, e.target.value)}
                      mono
                      disabled={job.busy}
                    />
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">{formatFileSize(item.file.size)}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={job.busy}
                    aria-label={`Remove ${item.file.name}`}
                    onClick={() => removeItem(item.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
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
              total={progress?.total ?? items.length}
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
              data={result.data}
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
