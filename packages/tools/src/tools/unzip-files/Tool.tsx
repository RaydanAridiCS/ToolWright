"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, FileText, Folder, Image as ImageIcon, ShieldAlert, X } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  CopyButton,
  DownloadButton,
  Field,
  FileDropzone,
  FileListItem,
  Input,
  Panel,
  Stat,
  StatGrid,
  baseName,
  cn,
  downloadBlob,
  formatFileSize,
} from "@toolwright/ui";
import {
  ZIP_LIMITS,
  classifyZipPreview,
  type ZipArchiveIndex,
  type ZipIndexEntry,
} from "@toolwright/core/zip-files";
import { ZipAborted, ZipWorkerSession, type ZipProgress } from "../../shared/zip-archive-client";
import { JobError, RunProgress } from "../../shared/pdf-ui";
import { BigFileQuestion, useBigFileGate } from "../../shared/big-file";
import { LONG_LIST_ITEM, useNear } from "../../shared/long-list";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

type PreviewState =
  | { kind: "text"; entry: ZipIndexEntry; text: string; data: Blob }
  | { kind: "image"; entry: ZipIndexEntry; url: string; mime: string; data: Blob };

const MB = 1024 * 1024;
const MAX_MB = ZIP_LIMITS.maxArchiveBytes / MB;

interface EntryRowProps {
  entry: ZipIndexEntry;
  checked: boolean;
  busy: boolean;
  onToggle: (id: number) => void;
  onPreview: (entry: ZipIndexEntry) => void;
  onDownload: (entry: ZipIndexEntry) => void;
}

const EntryRow = memo(function EntryRow({ entry, checked, busy, onToggle, onPreview, onDownload }: EntryRowProps) {
  const row = useRef<HTMLLIElement>(null);
  const near = useNear(row);
  const previewKind = entry.refusedReason ? "none" : classifyZipPreview(entry.safePath, entry.uncompressedSize).kind;
  const nameAt = entry.safePath.lastIndexOf("/") + 1;
  const folder = entry.safePath.slice(0, nameAt);
  const Icon = entry.refusedReason ? ShieldAlert : previewKind === "image" ? ImageIcon : folder ? Folder : FileText;
  return (
    <li ref={row} className={cn("flex flex-wrap items-center gap-3 py-2.5 text-sm [contain-intrinsic-height:auto_57px]", LONG_LIST_ITEM)}>
      <input
        type="checkbox"
        checked={checked}
        disabled={!!entry.refusedReason}
        aria-label={`Select ${entry.safePath}`}
        onChange={() => onToggle(entry.id)}
        className="h-4 w-4 accent-foreground"
      />
      <span className="size-4 text-muted-foreground" aria-hidden>
        {near ? <Icon className={cn("size-4", entry.refusedReason && "text-destructive")} /> : null}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-xs text-foreground">
          {folder ? <span className="text-muted-foreground">{folder}</span> : null}
          {entry.safePath.slice(nameAt)}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{formatFileSize(entry.uncompressedSize)}</span>
          <span>· packed {formatFileSize(entry.compressedSize)}</span>
          {entry.hadTraversal ? <Badge>Path cleaned</Badge> : null}
          {entry.refusedReason ? <span className="text-destructive">{entry.refusedReason}</span> : null}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {previewKind !== "none" ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} aria-label={`Preview ${entry.safePath}`} onClick={() => onPreview(entry)}>
            {near ? <Eye className="h-3.5 w-3.5" aria-hidden /> : null} Preview
          </Button>
        ) : null}
        <Button type="button" variant="outline" size="sm" disabled={busy || !!entry.refusedReason} aria-label={`Download ${entry.safePath}`} onClick={() => onDownload(entry)}>
          {near ? <Download className="h-3.5 w-3.5" aria-hidden /> : null} Download
        </Button>
      </div>
    </li>
  );
});

export default function Tool() {
  const [file, setFile] = useState<File | null>(null);
  const [index, setIndex] = useState<ZipArchiveIndex | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [progress, setProgress] = useState<ZipProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [filter, setFilter] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const sessionRef = useRef<ZipWorkerSession | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreview(null);
  }, []);

  const release = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    sessionRef.current?.dispose();
    sessionRef.current = null;
    revokePreview();
  }, [revokePreview]);

  useEffect(() => release, [release]);

  const clear = useCallback(() => {
    release();
    setFile(null);
    setIndex(null);
    setError(null);
    setCancelled(false);
    setBusyAction(null);
    setProgress(null);
    setFilter("");
    setSelectedIds(new Set());
  }, [release]);

  const openArchive = useCallback(
    async (next: File) => {
      release();
      setFile(next);
      setIndex(null);
      setError(null);
      setCancelled(false);
      setFilter("");
      setSelectedIds(new Set());
      setLoading(true);
      try {
        const session = new ZipWorkerSession();
        sessionRef.current = session;
        const task = session.inspect(next);
        stopRef.current = task.cancel;
        const parsed = await task.promise;
        setIndex(parsed);
        const safeIds = new Set(parsed.entries.filter((e) => !e.isDirectory && !e.refusedReason).map((e) => e.id));
        setSelectedIds(safeIds);
      } catch (err) {
        if (err instanceof ZipAborted) {
          setCancelled(true);
        } else {
          setFile(null);
          setError(errorMessage(err, "This ZIP archive could not be opened."));
        }
      } finally {
        stopRef.current = null;
        setLoading(false);
      }
    },
    [release],
  );

  const gate = useBigFileGate("zip");
  const offerFile = ([next]: File[]) => {
    if (!next) return;
    setError(null);
    const [refused] = gate.admit([next], () => void openArchive(next));
    if (refused) setError(refused);
  };
  useIncomingFileHandoff(offerFile, { maxMB: MAX_MB, onReject: setError });

  const fileEntries = useMemo(() => (index ? index.entries.filter((e) => !e.isDirectory) : []), [index]);
  const safeFileEntries = useMemo(() => fileEntries.filter((e) => !e.refusedReason), [fileEntries]);
  const filteredEntries = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return fileEntries;
    return fileEntries.filter((e) => e.safePath.toLowerCase().includes(q));
  }, [fileEntries, filter]);

  const toggleSelect = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAllSafe = () => setSelectedIds(new Set(safeFileEntries.map((e) => e.id)));
  const clearSelection = () => setSelectedIds(new Set());

  const downloadSingle = useCallback(async (entry: ZipIndexEntry) => {
    const session = sessionRef.current;
    if (!session || !file || entry.refusedReason) return;
    setError(null);
    setCancelled(false);
    setBusyAction(`Extracting ${entry.downloadName}…`);
    try {
      const task = session.extractOne(file, entry, setProgress);
      stopRef.current = task.cancel;
      downloadBlob(await task.promise, entry.downloadName);
    } catch (err) {
      if (err instanceof ZipAborted) setCancelled(true);
      else setError(errorMessage(err, `Could not extract ${entry.safePath}.`));
    } finally {
      stopRef.current = null;
      setBusyAction(null);
      setProgress(null);
    }
  }, [file]);

  const previewEntry = useCallback(async (entry: ZipIndexEntry) => {
    const session = sessionRef.current;
    if (!session || !file || entry.refusedReason) return;
    const info = classifyZipPreview(entry.safePath, entry.uncompressedSize);
    if (info.kind === "none") return;
    setError(null);
    setCancelled(false);
    setBusyAction(`Loading preview for ${entry.downloadName}…`);
    try {
      const task = session.extractOne(file, entry);
      stopRef.current = task.cancel;
      const content = await task.promise;
      const text = info.kind === "text" ? await content.text() : null;
      revokePreview();
      if (text !== null) {
        setPreview({ kind: "text", entry, text, data: content });
      } else if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        const url = URL.createObjectURL(content);
        previewUrlRef.current = url;
        setPreview({ kind: "image", entry, url, mime: info.mime, data: content });
      }
    } catch (err) {
      if (err instanceof ZipAborted) setCancelled(true);
      else setError(errorMessage(err, `Could not preview ${entry.safePath}.`));
    } finally {
      stopRef.current = null;
      setBusyAction(null);
    }
  }, [file, revokePreview]);

  const downloadMany = async (entries: ZipIndexEntry[], suffix: string) => {
    const session = sessionRef.current;
    if (!session || !file || entries.length === 0) return;
    setError(null);
    setCancelled(false);
    setBusyAction(`Extracting ${pluralize(entries.length, "file")}…`);
    try {
      const task = session.extractMany(file, entries, setProgress);
      stopRef.current = task.cancel;
      const bundle = await task.promise;
      downloadBlob(bundle.blob, `${baseName(file.name)}-${suffix}.zip`, "application/zip");
    } catch (err) {
      if (err instanceof ZipAborted) setCancelled(true);
      else setError(errorMessage(err, "Could not extract the selected files."));
    } finally {
      stopRef.current = null;
      setBusyAction(null);
      setProgress(null);
    }
  };

  const selectedSafeEntries = useMemo(() => safeFileEntries.filter((e) => selectedIds.has(e.id)), [safeFileEntries, selectedIds]);
  const nonEncryptedRefused = index ? index.refusedCount - index.encryptedCount : 0;

  return (
    <div className="flex flex-col gap-5">
      {file ? (
        <ul>
          <FileListItem
            name={file.name}
            size={file.size}
            detail={index ? pluralize(index.fileCount, "file") : loading ? "Reading directory…" : undefined}
            onRemove={clear}
          />
        </ul>
      ) : (
        <FileDropzone
          accept=".zip,application/zip,application/x-zip-compressed"
          maxSizeMB={MAX_MB}
          label={loading ? "Reading archive…" : "Drop a ZIP file here, or click to browse"}
          hint={`Reads the central directory in this browser tab without uploading anything. Up to ${MAX_MB} MB.`}
          disabled={loading}
          onReject={setError}
          onFiles={offerFile}
        />
      )}
      <BigFileQuestion gate={gate} />

      <JobError error={error} />
      {cancelled ? <Alert tone="info">Cancelled. Your archive is untouched.</Alert> : null}

      {loading || busyAction ? (
        <div className="flex flex-col gap-3">
          <RunProgress
            label={busyAction ?? "Reading central directory…"}
            done={progress?.done ?? 0}
            total={progress?.total ?? 0}
          />
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => stopRef.current?.()}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {index ? (
        <>
          <StatGrid>
            <Stat label="Archive size" value={formatFileSize(index.archiveBytes)} />
            <Stat label="Files" value={formatInt(index.fileCount)} />
            <Stat label="Uncompressed" value={formatFileSize(index.totalUncompressedBytes)} />
            <Stat label="Folders" value={formatInt(index.directoryCount)} />
          </StatGrid>

          {index.encryptedCount > 0 ? (
            <Alert tone="warning" title="Password-protected entries found">
              {pluralize(index.encryptedCount, "entry")} in this archive use encryption (ZipCrypto or AES). Password-protected ZIP files are not supported and cannot be extracted here.
            </Alert>
          ) : null}

          {nonEncryptedRefused > 0 ? (
            <Alert tone="error" title="Unsafe or unsupported entries refused">
              {pluralize(nonEncryptedRefused, "entry")} were blocked for safety (compression ratio over {ZIP_LIMITS.maxCompressionRatio}×, file over {ZIP_LIMITS.maxEntryBytes / MB} MB or unsupported compression method).
            </Alert>
          ) : null}

          {index.traversalCount > 0 ? (
            <Alert tone="info" title="Unsafe paths neutralized">
              {pluralize(index.traversalCount, "entry")} contained parent-folder traversal (<code>..</code>), leading slashes or drive letters. Those segments were stripped from displayed and downloaded names.
            </Alert>
          ) : null}

          {index.exceedsTotalLimit ? (
            <Alert tone="warning" title="Archive exceeds total extraction limit">
              Total uncompressed size exceeds the {ZIP_LIMITS.maxTotalExtractedBytes / MB} MB browser safety cap. Download individual files instead of extracting everything at once.
            </Alert>
          ) : null}

          {preview ? (
            <Panel title={`Preview: ${preview.entry.safePath}`}>
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs text-muted-foreground">
                    {formatFileSize(preview.data.size)}
                    {preview.kind === "text" ? " · shown as plain text" : ""}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {preview.kind === "text" ? <CopyButton text={preview.text} label="Copy text" /> : null}
                    <DownloadButton
                      data={preview.data}
                      filename={preview.entry.downloadName}
                      mime={preview.kind === "image" ? preview.mime : "text/plain; charset=utf-8"}
                      size="sm"
                      label="Download"
                    />
                    <Button type="button" variant="outline" size="sm" onClick={revokePreview} aria-label="Close preview">
                      <X className="h-3.5 w-3.5" aria-hidden /> Close
                    </Button>
                  </div>
                </div>
                {preview.kind === "text" ? (
                  <pre className="max-h-80 overflow-auto border border-border bg-background p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
                    {preview.text}
                  </pre>
                ) : (
                  <div className="flex justify-center border border-border bg-background p-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={preview.url}
                      alt={`Preview of ${preview.entry.downloadName}`}
                      className="max-h-80 max-w-full object-contain"
                    />
                  </div>
                )}
              </div>
            </Panel>
          ) : null}

          <div className="flex flex-col gap-3 border border-border bg-card p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <Field label="Filter files" className="min-w-[14rem] flex-1">
                {(id) => (
                  <Input
                    id={id}
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Filter by file name or folder…"
                  />
                )}
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={selectAllSafe} disabled={safeFileEntries.length === 0}>
                  Select all ({formatInt(safeFileEntries.length)})
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={clearSelection} disabled={selectedSafeEntries.length === 0}>
                  Select none
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={!!busyAction || selectedSafeEntries.length === 0}
                  onClick={() => void downloadMany(selectedSafeEntries, "selected")}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden /> Download selected ({formatInt(selectedSafeEntries.length)})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!!busyAction || safeFileEntries.length === 0 || index.exceedsTotalLimit}
                  onClick={() => void downloadMany(safeFileEntries, "extracted")}
                >
                  Download all
                </Button>
              </div>
            </div>

            {filteredEntries.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                {fileEntries.length === 0 ? "This archive contains no files." : "No files match your filter."}
              </p>
            ) : (
              <ul className="max-h-[28rem] divide-y divide-border overflow-auto border-t border-border">
                {filteredEntries.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} checked={selectedIds.has(entry.id)} busy={!!busyAction} onToggle={toggleSelect} onPreview={previewEntry} onDownload={downloadSingle} />
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
