import { createWatchdog, type WorkerWatchdog } from "./worker-watchdog";

export type WorkerReply = { id: number; result: unknown } | { id: number; error: string };
type Waiting = { resolve(value: never): void; reject(reason: Error): void; watchdog: WorkerWatchdog };

/** Talks to a worker of its own that keeps data between requests. Closing it stops any work and frees the memory. */
export class WorkerSession {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly waiting = new Map<number, Waiting>();

  constructor(
    private readonly create: () => Worker,
    private readonly texts: { crashed: string; slow: string },
    private readonly timeoutMs: number,
  ) {}

  protected ask<T>(body: object): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.nextId++;
      if (!this.worker) {
        this.worker = this.create();
        this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
          const job = this.waiting.get(data.id);
          if (!job) return;
          this.waiting.delete(data.id);
          job.watchdog.clear();
          if ("error" in data) job.reject(new Error(data.error));
          else job.resolve(data.result as never);
        };
        this.worker.onerror = () => this.stop(new Error(this.texts.crashed));
      }
      const watchdog = createWatchdog(this.timeoutMs, () => this.stop(new Error(this.texts.slow)));
      this.waiting.set(id, { resolve, reject, watchdog });
      this.worker.postMessage({ ...body, id });
    });
  }

  private stop(reason: Error) {
    this.worker?.terminate();
    this.worker = null;
    for (const job of this.waiting.values()) {
      job.watchdog.clear();
      job.reject(reason);
    }
    this.waiting.clear();
  }

  close() {
    this.stop(new DOMException("Closed", "AbortError"));
  }
}

/** The worker's side: answers one request after another, in the order in which they came. */
export function answerRequests<T extends { id: number }>(scope: { postMessage(message: WorkerReply): void; onmessage: ((event: MessageEvent<T>) => void) | null }, answer: (request: T) => unknown, unknownProblem: string) {
  let queue: Promise<void> = Promise.resolve();
  scope.onmessage = ({ data }) => {
    queue = queue.then(async () => {
      try {
        scope.postMessage({ id: data.id, result: await answer(data) });
      } catch (err) {
        // The browser's own errors ("Invalid array length") say nothing to a visitor.
        const known = err instanceof Error && err.message && !(err instanceof RangeError || err instanceof TypeError);
        scope.postMessage({ id: data.id, error: known ? (err as Error).message : unknownProblem });
      }
    });
  };
}
