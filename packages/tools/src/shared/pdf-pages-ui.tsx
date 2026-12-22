"use client";

/**
 * The shared parts of the tools that move whole pages. They work on `File`s in `pdf-pages.worker.ts`, so the page never
 * holds a PDF in memory and stays usable during a long job. The other PDF tools use `usePdfSource` and `useJob`.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { OpenKind } from "@toolwright/core/file-limits";
import type { PdfInfo } from "@toolwright/core/pdf";
import type { OutlineItem } from "@toolwright/core/pdf-outline";
import { Alert, baseName, Button } from "@toolwright/ui";
import { errorMessage } from "./format";
import { JobError, RunButton, RunProgress } from "./job-ui";
import { PdfJobStopped, runInPdfWorker, type PdfTask } from "./pdf-pages-client";
import type { MadePdf, OpenedPdf, PdfJobProgress } from "./pdf-pages-job";
import { useLocks, usePdfFiles, type LockedPdf, type PdfReader } from "./pdf-ui";
import { zipBlobs } from "./zip";

export { runInPdfWorker, type PdfTask };

/** An open PDF of a page tool: what the page shows about it, and the file on the visitor's disk. */
export interface PagePdf {
  file: File;
  info: PdfInfo;
  /** Only read for tools that ask for them. */
  bookmarks: OutlineItem[];
}

function opened(file: File, { info, bookmarks, plain }: OpenedPdf): PagePdf {
  // A file that was protected goes on without its password, under its own name.
  return { file: plain ? new File([plain], file.name, { type: "application/pdf", lastModified: file.lastModified }) : file, info, bookmarks };
}

export interface PageBatchOutput {
  data: Blob;
  filename: string;
  mime: string;
  note?: string;
}

/** Like `runOnAll`: one PDF for a single file, a ZIP for several. The worker starts again for each file, so only one is in memory. */
export async function runOnAllPages(sources: readonly PagePdf[], suffix: string, work: (source: PagePdf, task: PdfTask) => Promise<MadePdf>, task: Required<PdfTask>): Promise<PageBatchOutput> {
  const made: (MadePdf & { name: string })[] = [];
  for (const [i, source] of sources.entries()) {
    const onProgress = ({ done, total }: PdfJobProgress) => task.onProgress({ label: `File ${i + 1} of ${sources.length}`, done: i + (total > 0 ? done / total : 0), total: sources.length });
    try {
      made.push({ name: `${baseName(source.file.name)}-${suffix}.pdf`, ...(await work(source, { signal: task.signal, onProgress })) });
    } catch (err) {
      if (err instanceof PdfJobStopped) throw err;
      throw new Error(sources.length > 1 ? `${source.file.name}: ${errorMessage(err)}` : errorMessage(err));
    }
  }
  const [only] = made;
  if (made.length === 1 && only) return { data: only.blob, filename: only.name, mime: "application/pdf" };
  return { data: zipBlobs(made), filename: `${suffix}-pdfs.zip`, mime: "application/zip", note: `${made.length} PDFs` };
}

export async function readPagePdf(file: File, bookmarks = false, signal?: AbortSignal): Promise<PagePdf | LockedPdf> {
  const read = await runInPdfWorker("open", { file, bookmarks }, { signal });
  return read === "locked" ? { locked: true, file } : opened(file, read);
}

export const unlockPagePdf = async (file: File, password: string, bookmarks = false, signal?: AbortSignal): Promise<PagePdf> => opened(file, await runInPdfWorker("unlock", { file, password, bookmarks }, { signal }));

const reader = (bookmarks: boolean, sizes: OpenKind = "pdfPages"): PdfReader<PagePdf> => ({
  sizes,
  read: (file, signal) => readPagePdf(file, bookmarks, signal),
  unlock: (file, password, signal) => unlockPagePdf(file, password, bookmarks, signal),
});
const PAGES_ONLY = reader(false);
const WITH_BOOKMARKS = reader(true);
const LONG_LIST = reader(false, "pdf");

/** Like `useLockedPdfs`, for a page tool that keeps its own list of files. */
export const useLockedPagePdfs = (onOpened: (source: PagePdf) => void) => useLocks(PAGES_ONLY, onOpened);

/**
 * Like `usePdfSource`, for a page tool. `longList` is for the ones whose lists need so much memory that they take smaller
 * files (see `PDF_PAGE_SIZES`).
 */
export const usePagePdf = ({ handoff, bookmarks, longList }: { handoff?: boolean; bookmarks?: boolean; longList?: boolean } = {}) => usePdfFiles(bookmarks ? WITH_BOOKMARKS : longList ? LONG_LIST : PAGES_ONLY, { handoff });

/** Short jobs finish before anyone could read a bar or press Cancel, so neither flashes up for them. */
const SHOW_AFTER_MS = 300;

/** Progress lives outside of React's state: a report redraws the bar and not a list of thousands of pages. */
function progressStore() {
  let current: PdfJobProgress | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next: PdfJobProgress | null) {
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** Like `useJob`, for work in the worker: with progress and Cancel. `reset` and leaving the page end a running job. */
export function usePagesJob<T>() {
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress] = useState(progressStore);
  const running = useRef<AbortController | null>(null);

  const run = useCallback(
    async (job: (task: Required<PdfTask>) => Promise<T>) => {
      running.current?.abort();
      const controller = new AbortController();
      running.current = controller;
      const isCurrent = () => running.current === controller;
      setBusy(true);
      setError(null);
      setStopped(false);
      setResult(null);
      let latest: PdfJobProgress = { label: "Starting", done: 0, total: 1 };
      let slow = false;
      const timer = setTimeout(() => {
        slow = true;
        if (isCurrent()) progress.set(latest);
      }, SHOW_AFTER_MS);
      const onProgress = (next: PdfJobProgress) => {
        latest = next;
        if (slow && isCurrent()) progress.set(next);
      };
      try {
        const made = await job({ signal: controller.signal, onProgress });
        if (isCurrent()) setResult(made);
      } catch (err) {
        if (!isCurrent()) return;
        if (err instanceof PdfJobStopped) setStopped(true);
        else setError(errorMessage(err));
      } finally {
        clearTimeout(timer);
        if (isCurrent()) {
          running.current = null;
          progress.set(null);
          setBusy(false);
        }
      }
    },
    [progress],
  );

  /** For the visitor's Cancel button. The page says that the job was stopped. */
  const cancel = useCallback(() => running.current?.abort(), []);

  /** For a changed file or setting: a running job belongs to the old ones, so it ends without a word. */
  const reset = useCallback(() => {
    const job = running.current;
    running.current = null;
    if (job) {
      job.abort();
      progress.set(null);
      setBusy(false);
    }
    setResult(null);
    setError(null);
    setStopped(false);
  }, [progress]);

  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );

  return { result, error, stopped, busy, progress, run, cancel, reset };
}

type JobView = Pick<ReturnType<typeof usePagesJob>, "busy" | "error" | "stopped" | "progress" | "cancel">;

/**
 * The run button, and below it what became of the job: progress with Cancel, "Stopped", or the error. A tool that takes
 * more files later keeps it disabled while it reads one, because the new file would end the job without a word.
 */
export function RunPagesJob({ job, disabled, onRun, children, aside }: { job: JobView; disabled?: boolean; onRun: () => void; children: ReactNode; aside?: ReactNode }) {
  const progress = useSyncExternalStore(job.progress.subscribe, job.progress.get, () => null);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <RunButton busy={job.busy} disabled={disabled} onClick={onRun}>
          {children}
        </RunButton>
        {progress ? (
          <Button variant="outline" size="lg" onClick={job.cancel}>
            Cancel
          </Button>
        ) : null}
        {aside}
      </div>
      {progress ? <RunProgress {...progress} /> : null}
      {job.stopped ? <Alert tone="info">{new PdfJobStopped().message}</Alert> : null}
      <JobError error={job.error} />
    </>
  );
}
