"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

type PreviewState =
  | { kind: "text"; entry: ZipIndexEntry; text: string; data: Uint8Array }
  | { kind: "image"; entry: ZipIndexEntry; url: string; mime: string; data: Uint8Array };

const textDecoder = new TextDecoder("utf-8", { fatal: false });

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
      if (next.size > ZIP_LIMITS.maxArchiveBytes) {
        setFile(null);
        setError(`This archive is ${formatFileSize(next.size)}, which exceeds the 250 MB browser limit.`);
        return;
      }
      setLoading(true);
      try {
        const bytes = new Uint8Array(await next.arrayBuffer());
        const session = new ZipWorkerSession();
        sessionRef.current = session;
        const task = session.inspect(bytes);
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

  useIncomingFileHandoff((incoming) => {
    if (incoming[0]) void openArchive(incoming[0]);
  });

  const fileEntries = useMemo(() => (index ? index.entries.filter((e) => !e.isDirectory) : []), [index]);
  const safeFileEntries = useMemo(() => fileEntries.filter((e) => !e.refusedReason), [fileEntries]);
  const filteredEntries = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return fileEntries;
    return fileEntries.filter((e) => e.safePath.toLowerCase().includes(q));
  }, [fileEntries, filter]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllSafe = () => setSelectedIds(new Set(safeFileEntries.map((e) => e.id)));
  const clearSelection = () => setSelectedIds(new Set());

  const downloadSingle = async (entry: ZipIndexEntry) => {
    const session = sessionRef.current;
    if (!session || entry.refusedReason) return;
    setError(null);
    setCancelled(false);
    setBusyAction(`Extracting ${entry.downloadName}…`);
    try {
      const task = session.extractOne(entry.id);
      stopRef.current = task.cancel;
      const bytes = await task.promise;
      const { mime } = classifyZipPreview(entry.safePath, bytes.length);
      downloadBlob(bytes, entry.downloadName, mime);
    } catch (err) {
      if (err instanceof ZipAborted) setCancelled(true);
      else setError(errorMessage(err, `Could not extract ${entry.safePath}.`));
    } finally {
      stopRef.current = null;
      setBusyAction(null);
    }
  };

  const previewEntry = async (entry: ZipIndexEntry) => {
    const session = sessionRef.current;
    if (!session || entry.refusedReason) return;
    const info = classifyZipPreview(entry.safePath, entry.uncompressedSize);
    if (info.kind === "none") return;
    setError(null);
    setCancelled(false);
    setBusyAction(`Loading preview for ${entry.downloadName}…`);
    try {
      const task = session.extractOne(entry.id);
      stopRef.current = task.cancel;
      const bytes = await task.promise;
      revokePreview();
      if (info.kind === "text") {
        setPreview({ kind: "text", entry, text: textDecoder.decode(bytes), data: bytes });
      } else if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: info.mime });
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setPreview({ kind: "image", entry, url, mime: info.mime, data: bytes });
      }
    } catch (err) {
      if (err instanceof ZipAborted) setCancelled(true);
      else setError(errorMessage(err, `Could not preview ${entry.safePath}.`));
    } finally {
      stopRef.current = null;
      setBusyAction(null);
    }
  };

  const downloadMany = async (ids: number[], suffix: string) => {
    const session = sessionRef.current;
    if (!session || !file || ids.length === 0) return;
    setError(null);
    setCancelled(false);
    setBusyAction(`Extracting ${pluralize(ids.length, "file")}…`);
    setProgress({ done: 0, total: ids.length });
    try {
      const task = session.extractMany(ids, setProgress);
      stopRef.current = task.cancel;
      const bundle = await task.promise;
      downloadBlob(bundle.data, `${baseName(file.name)}-${suffix}.zip`, "application/zip");
    } catch (err) {
      if (err instanceof ZipAborted) setCancelled(true);
      else setError(errorMessage(err, "Could not extract the selected files."));
    } finally {
      stopRef.current = null;
      setBusyAction(null);
      setProgress(null);
    }
  };

  const selectedSafeIds = useMemo(
    () => safeFileEntries.filter((e) => selectedIds.has(e.id)).map((e) => e.id),
    [safeFileEntries, selectedIds],
  );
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
          maxSizeMB={250}
          label={loading ? "Reading archive…" : "Drop a ZIP file here, or click to browse"}
          hint="Reads the central directory in this browser tab without uploading anything. Up to 250 MB."
          disabled={loading}
          onReject={setError}
          onFiles={([f]) => f && void openArchive(f)}
        />
      )}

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
              {pluralize(nonEncryptedRefused, "entry")} were blocked for safety (compression ratio over {ZIP_LIMITS.maxCompressionRatio}×, file over 128 MB or unsupported compression method).
            </Alert>
          ) : null}

          {index.traversalCount > 0 ? (
            <Alert tone="info" title="Unsafe paths neutralized">
              {pluralize(index.traversalCount, "entry")} contained parent-folder traversal (<code>..</code>), leading slashes or drive letters. Those segments were stripped from displayed and downloaded names.
            </Alert>
          ) : null}

          {index.exceedsTotalLimit ? (
            <Alert tone="warning" title="Archive exceeds total extraction limit">
              Total uncompressed size exceeds the 256 MB browser safety cap. Download individual files instead of extracting everything at once.
            </Alert>
          ) : null}

          {preview ? (
            <Panel title={`Preview: ${preview.entry.safePath}`}>
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs text-muted-foreground">
                    {formatFileSize(preview.data.length)}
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
                <Button type="button" variant="outline" size="sm" onClick={clearSelection} disabled={selectedSafeIds.length === 0}>
                  Select none
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={!!busyAction || selectedSafeIds.length === 0}
                  onClick={() => void downloadMany(selectedSafeIds, "selected")}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden /> Download selected ({formatInt(selectedSafeIds.length)})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!!busyAction || safeFileEntries.length === 0 || index.exceedsTotalLimit}
                  onClick={() => void downloadMany(safeFileEntries.map((e) => e.id), "extracted")}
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
                {filteredEntries.map((entry) => {
                  const previewInfo = entry.refusedReason ? { kind: "none" as const } : classifyZipPreview(entry.safePath, entry.uncompressedSize);
                  const isChecked = selectedIds.has(entry.id);
                  const slash = entry.safePath.lastIndexOf("/");
                  const dirPart = slash >= 0 ? entry.safePath.slice(0, slash + 1) : "";
                  const filePart = slash >= 0 ? entry.safePath.slice(slash + 1) : entry.safePath;
                  return (
                    <li key={entry.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!!entry.refusedReason}
                        aria-label={`Select ${entry.safePath}`}
                        onChange={() => toggleSelect(entry.id)}
                        className="h-4 w-4 accent-foreground"
                      />
                      <span className="text-muted-foreground" aria-hidden>
                        {entry.refusedReason ? (
                          <ShieldAlert className="h-4 w-4 text-destructive" />
                        ) : previewInfo.kind === "image" ? (
                          <ImageIcon className="h-4 w-4" />
                        ) : dirPart ? (
                          <Folder className="h-4 w-4" />
                        ) : (
                          <FileText className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-xs text-foreground">
                          {dirPart ? <span className="text-muted-foreground">{dirPart}</span> : null}
                          {filePart}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{formatFileSize(entry.uncompressedSize)}</span>
                          <span>· packed {formatFileSize(entry.compressedSize)}</span>
                          {entry.hadTraversal ? <Badge>Path cleaned</Badge> : null}
                          {entry.refusedReason ? <span className="text-destructive">{entry.refusedReason}</span> : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {previewInfo.kind !== "none" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!!busyAction}
                            aria-label={`Preview ${entry.safePath}`}
                            onClick={() => void previewEntry(entry)}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden /> Preview
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!!busyAction || !!entry.refusedReason}
                          aria-label={`Download ${entry.safePath}`}
                          onClick={() => void downloadSingle(entry)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden /> Download
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
