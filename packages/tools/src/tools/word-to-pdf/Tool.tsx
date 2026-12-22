"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, DownloadButton, Field, FileDropzone, FileListItem, LiveRegion, SegmentedControl, Select, Toggle, formatFileSize } from "@toolwright/ui";
import { DOCX_MAX_MB } from "@toolwright/core/word-to-markdown";
import type { MarkdownPdfPageSize } from "@toolwright/core/markdown-to-pdf";
import { WORD_PDF_MAX_FILES, wordPdfFilename, type WordPdfMarginPreset } from "@toolwright/core/word-to-pdf";
import { ContinueWith, DownloadResult, JobError, RunButton, RunProgress, useJob } from "../../shared/pdf-ui";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { createThumbnailer } from "../../shared/pdf-raster";
import { convertWordToPdf, type WordToPdfWorkerStats } from "../../shared/word-client";
import { createZip } from "../../shared/zip";
import { errorMessage, pluralize } from "../../shared/format";

interface ConvertedPdf {
  sourceName: string;
  filename: string;
  data: Uint8Array;
  stats: WordToPdfWorkerStats;
}

const PREVIEW_MAX_PAGES = 3;

function FirstPagesPreview({ data, filename, totalPages }: { data: Uint8Array; filename: string; totalPages: number }) {
  const file = useMemo(() => new File([data as BlobPart], filename, { type: "application/pdf" }), [data, filename]);
  const [urls, setUrls] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const count = Math.min(totalPages, PREVIEW_MAX_PAGES);

  useEffect(() => {
    let cancelled = false;
    const madeUrls: string[] = [];
    let thumbnailer: Awaited<ReturnType<typeof createThumbnailer>> | null = null;
    setUrls([]);
    setFailed(false);

    (async () => {
      try {
        thumbnailer = await createThumbnailer(file, 720);
        if (cancelled) {
          thumbnailer.dispose();
          return;
        }
        for (let i = 0; i < count; i++) {
          const blob = await thumbnailer.render(i);
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          madeUrls.push(url);
          setUrls([...madeUrls]);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      thumbnailer?.dispose();
      for (const u of madeUrls) URL.revokeObjectURL(u);
    };
  }, [file, count]);

  if (failed || count === 0) return null;

  return (
    <section aria-label={`Preview of ${filename}`} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">
          {count === 1 ? "Page 1 preview" : `First ${count} pages preview`}
          {totalPages > count ? ` (of ${totalPages})` : ""}
        </h3>
        <span className="font-mono text-xs text-muted-foreground">{filename}</span>
      </div>
      {urls.length === 0 ? (
        <LiveRegion as="p" className="text-sm text-muted-foreground">
          Drawing the preview…
        </LiveRegion>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {urls.map((url, index) => (
            <figure key={url} className="flex flex-col gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`Preview of page ${index + 1} of ${filename}`}
                className="w-full border border-border bg-white"
              />
              <figcaption className="font-mono text-xs text-muted-foreground">Page {index + 1}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

function ConversionWarnings({ item }: { item: ConvertedPdf }) {
  const { skipped, skippedImages, warnings } = item.stats;
  return (
    <>
      {skipped.length > 0 ? (
        <Alert tone="warning">
          Left out {pluralize(skipped.length, "character")} the PDF fonts cannot print: {skipped.slice(0, 12).join(" ")}.
        </Alert>
      ) : null}
      {skippedImages > 0 ? (
        <Alert tone="warning">
          {pluralize(skippedImages, "embedded image")} could not be included (unsupported format such as EMF/WMF, external link, or unreadable image data).
        </Alert>
      ) : null}
      {warnings.length > 0 ? (
        <Alert tone="info">Some Word styles were simplified: {warnings.join("; ")}.</Alert>
      ) : null}
    </>
  );
}

export default function Tool() {
  const [files, setFiles] = useState<File[]>([]);
  const [pageSize, setPageSize] = useState<MarkdownPdfPageSize>("a4");
  const [margin, setMargin] = useState<WordPdfMarginPreset>("normal");
  const [keepPageBreaks, setKeepPageBreaks] = useState(true);
  const [pageNumbers, setPageNumbers] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; current: string } | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const job = useJob<ConvertedPdf[]>();
  const { reset } = job;
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    reset();
    setSelectedIndex(0);
  }, [files, pageSize, margin, keepPageBreaks, pageNumbers, reset]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useIncomingFileHandoff((incoming) => addFiles(incoming), { maxMB: DOCX_MAX_MB, onReject: setDropError });

  function addFiles(incoming: File[]) {
    setDropError(null);
    setFiles((prev) => {
      const combined = [...prev, ...incoming];
      if (combined.length > WORD_PDF_MAX_FILES) {
        setDropError(`You can convert up to ${WORD_PDF_MAX_FILES} Word files at once.`);
        return combined.slice(0, WORD_PDF_MAX_FILES);
      }
      return combined;
    });
  }

  function removeFile(index: number) {
    setDropError(null);
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  function clearAll() {
    abortRef.current?.abort();
    setDropError(null);
    setFiles([]);
    reset();
  }

  async function convertAll(): Promise<ConvertedPdf[]> {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const outputs: ConvertedPdf[] = [];
    try {
      for (const [index, file] of files.entries()) {
        setProgress({ done: index, total: files.length, current: file.name });
        const buffer = await file.arrayBuffer();
        try {
          const { data, stats } = await convertWordToPdf(
            file.name,
            buffer,
            { pageSize, margin, keepPageBreaks, pageNumbers },
            controller.signal,
          );
          outputs.push({
            sourceName: file.name,
            filename: wordPdfFilename(file.name),
            data,
            stats,
          });
        } catch (err) {
          const message = errorMessage(err, "This Word document could not be converted.");
          throw new Error(files.length > 1 ? `${file.name}: ${message}` : message);
        }
      }
      setProgress({ done: files.length, total: files.length, current: "" });
      return outputs;
    } finally {
      setProgress(null);
    }
  }

  const results = job.result;
  const single = results && results.length === 1 ? results[0]! : null;
  const activeItem = results && results.length > 0 ? (results[Math.min(selectedIndex, results.length - 1)] ?? results[0]!) : null;

  const batchZip = useMemo(() => {
    if (!results || results.length < 2) return null;
    return createZip(results.map((item) => ({ name: item.filename, data: item.data })));
  }, [results]);

  return (
    <div className="flex flex-col gap-6">
      <FileDropzone
        accept=".docx,.doc"
        multiple
        maxSizeMB={DOCX_MAX_MB}
        disabled={job.busy}
        label={files.length > 0 ? "Add more Word documents (.docx)" : "Drop one or more Word documents (.docx), or click to browse"}
        hint="Reads .docx files from Word, Google Docs and LibreOffice. Files stay on your device."
        onFiles={addFiles}
        onReject={setDropError}
      />

      {dropError ? <Alert tone="error">{dropError}</Alert> : null}

      {files.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground">{pluralize(files.length, "Word file")} ready</span>
            <Button size="sm" variant="ghost" disabled={job.busy} onClick={clearAll}>
              Clear all
            </Button>
          </div>
          <ul aria-label={`${pluralize(files.length, "Word file")} to convert`} className="flex flex-col gap-2">
            {files.map((file, index) => (
              <FileListItem
                key={`${file.name}-${file.size}-${index}`}
                name={file.name}
                size={file.size}
                onRemove={job.busy ? undefined : () => removeFile(index)}
              />
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-4 border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Page size">
          {(id) => (
            <Select id={id} value={pageSize} disabled={job.busy} onChange={(e) => setPageSize(e.target.value as MarkdownPdfPageSize)}>
              <option value="a4">A4</option>
              <option value="letter">US Letter</option>
            </Select>
          )}
        </Field>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium" aria-hidden="true">Margins</span>
          <SegmentedControl
            label="Margins"
            value={margin}
            onValueChange={(value) => setMargin(value as WordPdfMarginPreset)}
            options={[
              { value: "narrow", label: "Narrow" },
              { value: "normal", label: "Normal" },
              { value: "wide", label: "Wide" },
            ]}
          />
        </div>

        <Toggle
          label="Keep page breaks"
          hint="Start a new PDF page at manual Word page breaks."
          checked={keepPageBreaks}
          disabled={job.busy}
          onCheckedChange={setKeepPageBreaks}
        />

        <Toggle
          label="Add page numbers"
          hint="Place page numbers in the bottom margin."
          checked={pageNumbers}
          disabled={job.busy}
          onCheckedChange={setPageNumbers}
        />
      </div>

      <p className="text-sm text-muted-foreground">
        Reflows .docx content into clean, selectable PDF pages in your browser (up to {DOCX_MAX_MB} MB per file). Keeps
        text, headings, bold and italic, lists, simple tables, embedded images, clickable links and manual page breaks.
        Does not reproduce exact Word fonts, multi-column layouts, text boxes, headers and footers, tracked changes or
        embedded charts. Old .doc files from before 2007 are not supported.
      </p>

      <RunButton busy={job.busy} disabled={files.length === 0} onClick={() => void job.run(convertAll)}>
        {files.length > 1 ? `Convert ${files.length} files to PDF` : "Convert to PDF"}
      </RunButton>

      {job.busy && progress && progress.total > 1 ? (
        <RunProgress
          label={`Converting ${progress.done + 1} of ${progress.total}${progress.current ? ` (${progress.current})` : ""}`}
          done={progress.done}
          total={progress.total}
        />
      ) : null}

      <JobError error={job.error} />

      {single ? (
        <div className="flex flex-col gap-5">
          <DownloadResult
            data={single.data}
            filename={single.filename}
            note={[
              pluralize(single.stats.pages, "page"),
              single.stats.imageCount > 0 ? pluralize(single.stats.imageCount, "image") : null,
            ]
              .filter(Boolean)
              .join(", ")}
          />
          <ConversionWarnings item={single} />
          <FirstPagesPreview data={single.data} filename={single.filename} totalPages={single.stats.pages} />
        </div>
      ) : null}

      {results && results.length > 1 && batchZip && activeItem ? (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border border-l-4 border-foreground border-l-success bg-card p-4 shadow-md">
            <div>
              <p className="font-medium">Converted {pluralize(results.length, "Word document")} to PDF.</p>
              <p className="text-sm text-muted-foreground">Download each PDF below or save all of them in one ZIP archive.</p>
            </div>
            <DownloadButton
              data={batchZip}
              filename="word-to-pdf.zip"
              mime="application/zip"
              variant="primary"
              size="md"
              label="Download all as ZIP"
            />
          </div>

          <ul aria-label="Converted PDF files" className="flex flex-col divide-y divide-border border border-border bg-card">
            {results.map((item, index) => {
              const selected = index === Math.min(selectedIndex, results.length - 1);
              return (
                <li key={`${item.filename}-${index}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">{item.filename}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(item.data.length)} · {pluralize(item.stats.pages, "page")}
                      {item.stats.imageCount > 0 ? ` · ${pluralize(item.stats.imageCount, "image")}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant={selected ? "primary" : "outline"}
                      aria-pressed={selected}
                      onClick={() => setSelectedIndex(index)}
                    >
                      Preview
                    </Button>
                    <DownloadButton data={item.data} filename={item.filename} mime="application/pdf" size="sm" variant="outline" label="Download" />
                  </div>
                </li>
              );
            })}
          </ul>

          <ConversionWarnings item={activeItem} />

          <div className="border border-border bg-card p-4">
            <ContinueWith data={activeItem.data} filename={activeItem.filename} />
          </div>

          <FirstPagesPreview data={activeItem.data} filename={activeItem.filename} totalPages={activeItem.stats.pages} />
        </div>
      ) : null}
    </div>
  );
}
