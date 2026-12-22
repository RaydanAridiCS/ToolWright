import { vi } from "vitest";
import { errorMessage } from "../src/shared/format";
import { runPdfJob, type PdfJobs, type PdfJobType } from "../src/shared/pdf-pages-job";

// jsdom's Blob can only be read with a FileReader. The stream is a plain one, as in a browser that cannot read into given memory.
Blob.prototype.arrayBuffer ??= function (this: Blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(this);
  });
};
Blob.prototype.stream ??= function (this: Blob) {
  const read = () => this.arrayBuffer();
  return new ReadableStream({
    async start(controller) {
      controller.enqueue(new Uint8Array(await read()));
      controller.close();
    },
  });
};

export interface StubbedJob {
  type: PdfJobType;
  job: PdfJobs[PdfJobType];
  ended: boolean;
  /** Sends a message as the worker would. */
  say(data: unknown): void;
}

/**
 * jsdom and Node have no workers, so this runs the jobs of the page tools in the test itself and keeps a list of them.
 * With `silent`, a job of that type never answers on its own. `read` can put another file in place of the given one.
 */
export function stubPdfWorker({ silent = [], read = (file) => file }: { silent?: PdfJobType[]; read?: (file: File) => File } = {}): StubbedJob[] {
  const jobs: StubbedJob[] = [];
  class StubWorker {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    private entry: StubbedJob | null = null;

    postMessage({ type, job }: { type: PdfJobType; job: PdfJobs[PdfJobType] }) {
      const entry: StubbedJob = { type, job, ended: false, say: (data) => void (entry.ended || this.onmessage?.({ data })) };
      this.entry = entry;
      jobs.push(entry);
      if (silent.includes(type)) return;
      const given = "file" in job ? { ...job, file: read(job.file) } : job;
      runPdfJob(type, given as never, (progress) => entry.say({ type: "progress", progress })).then(
        (result) => entry.say({ type: "result", result }),
        (err: unknown) => entry.say({ type: "error", message: errorMessage(err) }),
      );
    }

    terminate() {
      if (this.entry) this.entry.ended = true;
    }
  }
  vi.stubGlobal("Worker", StubWorker);
  return jobs;
}
