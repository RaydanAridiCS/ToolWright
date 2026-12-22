import type { EditSettings, GifInfo, GifReply, GifRequest, MakeSettings, RawPicture } from "./gif.worker";
import { createWatchdog, WORKER_TIMEOUTS, type WorkerWatchdog } from "./worker-watchdog";

export type { EditSettings, GifInfo, MakeSettings, RawPicture };

export interface MadeGif {
  blob: Blob;
  info: GifInfo;
}

type Progress = (done: number, total: number) => void;

export class GifAborted extends Error {
  constructor() {
    super("Cancelled.");
    this.name = "GifAborted";
  }
}

/**
 * One worker, used for one GIF at a time. `cancel()` ends it at once and frees its memory; the next call starts a fresh
 * worker. Every request has an id, and only the newest request's answer is delivered.
 */
export class GifSession {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending: { id: number; resolve(reply: GifReply): void; reject(reason: unknown): void; onProgress?: Progress; watchdog: WorkerWatchdog } | null = null;
  /** Kept so that a cancelled worker can be started again. */
  private loadedFile: File | null = null;
  /** Counts the jobs. A job of several requests ends when a newer one has started. */
  private job = 0;

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("./gif.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<GifReply>) => {
      const reply = event.data;
      const p = this.pending;
      if (!p || p.id !== reply.id) return;
      if (reply.type === "progress") {
        p.watchdog.bump();
        return p.onProgress?.(reply.done, reply.total);
      }
      p.watchdog.clear();
      this.pending = null;
      if (reply.type === "error") p.reject(new Error(reply.message));
      else p.resolve(reply);
    };
    worker.onerror = () => {
      const p = this.pending;
      p?.watchdog.clear();
      this.pending = null;
      this.worker?.terminate();
      this.worker = null;
      p?.reject(new Error("The GIF tools failed in this browser."));
    };
    this.worker = worker;
    return worker;
  }

  private send<T extends GifReply["type"]>(expected: readonly T[], build: (id: number) => GifRequest, transfer: Transferable[] = [], onProgress?: Progress): Promise<Extract<GifReply, { type: T }>> {
    // A new request replaces an older one that is still running.
    if (this.pending) {
      this.pending.watchdog.clear();
      this.pending.reject(new GifAborted());
      this.pending = null;
    }
    const worker = this.start();
    const id = this.nextId++;
    return new Promise<GifReply>((resolve, reject) => {
      const watchdog = createWatchdog(WORKER_TIMEOUTS.gifMs, () => {
        if (this.pending?.id !== id) return;
        this.pending = null;
        this.worker?.terminate();
        this.worker = null;
        reject(new Error("GIF processing timed out. Try fewer frames or a smaller width."));
      });
      this.pending = { id, resolve, reject, onProgress, watchdog };
      worker.postMessage(build(id), transfer);
    }).then((reply) => {
      if (!(expected as readonly string[]).includes(reply.type)) throw new Error("Unexpected reply.");
      return reply as Extract<GifReply, { type: T }>;
    });
  }

  /** Read a GIF. If it has more pixels than `askAbove` over all its frames, `confirm` is asked first. */
  async load(file: File, askAbove = Infinity, confirm?: (totalPixels: number) => Promise<boolean>): Promise<GifInfo> {
    const job = ++this.job;
    this.loadedFile = null;
    let reply = await this.send(["loaded", "big"], (id) => ({ type: "load", id, file, askAbove }));
    if (reply.type === "big") {
      const go = await confirm?.(reply.totalPixels);
      if (!go || job !== this.job) throw new GifAborted();
      reply = await this.send(["loaded"], (id) => ({ type: "load", id, file, askAbove: Infinity }));
    }
    this.loadedFile = file;
    return reply.info;
  }

  async edit(settings: EditSettings, onProgress?: Progress): Promise<MadeGif> {
    this.job++;
    return this.send(["result"], (id) => ({ type: "edit", id, settings }), [], onProgress);
  }

  /** Every frame of the loaded GIF as a PNG, in one ZIP. */
  async frames(onProgress?: Progress): Promise<Blob> {
    this.job++;
    return (await this.send(["frames"], (id) => ({ type: "frames", id }), [], onProgress)).zip;
  }

  /** Make a GIF of pictures that come one by one. The memory of each goes to the worker. */
  async make(settings: MakeSettings, pictures: AsyncIterable<RawPicture> | Iterable<RawPicture>, onProgress?: Progress): Promise<MadeGif> {
    const job = ++this.job;
    await this.send(["ready"], (id) => ({ type: "begin", id, settings }));
    for await (const picture of pictures) {
      if (job !== this.job) throw new GifAborted();
      await this.send(["ready"], (id) => ({ type: "picture", id, picture }), [picture.pixels]);
    }
    if (job !== this.job) throw new GifAborted();
    return this.send(["result"], (id) => ({ type: "finish", id }), [], onProgress);
  }

  /** Stop at once. The loaded GIF is read again for the next change. */
  async cancel(): Promise<void> {
    this.stop();
    const file = this.loadedFile;
    if (file) await this.send(["loaded"], (id) => ({ type: "load", id, file, askAbove: Infinity })).catch(() => {});
  }

  dispose(): void {
    this.loadedFile = null;
    this.stop();
  }

  private stop() {
    this.job++;
    const { pending } = this;
    this.pending = null;
    pending?.watchdog.clear();
    this.worker?.terminate();
    this.worker = null;
    pending?.reject(new GifAborted());
  }
}
