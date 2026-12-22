"use client";

import { useMemo, useState } from "react";
import { Field, Input, baseName } from "@toolwright/ui";
import { formatPageRanges, parsePageRanges } from "@toolwright/core/pdf";
import { DownloadResult, PdfDrop, PdfLoadStatus, PdfSourceCard } from "../../shared/pdf-ui";
import { runInPdfWorker, RunPagesJob, usePagePdf, usePagesJob } from "../../shared/pdf-pages-ui";
import { PdfPageSelector } from "../../shared/pdf-page-selector";

export default function Tool() {
  const pdf = usePagePdf();
  const [spec, setSpec] = useState("2");
  const job = usePagesJob<{ data: Blob; kept: number }>();
  const source = pdf.source;

  const selectedIndexes = useMemo(() => {
    if (!source) return [];
    try {
      return parsePageRanges(spec, source.info.pageCount);
    } catch {
      return [];
    }
  }, [spec, source]);

  const handleSelectionChange = (newIndexes: number[]) => {
    setSpec(formatPageRanges(newIndexes));
    job.reset();
  };

  return (
    <div className="flex flex-col gap-5">
      {source ? <PdfSourceCard source={source} onRemove={() => (pdf.clear(), job.reset())} /> : <PdfDrop onFile={pdf.load} onReject={pdf.setError} loading={pdf.loading} />}
      <PdfLoadStatus pdf={pdf} />

      {source ? (
        <>
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
            <Field label="Pages to delete" hint={`For example 2, 5-7, 12-. Click pages below to mark them for removal, or type above. This PDF has ${source.info.pageCount} pages.`}>
              {(id) => <Input id={id} mono value={spec} onChange={(e) => (setSpec(e.target.value), job.reset())} />}
            </Field>

            <PdfPageSelector
              file={source.file}
              pageCount={source.info.pageCount}
              selectedIndexes={selectedIndexes}
              onSelectionChange={handleSelectionChange}
              mode="delete"
              paused={job.busy}
            />
          </div>
          <RunPagesJob
            job={job}
            onRun={() =>
              void job.run(async (task) => {
                const pages = parsePageRanges(spec, source.info.pageCount);
                return { data: (await runInPdfWorker("delete", { file: source.file, pages }, task)).blob, kept: source.info.pageCount - new Set(pages).size };
              })
            }
          >
            Delete pages
          </RunPagesJob>
        </>
      ) : null}

      {job.result && source ? <DownloadResult data={job.result.data} filename={`${baseName(source.file.name)}-edited.pdf`} note={`${job.result.kept} page${job.result.kept === 1 ? "" : "s"} left`} /> : null}
    </div>
  );
}
