"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Trash2, X } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  DownloadButton,
  Field,
  FileDropzone,
  Panel,
  Toggle,
  formatFileSize,
} from "@toolwright/ui";
import { checkBatchCount } from "@toolwright/core/file-limits";
import {
  HEIC_LIMITS,
  buildHeicOutputName,
  type HeicOutputFormat,
} from "@toolwright/core/heic-to-jpg";
import { convertHeicFile, resetHeicWorker, type HeicDecoderEngine } from "../../shared/heic-decode";
import { ContinueWithImage, type ContinueWithImageItem } from "../../shared/image-handoff-ui";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { BigFileQuestion, deviceHint, useBigFileGate } from "../../shared/big-file";
import { errorMessage } from "../../shared/format";
import { useResultsZip } from "../../shared/use-results-zip";

interface ConvertedItem {
  id: string;
  sourceFile: File;
  outputName: string;
  status: "pending" | "working" | "done" | "error" | "cancelled";
  blob?: Blob;
  previewUrl?: string;
  width?: number;
  height?: number;
  mime?: "image/jpeg" | "image/png";
  engine?: HeicDecoderEngine;
  metadataKept?: boolean;
  metadataNote?: string;
  error?: string;
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function Tool() {
  const [format, setFormat] = useState<HeicOutputFormat>("jpeg");
  const [qualityPct, setQualityPct] = useState<number>(90);
  const [keepMetadata, setKeepMetadata] = useState<boolean>(false);
  const [files, setFiles] = useState<File[]>([]);
  const [items, setItems] = useState<ConvertedItem[]>([]);
  const [working, setWorking] = useState<boolean>(false);
  const [batchWarning, setBatchWarning] = useState<string | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const runCounterRef = useRef<number>(0);
  const urlsRef = useRef<string[]>([]);

  const revokeAllUrls = useCallback(() => {
    for (const url of urlsRef.current) {
      URL.revokeObjectURL(url);
    }
    urlsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      revokeAllUrls();
      resetHeicWorker();
    };
  }, [revokeAllUrls]);

  const { ask, dismiss, question } = useBigFileGate();

  /** Every way in goes through this: too many files are cut off, and many are asked about. */
  const offerFiles = useCallback(
    (combined: File[]) => {
      setDropError(null);
      setBatchWarning(
        combined.length > HEIC_LIMITS.maxFiles
          ? `Kept the first ${HEIC_LIMITS.maxFiles} files. Split larger sets into batches of ${HEIC_LIMITS.maxFiles} to stay within browser memory.`
          : null,
      );
      dismiss();
      const fitting = combined.slice(0, HEIC_LIMITS.maxFiles);
      const { warn } = checkBatchCount(fitting.length, HEIC_LIMITS.warnFiles, deviceHint());
      if (warn) ask(warn, () => setFiles(fitting));
      else setFiles(fitting);
    },
    [ask, dismiss],
  );

  useIncomingFileHandoff(offerFiles, { maxMB: HEIC_LIMITS.maxFileBytes / 1048576, onReject: setDropError });

  const runConversion = useCallback(
    async (
      sourceFiles: File[],
      opts: { format: HeicOutputFormat; quality: number; keepMetadata: boolean },
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const runId = ++runCounterRef.current;

      revokeAllUrls();
      if (sourceFiles.length === 0) {
        setItems([]);
        setWorking(false);
        return;
      }

      const usedNames = new Set<string>();
      const initial: ConvertedItem[] = sourceFiles.map((file) => ({
        id: makeId(),
        sourceFile: file,
        outputName: buildHeicOutputName(file.name, opts.format, usedNames),
        status: "pending",
      }));
      setItems(initial);
      setWorking(true);

      for (let i = 0; i < initial.length; i++) {
        if (controller.signal.aborted || runCounterRef.current !== runId) break;

        const targetId = initial[i]!.id;
        setItems((prev) =>
          prev.map((item) => (item.id === targetId ? { ...item, status: "working" } : item)),
        );

        try {
          const result = await convertHeicFile(
            initial[i]!.sourceFile,
            {
              format: opts.format,
              quality: opts.quality,
              keepMetadata: opts.keepMetadata,
            },
            controller.signal,
          );
          if (controller.signal.aborted || runCounterRef.current !== runId) break;

          const previewUrl = URL.createObjectURL(result.blob);
          urlsRef.current.push(previewUrl);

          setItems((prev) =>
            prev.map((item) =>
              item.id === targetId
                ? {
                    ...item,
                    status: "done",
                    blob: result.blob,
                    previewUrl,
                    width: result.width,
                    height: result.height,
                    mime: result.mime,
                    engine: result.engine,
                    metadataKept: result.metadataKept,
                    metadataNote: result.metadataNote,
                  }
                : item,
            ),
          );
        } catch (err) {
          if (
            controller.signal.aborted ||
            runCounterRef.current !== runId ||
            (err instanceof DOMException && err.name === "AbortError")
          ) {
            setItems((prev) =>
              prev.map((item) =>
                item.status === "working" || item.status === "pending"
                  ? { ...item, status: "cancelled" }
                  : item,
              ),
            );
            break;
          }
          setItems((prev) =>
            prev.map((item) =>
              item.id === targetId
                ? { ...item, status: "error", error: errorMessage(err) }
                : item,
            ),
          );
        }
      }

      if (runCounterRef.current === runId) {
        setWorking(false);
      }
    },
    [revokeAllUrls],
  );

  // Re-run conversion whenever source files or conversion settings change.
  useEffect(() => {
    void runConversion(files, {
      format,
      quality: qualityPct / 100,
      keepMetadata,
    });
  }, [files, format, qualityPct, keepMetadata, runConversion]);

  const handleCancel = useCallback(() => {
    abortRef.current?.abort();
    setWorking(false);
  }, []);

  const handleClear = useCallback(() => {
    abortRef.current?.abort();
    dismiss();
    setBatchWarning(null);
    setDropError(null);
    setFiles([]);
    setItems([]);
    setWorking(false);
  }, [dismiss]);

  const handleRemoveOne = useCallback((sourceFile: File) => {
    setBatchWarning(null);
    setFiles((prev) => prev.filter((f) => f !== sourceFile));
  }, []);

  const completed = useMemo(
    () => items.filter((item) => item.status === "done" && item.blob && item.mime),
    [items],
  );

  const zipSource = useMemo(
    () => (working ? null : completed.map((item) => ({ name: item.outputName, blob: item.blob! }))),
    [completed, working],
  );
  const { zip: zipBlob, problem: zipProblem } = useResultsZip(zipSource);

  const handoffItems = useMemo<ContinueWithImageItem[]>(
    () =>
      completed.map((item) => ({
        name: item.outputName,
        mime: item.mime!,
        blob: item.blob!,
      })),
    [completed],
  );

  return (
    <div className="space-y-6">
      <Panel className="space-y-5">
        <div className="grid gap-5 md:grid-cols-3">
          <Field label="Output format" hint="JPG is smaller for photos; PNG is lossless.">
            {(id) => (
              <div id={id} className="flex gap-2" role="group" aria-label="Output format">
                <Button
                  type="button"
                  variant={format === "jpeg" ? "primary" : "secondary"}
                  onClick={() => setFormat("jpeg")}
                  aria-pressed={format === "jpeg"}
                >
                  JPG
                </Button>
                <Button
                  type="button"
                  variant={format === "png" ? "primary" : "secondary"}
                  onClick={() => setFormat("png")}
                  aria-pressed={format === "png"}
                >
                  PNG
                </Button>
              </div>
            )}
          </Field>

          <Field
            label={format === "jpeg" ? `JPG quality (${qualityPct}%)` : "PNG compression"}
            hint={
              format === "jpeg"
                ? "90% keeps fine detail at a reasonable size."
                : "PNG is lossless; the quality slider only applies to JPG."
            }
          >
            {(id) =>
              format === "jpeg" ? (
                <input
                  id={id}
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={qualityPct}
                  aria-label="JPG quality percentage"
                  onChange={(e) => setQualityPct(Number(e.target.value))}
                  className="w-full accent-primary"
                />
              ) : (
                <p id={id} className="pt-1.5 text-sm text-muted-foreground">
                  Lossless PNG output
                </p>
              )
            }
          </Field>

          <Field
            label="Photo metadata"
            hint={
              keepMetadata
                ? "Copies EXIF into the output file (Orientation reset to 1)."
                : "Stripped by default so GPS location and camera tags are removed."
            }
          >
            {(id) => (
              <div className="pt-1">
                <Toggle
                  id={id}
                  checked={keepMetadata}
                  onCheckedChange={setKeepMetadata}
                  label="Keep EXIF metadata"
                />
              </div>
            )}
          </Field>
        </div>

        <FileDropzone
          accept=".heic,.heif,.hif,image/heic,image/heif"
          multiple
          maxSizeMB={HEIC_LIMITS.maxFileBytes / 1048576}
          onFiles={(incoming) => offerFiles([...files, ...incoming])}
          onReject={setDropError}
          label="Drop HEIC or HEIF photos here, or click to pick"
          hint={`Up to ${HEIC_LIMITS.maxFiles} files per batch, 100 MB and 50 megapixels per photo. Runs locally in your browser.`}
        />

        {dropError && <Alert tone="error">{dropError}</Alert>}
        {batchWarning && <Alert tone="warning">{batchWarning}</Alert>}
        <BigFileQuestion gate={{ question }} />
        {zipProblem && <Alert tone="warning">{zipProblem}</Alert>}
      </Panel>

      {items.length > 0 && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                Converted files
              </span>
              <Badge>
                {completed.length} / {items.length} ready
              </Badge>
              {working && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Converting locally…
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {working && (
                <Button type="button" variant="secondary" size="sm" onClick={handleCancel}>
                  <X className="h-4 w-4" aria-hidden="true" />
                  Cancel
                </Button>
              )}
              {zipBlob && !working && (
                <DownloadButton
                  data={zipBlob}
                  filename={`heic-converted-${format === "png" ? "png" : "jpg"}.zip`}
                  mime="application/zip"
                  variant="primary"
                  label={`Download all (${completed.length} files, ZIP)`}
                />
              )}
              <Button type="button" variant="ghost" size="sm" onClick={handleClear}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Clear all
              </Button>
            </div>
          </div>

          <ol className="divide-y divide-border">
            {items.map((item, idx) => (
              <li
                key={item.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground">
                    {String(idx + 1).padStart(2, "0")}
                  </span>

                  {item.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.previewUrl}
                      alt={`Preview of ${item.outputName}`}
                      className="h-14 w-14 shrink-0 border border-border bg-muted object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center border border-border bg-muted font-mono text-[10px] text-muted-foreground">
                      {item.status === "working" ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        "HEIC"
                      )}
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <p className="truncate font-mono text-sm text-foreground">
                      {item.status === "done" ? item.outputName : item.sourceFile.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{formatFileSize(item.sourceFile.size)}</span>
                      {item.status === "done" && item.blob && (
                        <>
                          <span>→ {formatFileSize(item.blob.size)}</span>
                          {item.width && item.height && (
                            <span>
                              {item.width} × {item.height} px
                            </span>
                          )}
                          <Badge>
                            {item.engine === "native" ? "Browser decoder" : "Local libheif worker"}
                          </Badge>
                          <Badge tone={item.metadataKept ? "primary" : "success"}>
                            {item.metadataKept ? "EXIF kept" : "Metadata stripped"}
                          </Badge>
                        </>
                      )}
                      {item.status === "pending" && <span>Waiting…</span>}
                      {item.status === "working" && <span>Decoding…</span>}
                      {item.status === "cancelled" && <span>Cancelled</span>}
                    </div>
                    {item.metadataNote && (
                      <p className="text-xs text-muted-foreground">{item.metadataNote}</p>
                    )}
                    {item.status === "error" && item.error && (
                      <Alert tone="error">{item.error}</Alert>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  {item.status === "done" && item.blob && (
                    <DownloadButton
                      data={item.blob}
                      filename={item.outputName}
                      mime={item.mime}
                      label="Download"
                    />
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveOne(item.sourceFile)}
                    aria-label={`Remove ${item.sourceFile.name}`}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ol>

          {completed.length > 0 && !working && (
            <div className="border-t border-border pt-4">
              <ContinueWithImage items={handoffItems} fromSlug="heic-to-jpg" />
            </div>
          )}
        </Panel>
      )}

      <Panel className="space-y-2 text-xs text-muted-foreground">
        <p className="font-mono uppercase tracking-wider text-foreground">
          Limits and decoder notice
        </p>
        <ul className="list-disc space-y-1 pl-4">
          <li>
            Live Photos convert to a single still image (the paired video clip is not included). HDR
            and 10-bit HEIC images are written as 8-bit sRGB JPG or PNG.
          </li>
          <li>
            Metadata (GPS location, camera model, timestamps) is stripped by default. Turn on Keep
            EXIF metadata above if you want EXIF copied into the converted file.
          </li>
          <li>
            Your browser&rsquo;s native HEIC decoder is tried first. When a browser does not decode
            HEIC natively, this tool loads the unmodified{" "}
            <a
              href="https://github.com/catdad-experiments/libheif-js"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground"
            >
              libheif-js
            </a>{" "}
            (v1.23.7, packaging{" "}
            <a
              href="https://github.com/strukturag/libheif"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground"
            >
              libheif
            </a>
            ) WebAssembly decoder as separate files inside a scoped worker under{" "}
            <code>/heic/</code>, released under{" "}
            <a
              href="/heic/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground"
            >
              LGPL-3.0
            </a>
            .
          </li>
        </ul>
      </Panel>
    </div>
  );
}
