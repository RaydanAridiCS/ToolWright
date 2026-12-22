"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, DownloadButton, LiveRegion, SegmentedControl, Toggle, baseName, cn } from "@toolwright/ui";
import { checkWordFile } from "@toolwright/core/word-layout";
import {
  buildXlsxEntries,
  canMergeTables,
  extractPdfTables,
  mergeExtractedTables,
  PDF_TABLES_LIMITS,
  sliceRowsByColumns,
  tableToCsv,
  type CsvDecimalSeparator,
  type ExtractedPdfTable,
} from "@toolwright/core/pdf-to-excel";
import { LONG_LIST_ITEM, useStepByStep } from "../../shared/long-list";
import { PdfDrop, PdfLoadStatus, PdfSourceCard, RunProgress, usePdfSource } from "../../shared/pdf-ui";
import { createZip } from "../../shared/zip";
import { errorMessage, pluralize } from "../../shared/format";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PREVIEW_ROW_LIMIT = 50;

interface ReviewTable {
  table: ExtractedPdfTable;
  initialBounds: number[];
  included: boolean;
}

function ColumnBoundaryEditor({
  table,
  onChangeBounds,
}: {
  table: ExtractedPdfTable;
  onChangeBounds: (next: number[]) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const span = Math.max(1, table.maxX - table.minX);
  const toPercent = (x: number) => Math.max(2, Math.min(98, ((x - table.minX) / span) * 100));

  function updateBound(index: number, nextX: number) {
    const minLimit = index === 0 ? table.minX + 12 : table.columnBounds[index - 1]! + 12;
    const maxLimit = index === table.columnBounds.length - 1 ? table.maxX - 12 : table.columnBounds[index + 1]! - 12;
    if (minLimit >= maxLimit) return;
    const clamped = Math.round(Math.max(minLimit, Math.min(maxLimit, nextX)) * 10) / 10;
    const next = [...table.columnBounds];
    next[index] = clamped;
    onChangeBounds(next);
  }

  function addDivider() {
    if (table.columnBounds.length + 1 >= PDF_TABLES_LIMITS.maxColumns) return;
    // Place the new divider in the middle of the widest current column interval.
    const edges = [table.minX, ...table.columnBounds, table.maxX];
    let widestIdx = 0;
    let widestGap = 0;
    for (let i = 0; i < edges.length - 1; i++) {
      const gap = edges[i + 1]! - edges[i]!;
      if (gap > widestGap) {
        widestGap = gap;
        widestIdx = i;
      }
    }
    if (widestGap < 24) return;
    const mid = Math.round(((edges[widestIdx]! + edges[widestIdx + 1]!) / 2) * 10) / 10;
    onChangeBounds([...table.columnBounds, mid].sort((a, b) => a - b));
  }

  function removeDivider(index: number) {
    onChangeBounds(table.columnBounds.filter((_, i) => i !== index));
  }

  function pointerToX(clientX: number): number {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return table.minX;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return table.minX + ratio * span;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          Column boundaries — drag dividers or focus one and press Left/Right arrow keys
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={table.columnBounds.length + 1 >= PDF_TABLES_LIMITS.maxColumns}
            onClick={addDivider}
          >
            Add divider
          </Button>
          {table.columnBounds.length > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => removeDivider(table.columnBounds.length - 1)}>
              Remove last divider
            </Button>
          ) : null}
        </div>
      </div>

      <div
        ref={trackRef}
        className="relative h-10 select-none border border-border bg-background"
        onPointerMove={(e) => {
          if (dragging !== null) updateBound(dragging, pointerToX(e.clientX));
        }}
        onPointerUp={() => setDragging(null)}
        onPointerCancel={() => setDragging(null)}
      >
        {table.columnBounds.map((bound, index) => {
          const pct = toPercent(bound);
          return (
            <button
              key={`div-${index}`}
              type="button"
              role="slider"
              aria-label={`Column divider ${index + 1} for ${table.name}`}
              aria-valuemin={Math.round(table.minX)}
              aria-valuemax={Math.round(table.maxX)}
              aria-valuenow={Math.round(bound)}
              style={{ left: `${pct}%` }}
              className="absolute top-0 bottom-0 -ml-2 flex w-4 cursor-ew-resize items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragging(index);
              }}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 16 : 4;
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  updateBound(index, bound - step);
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  updateBound(index, bound + step);
                } else if (e.key === "Delete" || e.key === "Backspace") {
                  e.preventDefault();
                  removeDivider(index);
                }
              }}
            >
              <span className="h-full w-0.5 bg-primary" aria-hidden />
              <span className="absolute top-1 bg-primary px-1 font-mono text-[10px] leading-tight text-primary-foreground">
                {index + 1}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface TableActions {
  toggle: (index: number) => void;
  setBounds: (index: number, bounds: number[]) => void;
  reset: (index: number) => void;
  /** Joins a table to the one before it. */
  merge: (index: number) => void;
}

/** One found table with its preview. It is only drawn again when it changes, because there can be hundreds. */
const TableCard = memo(function TableCard({ item: { table, included }, index, continues, actions }: { item: ReviewTable; index: number; /** Looks like the rest of the table before it. */ continues: boolean; actions: TableActions }) {
  const grid = sliceRowsByColumns(table.rawRows, table.columnBounds);
  const colCount = table.columnBounds.length + 1;
  const previewRows = grid.slice(0, PREVIEW_ROW_LIMIT);
  return (
    <section
      aria-label={`${table.name} review`}
      className={cn("flex flex-col gap-4 border border-border bg-card p-4 [contain-intrinsic-height:auto_600px]", LONG_LIST_ITEM)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Toggle
            label={`Include ${table.name}`}
            checked={included}
            onCheckedChange={() => actions.toggle(index)}
          />
          <span className="font-mono text-xs text-muted-foreground">
            {pluralize(grid.length, "row")} · {pluralize(colCount, "column")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {index > 0 ? (
            <Button
              size="sm"
              variant={continues ? "primary" : "outline"}
              onClick={() => actions.merge(index)}
            >
              Merge with previous table
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => actions.reset(index)}>
            Reset columns
          </Button>
        </div>
      </div>

      <ColumnBoundaryEditor
        table={table}
        onChangeBounds={(next) => actions.setBounds(index, next)}
      />

      <div
        tabIndex={0}
        role="region"
        aria-label={`${table.name} preview`}
        className="overflow-x-auto border border-border focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        <table className="w-full border-collapse text-left text-sm">
          <tbody>
            {previewRows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className={rowIndex === 0 ? "border-b border-foreground bg-muted/40 font-semibold" : "border-b border-border last:border-b-0"}
              >
                {row.map((cell, colIndex) => (
                  <td key={colIndex} className="whitespace-nowrap border-r border-border px-3 py-1.5 font-mono text-xs last:border-r-0">
                    {cell || "\u00A0"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {grid.length > PREVIEW_ROW_LIMIT ? (
        <p className="text-xs text-muted-foreground">
          Showing the first {PREVIEW_ROW_LIMIT} of {grid.length} rows. All {grid.length} rows are included in the download.
        </p>
      ) : null}
    </section>
  );
});

function TableReview({ items, actions }: { items: readonly ReviewTable[]; actions: TableActions }) {
  const shown = useStepByStep(items.length, 10);
  return items.slice(0, shown).map((item, index) => {
    const previous = items[index - 1];
    return <TableCard key={item.table.id} item={item} index={index} continues={previous ? canMergeTables(previous.table, item.table) : false} actions={actions} />;
  });
}

export default function Tool() {
  const pdf = usePdfSource({ checkSize: checkWordFile });
  const [items, setItems] = useState<ReviewTable[]>([]);
  const [emptyPages, setEmptyPages] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [decimalSeparator, setDecimalSeparator] = useState<CsvDecimalSeparator>(".");
  const [dropRepeatedHeader, setDropRepeatedHeader] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    setItems([]);
    setEmptyPages(0);
    setTotalPages(0);
    setScanError(null);
    setProgress(null);

    if (!pdf.source) {
      setScanning(false);
      return;
    }

    const source = pdf.source;
    const controller = new AbortController();
    abortRef.current = controller;
    setScanning(true);

    (async () => {
      try {
        checkWordFile(source.file.size, source.info.pageCount);
        const { readWordPages } = await import("../../shared/pdf-raster");
        const read = await readWordPages(source.file, {
          includeImages: false,
          signal: controller.signal,
          onProgress: (done, total) => {
            if (!controller.signal.aborted) setProgress({ done, total });
          },
        });
        if (controller.signal.aborted) return;

        const blank = read.pages.filter((page) => page.rows.length === 0).length;
        const detected = extractPdfTables(read.pages);
        setTotalPages(read.pages.length);
        setEmptyPages(blank);
        setItems(
          detected.map((table) => ({
            table,
            initialBounds: [...table.columnBounds],
            included: true,
          })),
        );
      } catch (err) {
        if (!controller.signal.aborted) {
          setScanError(errorMessage(err, "Could not inspect tables in this PDF."));
        }
      } finally {
        if (!controller.signal.aborted) {
          setScanning(false);
          setProgress(null);
        }
      }
    })();

    return () => controller.abort();
  }, [pdf.source]);

  const actions = useMemo((): TableActions => {
    const change = (index: number, next: (item: ReviewTable) => ReviewTable) => setItems((prev) => prev.map((item, i) => (i === index ? next(item) : item)));
    return {
      toggle: (index) => change(index, (item) => ({ ...item, included: !item.included })),
      setBounds: (index, columnBounds) => change(index, (item) => ({ ...item, table: { ...item.table, columnBounds } })),
      reset: (index) => change(index, (item) => ({ ...item, table: { ...item.table, columnBounds: [...item.initialBounds] } })),
      merge: (index) =>
        setItems((prev) => {
          const target = prev[index - 1];
          const continuation = prev[index];
          if (!target || !continuation) return prev;
          const merged = mergeExtractedTables(target.table, continuation.table, { dropRepeatedHeader });
          const next = [...prev];
          next.splice(index - 1, 2, { ...target, table: merged, initialBounds: [...merged.columnBounds] });
          return next;
        }),
    };
  }, [dropRepeatedHeader]);

  const includedTables = useMemo(
    () =>
      items
        .filter((item) => item.included)
        .map((item) => ({
          name: item.table.name,
          rows: sliceRowsByColumns(item.table.rawRows, item.table.columnBounds),
        })),
    [items],
  );

  const xlsxBytes = useMemo(() => {
    if (!includedTables.length) return null;
    const entries = buildXlsxEntries(includedTables);
    return createZip(entries);
  }, [includedTables]);

  const csvExport = useMemo(() => {
    if (!includedTables.length) return null;
    const stem = baseName(pdf.source?.file.name ?? "tables");
    if (includedTables.length === 1) {
      const text = tableToCsv(includedTables[0]!.rows, { decimalSeparator });
      return {
        data: text,
        filename: `${stem}-table.csv`,
        mime: "text/csv;charset=utf-8",
        label: "Download CSV",
      };
    }
    const zipBytes = createZip(
      includedTables.map((sheet, index) => ({
        name: `${String(index + 1).padStart(2, "0")}-${sheet.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
        data: new TextEncoder().encode(tableToCsv(sheet.rows, { decimalSeparator })),
      })),
    );
    return {
      data: zipBytes,
      filename: `${stem}-tables-csv.zip`,
      mime: "application/zip",
      label: `Download ${includedTables.length} CSVs (ZIP)`,
    };
  }, [includedTables, decimalSeparator, pdf.source?.file.name]);

  const stem = baseName(pdf.source?.file.name ?? "tables");

  return (
    <div className="flex flex-col gap-6">
      {!pdf.source ? (
        <PdfDrop onFile={(file) => void pdf.load(file)} onReject={pdf.setError} loading={pdf.loading} />
      ) : (
        <PdfSourceCard source={pdf.source} onRemove={pdf.clear} />
      )}

      <PdfLoadStatus pdf={pdf} />

      <p className="text-sm text-muted-foreground">
        Detects aligned tables from existing PDF text in your browser (up to {PDF_TABLES_LIMITS.maxFileMB} MB and{" "}
        {PDF_TABLES_LIMITS.maxPages} pages). Identifiers, leading zeros, dates and currency values stay as exact text.
        Automatic detection can misread merged cells or narrow gaps, so review the tables and column dividers before
        exporting. Files never leave your device.
      </p>

      {scanning && progress ? (
        <RunProgress
          label={`Scanning PDF page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`}
          done={progress.done}
          total={progress.total}
        />
      ) : null}

      {scanning && !progress ? (
        <LiveRegion as="p" className="text-sm text-muted-foreground">
          Reading PDF text positions…
        </LiveRegion>
      ) : null}

      {scanError ? <Alert tone="error">{scanError}</Alert> : null}

      {!scanning && pdf.source && emptyPages > 0 ? (
        <Alert tone="warning">
          {emptyPages === totalPages
            ? "This PDF has no selectable text — it looks like a scan. Tables in scanned PDFs need OCR first: "
            : `${pluralize(emptyPages, "page")} had no selectable text and could not be scanned for tables. For scanned pages, run OCR first: `}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/tools/ocr-pdf" className="font-semibold underline underline-offset-4">
            make the PDF searchable with OCR PDF
          </a>
          .
        </Alert>
      ) : null}

      {!scanning && pdf.source && !scanError && items.length === 0 && emptyPages < totalPages ? (
        <Alert tone="info">
          No aligned tables were found in this PDF. Plain paragraphs and multi-column prose are skipped. If you need the
          full document text, try{" "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/tools/pdf-to-word" className="font-semibold underline underline-offset-4">
            PDF to Word
          </a>{" "}
          or{" "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/tools/pdf-to-text" className="font-semibold underline underline-offset-4">
            PDF to Text
          </a>
          .
        </Alert>
      ) : null}

      {items.length > 0 ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-4 border border-l-4 border-foreground border-l-success bg-card p-4 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-medium">
                  Found {pluralize(items.length, "table")} across {pluralize(totalPages, "page")} ({includedTables.length}{" "}
                  selected for export).
                </p>
                <p className="text-sm text-muted-foreground">
                  Check rows and column boundaries below, merge multi-page tables if needed, then download Excel or CSV.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {xlsxBytes ? (
                  <DownloadButton
                    data={xlsxBytes}
                    filename={`${stem}-tables.xlsx`}
                    mime={XLSX_MIME}
                    variant="primary"
                    size="md"
                    label="Download Excel (.xlsx)"
                  />
                ) : null}
                {csvExport ? (
                  <DownloadButton
                    data={csvExport.data}
                    filename={csvExport.filename}
                    mime={csvExport.mime}
                    variant="outline"
                    size="md"
                    label={csvExport.label}
                  />
                ) : null}
              </div>
            </div>

            <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium" aria-hidden="true">
                  CSV decimal separator
                </span>
                <SegmentedControl
                  label="CSV decimal separator"
                  value={decimalSeparator}
                  onValueChange={(v) => setDecimalSeparator(v as CsvDecimalSeparator)}
                  options={[
                    { value: ".", label: "Dot (12.50)" },
                    { value: ",", label: "Comma (12,50)" },
                  ]}
                />
              </div>

              <Toggle
                label="Drop repeated header on merge"
                hint="When merging a multi-page table, remove the repeated first row if it matches the header."
                checked={dropRepeatedHeader}
                onCheckedChange={setDropRepeatedHeader}
              />
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <TableReview items={items} actions={actions} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
