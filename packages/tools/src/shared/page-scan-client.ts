import type { Size } from "@toolwright/core/image-crop";
import type { Look, Quad, Raster } from "@toolwright/core/page-scan";
import type { ScanReply, ScanRequest } from "./page-scan.worker";
import { createWatchdog, WORKER_TIMEOUTS } from "./worker-watchdog";

type Job = { resolve: (reply: ScanReply) => void; reject: (reason: Error) => void; watchdog: ReturnType<typeof createWatchdog> };
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

export interface PageSettings {
  quad: Quad;
  size: Size;
  look: Look;
  even: boolean;
}

/** One worker for a tool page. It starts with the first request; a stalled or broken one is replaced by the next request. */
export class PageScanner {
  private worker: Worker | null = null;
  private jobs = new Map<number, Job>();
  private nextId = 1;

  private request(message: WithoutId<ScanRequest>): Promise<ScanReply> {
    const worker = (this.worker ??= this.start());
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const watchdog = createWatchdog(WORKER_TIMEOUTS.pageScanMs, () => this.stop(new Error("Straightening the page took too long. Try a smaller photo.")));
      this.jobs.set(id, { resolve, reject, watchdog });
      // The pixels move to the worker instead of being copied.
      worker.postMessage({ ...message, id } as ScanRequest, [message.picture.data.buffer]);
    });
  }

  private start(): Worker {
    const worker = new Worker(new URL("./page-scan.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: reply }: MessageEvent<ScanReply>) => {
      const job = this.jobs.get(reply.id);
      if (!job) return;
      this.jobs.delete(reply.id);
      job.watchdog.clear();
      if (reply.type === "error") job.reject(new Error(reply.message));
      else job.resolve(reply);
    };
    worker.onerror = () => this.stop(new Error("This browser could not straighten the page. Close other tabs, or try a smaller photo."));
    return worker;
  }

  async suggest(picture: Raster): Promise<Quad | null> {
    const reply = await this.request({ type: "suggest", picture });
    return reply.type === "corners" ? reply.quad : null;
  }

  async page(picture: Raster, settings: PageSettings): Promise<Raster> {
    const reply = await this.request({ type: "straighten", picture, ...settings, pack: false });
    return (reply as Extract<ScanReply, { type: "page" }>).picture;
  }

  async bits(picture: Raster, settings: PageSettings): Promise<Uint8Array> {
    const reply = await this.request({ type: "straighten", picture, ...settings, pack: true });
    return (reply as Extract<ScanReply, { type: "bits" }>).data;
  }

  stop(reason: Error = new Error("Stopped.")): void {
    this.worker?.terminate();
    this.worker = null;
    for (const job of this.jobs.values()) {
      job.watchdog.clear();
      job.reject(reason);
    }
    this.jobs.clear();
  }
}
