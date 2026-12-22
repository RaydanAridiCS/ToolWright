/**
 * Shared inactivity watchdog for Web Worker clients.
 * If a worker goes silent past `timeoutMs`, `onTimeout` terminates it so the client can recreate a fresh worker.
 */
export interface WorkerWatchdog {
  /** Reset the inactivity deadline (call whenever the worker reports progress). */
  bump(): void;
  /** Cancel the timer when the job finishes, fails or is aborted. */
  clear(): void;
}

export const WORKER_TIMEOUTS = {
  codeFormatMs: 30_000,
  svgOptimizeMs: 45_000,
  imageTraceMs: 45_000,
  zipMs: 45_000,
  hashMs: 60_000,
  excelMs: 120_000,
  csvMs: 120_000,
  harMs: 120_000,
  textWorkMs: 120_000,
  gifMs: 60_000,
  /** Not a worker: how long a video may go without producing the next frame before Video to GIF gives up. */
  videoSeekMs: 15_000,
  heicMs: 60_000,
  pdfCompressMs: 60_000,
  pdfPagesMs: 120_000,
  pageScanMs: 60_000,
  wordMs: 120_000,
  ocrMs: 120_000,
} as const;

export function createWatchdog(timeoutMs: number, onTimeout: () => void): WorkerWatchdog {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const arm = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onTimeout();
    }, timeoutMs);
  };
  arm();
  return {
    bump: arm,
    clear() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
