"use client";

import { memo, useCallback, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { Alert, Badge, Button, baseName, cn } from "@toolwright/ui";
import { collateDuplexScan, duplicatePage, initialPlan, isUntouched, movePage, planToOps, removePage, reversePlan, turnPage, type PlanPage } from "@toolwright/core/pdf-organizer";
import { DownloadResult, PdfDrop, PdfLoadStatus, PdfSourceCard } from "../../shared/pdf-ui";
import { runInPdfWorker, RunPagesJob, usePagePdf, usePagesJob, type PagePdf } from "../../shared/pdf-pages-ui";
import { LONG_LIST_ITEM, useNear } from "../../shared/long-list";
import { PageThumb, useThumbnails, type ThumbStore } from "../../shared/pdf-thumbs";

export default function Tool() {
  const pdf = usePagePdf({ longList: true });
  const source = pdf.source;

  return (
    <div className="flex flex-col gap-5">
      {source ? null : <PdfDrop onFile={pdf.load} onReject={pdf.setError} loading={pdf.loading} />}
      <PdfLoadStatus pdf={pdf} />
      {source ? <Organizer key={`${source.file.name}-${source.file.size}-${source.file.lastModified}`} source={source} onRemove={pdf.clear} /> : null}
    </div>
  );
}

type Edit = (next: (current: PlanPage[]) => PlanPage[]) => void;

function Organizer({ source, onRemove }: { source: PagePdf; onRemove: () => void }) {
  const total = source.info.pageCount;
  const [plan, setPlan] = useState<PlanPage[]>(() => initialPlan(total));
  const [notice, setNotice] = useState<string | null>(null);
  const job = usePagesJob<Blob>();
  const { reset } = job;
  const thumbs = useThumbnails(source.file, { pages: total, paused: job.busy });

  const edit = useCallback<Edit>(
    (next) => {
      setNotice(null);
      reset();
      setPlan(next);
    },
    [reset],
  );
  const collate = () => {
    try {
      // Computed here, not inside the state updater, so a thrown error can be caught.
      const collated = collateDuplexScan(plan);
      edit(() => collated);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not collate these pages.");
    }
  };

  const untouched = isUntouched(plan, total);
  const removed = Math.max(0, total - new Set(plan.map((p) => p.source)).size);

  return (
    <>
      <PdfSourceCard source={source} onRemove={onRemove} />

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
        <Button variant="outline" size="sm" disabled={plan.length < 2} onClick={() => edit(reversePlan)}>
          Reverse order
        </Button>
        <Button variant="outline" size="sm" disabled={plan.length < 2} onClick={collate}>
          Collate double-sided scan
        </Button>
        <Button variant="ghost" size="sm" disabled={untouched} onClick={() => edit(() => initialPlan(total))}>
          Start over
        </Button>
        <p className="ml-auto text-sm text-muted-foreground" aria-live="polite">
          {plan.length} page{plan.length === 1 ? "" : "s"} in the new file{removed ? ` · ${removed} of the original left out` : ""}
        </p>
      </div>
      {notice ? <Alert tone="error">{notice}</Alert> : null}
      {thumbs.failed ? <p className="text-sm text-muted-foreground">Page previews could not be drawn for this file. You can still reorder, turn and remove pages.</p> : null}

      <ol aria-label="Pages of the new file" className="border-t border-border">
        {plan.map((page, i) => (
          <PlanRow key={page.id} page={page} index={i} count={plan.length} size={source.info.pages[page.source]} store={thumbs.store} edit={edit} />
        ))}
      </ol>

      <RunPagesJob job={job} disabled={untouched} onRun={() => void job.run(async (task) => (await runInPdfWorker("organize", { file: source.file, ops: planToOps(plan) }, task)).blob)}>
        Create PDF
      </RunPagesJob>
      {untouched ? <p className="-mt-3 text-sm text-muted-foreground">Make a change above to create a new file.</p> : null}

      {job.result ? <DownloadResult data={job.result} filename={`${baseName(source.file.name)}-organized.pdf`} note={`${plan.length} page${plan.length === 1 ? "" : "s"}`} /> : null}
    </>
  );
}

/** One page of the new file. Drawn again only when it changes itself, because a file can have thousands of them. */
const PlanRow = memo(function PlanRow({ page, index: i, count, size, store, edit }: { page: PlanPage; index: number; count: number; size?: { width: number; height: number }; store: ThumbStore | null; edit: Edit }) {
  const label = `page ${page.source + 1}, now at position ${i + 1}`;
  const row = useRef<HTMLLIElement>(null);
  const near = useNear(row);
  return (
    <li ref={row} className={cn("flex items-center gap-3 border-b border-border py-2 [contain-intrinsic-height:auto_64px]", LONG_LIST_ITEM)}>
      <span className="w-8 shrink-0 text-right font-mono text-sm text-muted-foreground" aria-hidden>
        {i + 1}
      </span>
      <PageThumb store={store} pageIndex={page.source} turn={page.turn} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          Page {page.source + 1}
          {page.turn ? (
            <Badge tone="accent" className="ml-2 align-middle">
              Turned {page.turn}°
            </Badge>
          ) : null}
        </p>
        {size ? <p className="font-mono text-xs text-muted-foreground">{Math.round(size.width)} × {Math.round(size.height)} pt</p> : null}
      </div>
      <div className="flex shrink-0 items-center">
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => edit((p) => movePage(p, i, i - 1))}>
          {near ? <ArrowUp /> : null}
        </Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${label} down`} disabled={i === count - 1} onClick={() => edit((p) => movePage(p, i, i + 1))}>
          {near ? <ArrowDown /> : null}
        </Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Turn ${label} counter-clockwise`} onClick={() => edit((p) => turnPage(p, i, -1))}>
          {near ? <RotateCcw /> : null}
        </Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Turn ${label} clockwise`} onClick={() => edit((p) => turnPage(p, i, 1))}>
          {near ? <RotateCw /> : null}
        </Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Duplicate ${label}`} onClick={() => edit((p) => duplicatePage(p, i))}>
          {near ? <Copy /> : null}
        </Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Remove ${label}`} disabled={count === 1} onClick={() => edit((p) => removePage(p, i))}>
          {near ? <Trash2 /> : null}
        </Button>
      </div>
    </li>
  );
});
