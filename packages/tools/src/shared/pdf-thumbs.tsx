"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { FileText } from "lucide-react";
import { createThumbnailer, type PageThumbnailer } from "./pdf-raster";

/** After a job, the browser takes back the memory of the ended worker only after a moment. The PDF opens again after that. */
const REOPEN_AFTER_MS = 1000;

/** Draws each page once, on demand, and keeps the picture as an object URL until the store is closed. */
export class ThumbStore {
  private readonly urls = new Map<number, Promise<string>>();
  private opening: AbortController | null = null;
  private thumbnailer: Promise<PageThumbnailer> | null = null;
  private closed = false;
  /** Set while the store is paused. */
  private pause: { over: Promise<void>; end: () => void } | null = null;
  private pauses = 0;
  private resume: ReturnType<typeof setTimeout> | undefined;
  private drawing = 0;

  /** With `closeWhenDrawn` the PDF is only open while there is something to draw. */
  constructor(
    private readonly open: (signal: AbortSignal) => Promise<PageThumbnailer>,
    private readonly closeWhenDrawn = false,
  ) {}

  /** Resolves once the PDF can be drawn, and is rejected if it cannot. */
  ready(): Promise<PageThumbnailer> {
    return this.whileOpen(async (thumbnailer) => thumbnailer);
  }

  get(pageIndex: number): Promise<string> {
    let url = this.urls.get(pageIndex);
    if (!url) {
      url = this.draw(pageIndex);
      this.urls.set(pageIndex, url);
    }
    return url;
  }

  private async draw(pageIndex: number): Promise<string> {
    this.drawing++;
    try {
      return await this.whileOpen(async (thumbnailer) => URL.createObjectURL(await thumbnailer.render(pageIndex)));
    } finally {
      this.drawing--;
      if (this.closeWhenDrawn && this.drawing === 0) this.close();
    }
  }

  /** Opens the PDF if it is not open. Work that a pause cut off starts again afterwards. */
  private async whileOpen<T>(work: (thumbnailer: PageThumbnailer) => Promise<T>): Promise<T> {
    for (;;) {
      while (this.pause) await this.pause.over;
      if (this.closed) throw new Error("The previews were closed.");
      const { pauses } = this;
      try {
        this.opening ??= new AbortController();
        return await work(await (this.thumbnailer ??= this.open(this.opening.signal)));
      } catch (err) {
        if (this.closed || pauses === this.pauses) throw err;
      }
    }
  }

  /** Closes the PDF for as long as another job needs the memory. The pictures stay, and new ones wait. */
  setPaused(paused: boolean) {
    if (this.closed) return;
    clearTimeout(this.resume);
    if (!paused) {
      if (this.pause) this.resume = setTimeout(() => this.endPause(), REOPEN_AFTER_MS);
      return;
    }
    if (this.pause) return;
    let end = () => undefined as void;
    const over = new Promise<void>((resolve) => (end = resolve));
    this.pause = { over, end };
    this.pauses++;
    this.close();
  }

  private endPause() {
    this.pause?.end();
    this.pause = null;
  }

  private close() {
    this.opening?.abort();
    void this.thumbnailer?.then((t) => t.dispose(), () => undefined);
    this.opening = this.thumbnailer = null;
  }

  dispose() {
    this.closed = true;
    clearTimeout(this.resume);
    this.endPause();
    this.close();
    for (const url of this.urls.values()) url.then((u) => URL.revokeObjectURL(u), () => undefined);
    this.urls.clear();
  }
}

/** Opens one PDF after the other: the next one waits until the one before is closed. */
export function oneAtATime<Args extends unknown[]>(open: (...args: Args) => Promise<PageThumbnailer>): (...args: Args) => Promise<PageThumbnailer> {
  let last = Promise.resolve();
  return async (...args) => {
    const before = last;
    let done = () => undefined as void;
    last = new Promise<void>((resolve) => (done = resolve));
    try {
      await before;
      const thumbnailer = await open(...args);
      return {
        ...thumbnailer,
        dispose: () => {
          thumbnailer.dispose();
          done();
        },
      };
    } catch (err) {
      done();
      throw err;
    }
  };
}

export interface ThumbOptions {
  /** The longer side of a picture in pixels. */
  maxSide?: number;
  /** How many pages the PDF has, for tools that take big files (see `PreviewOptions`). */
  pages?: number;
  /** Closes the PDF while a job of the tool runs, so that both do not need memory at once. */
  paused?: boolean;
}

/**
 * Page previews for one PDF. PDF.js is loaded when this mounts (that is, once a file has been dropped), the pictures
 * are drawn only for rows that scroll into view, and everything is released on unmount.
 */
export function useThumbnails(file: File, { maxSide, pages, paused = false }: ThumbOptions = {}) {
  const [store, setStore] = useState<ThumbStore | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const made = new ThumbStore((signal) => createThumbnailer(file, maxSide, { pages, signal }));
    setStore(made);
    made.ready().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      made.dispose();
      setStore(null);
    };
  }, [file, maxSide, pages]);

  useEffect(() => store?.setPaused(paused), [store, paused]);

  return { store, failed };
}

/**
 * For the items of a list with a page each. A PDF can have 5,000 pages, so the browser skips drawing the ones that are far
 * from the screen. They stay in the page for search, keyboards and screen readers. Add the size of an item next to it.
 */
export const LONG_LIST_ITEM = "[content-visibility:auto] [overflow-clip-margin:0.5rem]";

const waiting = new WeakMap<Element, () => void>();
let watcher: IntersectionObserver | null = null;

/** Calls `onNear` once, when the element comes near the screen. All rows share one observer, because there can be thousands. */
function watch(element: Element, onNear: () => void): () => void {
  const stop = () => {
    waiting.delete(element);
    watcher?.unobserve(element);
  };
  watcher ??= new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) if (isIntersecting) waiting.get(target)?.();
    },
    { rootMargin: "300px" },
  );
  waiting.set(element, () => {
    stop();
    onNear();
  });
  watcher.observe(element);
  return stop;
}

/**
 * Whether an element has been near the screen. Pictures and icons wait for it: drawn for every page of a long PDF, they
 * take more memory than the rest of the page. Buttons and texts must not wait, so that keyboards, screen readers and the
 * browser's search find them.
 */
export function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (!near && ref.current) return watch(ref.current, () => setNear(true));
  }, [near, ref]);
  return near;
}

/** A 64px square (or custom size) holding a page picture, or the page icon until (or unless) the picture is ready. Decorative: the row names the page. */
export function PageThumb({ store, pageIndex, turn = 0, className }: { store: ThumbStore | null; pageIndex: number; turn?: number; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useNear(box);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!store || !near) return;
    let live = true;
    store.get(pageIndex).then(
      (u) => live && setUrl(u),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [store, pageIndex, near]);

  return (
    <span
      ref={box}
      aria-hidden
      className={className ?? "grid size-16 shrink-0 place-items-center overflow-hidden border border-border bg-muted"}
    >
      {url && store ? (
        // eslint-disable-next-line @next/next/no-img-element -- a blob URL made in this tab; next/image cannot optimise it
        <img src={url} alt="" className="max-h-full max-w-full object-contain transition-transform" style={{ transform: `rotate(${turn}deg)` }} />
      ) : near ? (
        <FileText className="size-5 text-muted-foreground transition-transform" style={{ transform: `rotate(${turn}deg)` }} />
      ) : null}
    </span>
  );
}

/**
 * Page previews for several files at once, keyed by an id per file. A store is made when a file appears and closed
 * when it goes, so each open file has one PDF.js worker. Pass `enabled: false` to close them all. For tools that take
 * big files: each is read in parts, and `paused` works as in `ThumbOptions`.
 */
export function useThumbStores(files: readonly { id: number; file: File; pages: number }[], { enabled = true, paused = false, coversOnly = false } = {}): Map<number, ThumbStore> {
  const [stores, setStores] = useState<Map<number, ThumbStore>>(() => new Map());
  const [openNext] = useState(() => oneAtATime(createThumbnailer));
  const made = useRef(new Map<number, ThumbStore>());
  const key = useMemo(() => (enabled ? files.map((f) => f.id).join(",") : ""), [files, enabled]);

  useEffect(() => {
    const wanted = new Map(enabled ? files.map((f) => [f.id, f] as const) : []);
    let changed = false;
    for (const [id, store] of made.current) {
      if (wanted.has(id)) continue;
      made.current.delete(id);
      store.dispose();
      changed = true;
    }
    for (const [id, { file, pages }] of wanted) {
      if (made.current.has(id)) continue;
      made.current.set(id, new ThumbStore((signal) => (coversOnly ? openNext : createThumbnailer)(file, undefined, { pages, signal }), coversOnly));
      changed = true;
    }
    if (changed) setStores(new Map(made.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` lists the files; the array itself changes every render
  }, [key]);

  useEffect(() => stores.forEach((store) => store.setPaused(paused)), [stores, paused]);

  useEffect(() => {
    const all = made.current;
    return () => {
      for (const store of all.values()) store.dispose();
      all.clear();
    };
  }, []);

  return stores;
}
