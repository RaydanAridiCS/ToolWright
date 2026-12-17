"use client";

/**
 * A long job and its result: busy state, run button, progress, error and the finished file. No PDF code in here, so a
 * tool that does not read or write PDFs does not load pdf-lib. PDF tools get the same parts from `pdf-ui.tsx`.
 */
import { useCallback, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Alert, Button, DownloadButton, ReportLink, formatFileSize } from "@toolwright/ui";
import { errorMessage } from "./format";

/** Runs an async job with busy and error state. */
export function useJob<T>() {
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (job: () => Promise<T>) => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await job());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
  }, []);

  return { result, error, busy, run, reset };
}

export function RunButton({ busy, disabled, onClick, children }: { busy: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button variant="primary" size="lg" disabled={busy || disabled} onClick={onClick} className="self-start">
      {busy ? <Loader2 className="animate-spin" /> : null}
      {busy ? "Working…" : children}
    </Button>
  );
}

/** Progress for long jobs: a flat bar, a label such as "Page 3 of 12", and a polite spoken update every quarter. */
export function RunProgress({ label, done, total }: { label: string; done: number; total: number }) {
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-muted-foreground">{percent}%</span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2.5 border border-foreground bg-card">
        <div className="h-full bg-marker" style={{ width: `${percent}%` }} />
      </div>
      <p role="status" className="sr-only">
        {Math.floor(percent / 25) * 25}% done
      </p>
    </div>
  );
}

export function JobError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert tone="error">
      <span>{error}</span>{" "}
      <ReportLink error={error} className="whitespace-nowrap">
        Report this
      </ReportLink>
    </Alert>
  );
}

/** The finished file. `children` is the row that hands it on to another tool. */
export function ResultCard({ data, filename, mime, note, children }: { data: Uint8Array; filename: string; mime: string; note?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border border-l-4 border-foreground border-l-success bg-card p-4 shadow-md">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">Done! Your file is ready.</p>
          <p className="truncate text-sm text-muted-foreground">
            {filename} · {formatFileSize(data.length)}
            {note ? ` · ${note}` : ""}
          </p>
        </div>
        <DownloadButton data={data} filename={filename} mime={mime} variant="primary" size="md" label="Download" />
      </div>
      {children}
    </div>
  );
}
