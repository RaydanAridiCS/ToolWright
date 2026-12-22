import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PdfJobType } from "../src/shared/pdf-pages-job";
import type { PageThumbnailer } from "../src/shared/pdf-raster";
import { oneAtATime, ThumbStore } from "../src/shared/pdf-thumbs";
import MergePdf from "../src/tools/merge-pdf/Tool";
import RotatePdf from "../src/tools/rotate-pdf/Tool";
import SplitPdf from "../src/tools/split-pdf/Tool";
import { makePdf } from "../../core/tests/make-pdf";
import { stubPdfWorker } from "./pdf-worker-stub";

vi.mock("../src/shared/pdf-raster", () => ({ createThumbnailer: () => Promise.reject(new Error("No previews in jsdom.")) }));

const pdf = async (name: string, pages = 3) => new File([await makePdf(pages)], name, { type: "application/pdf" });
const input = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;
const progress = (done: number) => ({ type: "progress", progress: { label: "Reading the PDF", done, total: 100 } });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:made-up");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined); // jsdom cannot download
});
afterEach(() => vi.unstubAllGlobals());

describe("a long job", () => {
  async function start() {
    const jobs = stubPdfWorker({ silent: ["rotate"] });
    const user = userEvent.setup();
    const view = render(<RotatePdf />);
    await user.upload(input(), await pdf("scan.pdf"));
    await user.click(await screen.findByRole("button", { name: "Rotate PDF" }));
    const job = jobs.find((entry) => entry.type === "rotate")!;
    act(() => job.say(progress(40)));
    return { user, view, jobs, job };
  }

  it("shows its progress after a moment, and Cancel ends it", async () => {
    const { user, job } = await start();
    expect(screen.queryByRole("progressbar")).toBeNull();
    const bar = await screen.findByRole("progressbar", { name: "Reading the PDF" });
    expect(bar.getAttribute("aria-valuenow")).toBe("40");
    act(() => job.say(progress(70)));
    expect(bar.getAttribute("aria-valuenow")).toBe("70");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("Stopped. Nothing was saved.")).toBeTruthy();
    expect(job.ended).toBe(true);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("button", { name: "Rotate PDF" })).toHaveProperty("disabled", false);
  });

  it("ends without a word when a setting changes, or when the visitor leaves", async () => {
    const { user, view, jobs, job } = await start();
    await user.click(screen.getByRole("button", { name: "Turn page 2 counter-clockwise" }));
    expect(job.ended).toBe(true);
    expect(screen.queryByText(/Stopped/)).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Rotate PDF" }));
    const second = jobs.filter((entry) => entry.type === "rotate")[1]!;
    expect(second.ended).toBe(false);
    view.unmount();
    expect(second.ended).toBe(true);
  });
});

describe("the page tools", () => {
  it("stop reading a file when the visitor leaves", async () => {
    const jobs = stubPdfWorker({ silent: ["open"] });
    const user = userEvent.setup();
    const view = render(<MergePdf />);
    await user.upload(input(), await pdf("a.pdf"));
    expect(await screen.findByText("Reading a.pdf…")).toBeTruthy();
    view.unmount();
    await waitFor(() => expect(jobs.map((entry) => entry.ended)).toEqual([true]));
  });

  it("open a protected PDF after its password, and try again after a wrong one", async () => {
    const jobs = stubPdfWorker();
    const unlocks = () => jobs.filter((job) => job.type === "unlock").length;
    const user = userEvent.setup();
    render(<MergePdf />);
    const bytes = new Uint8Array(readFileSync(join(import.meta.dirname, "../../core/tests/fixtures/pdf/encrypted/aes-256.pdf")));
    await user.upload(input(), new File([bytes], "locked.pdf", { type: "application/pdf" }));
    const password = await screen.findByLabelText("PDF password");
    await user.type(password, "wrong");
    await user.click(screen.getByRole("button", { name: "Open PDF" }));
    const box = screen.getByRole("group", { name: "Password for locked.pdf" });
    await waitFor(() => expect(within(box).getByRole("alert").textContent).toMatch(/password/));
    expect(screen.queryByText(/^1 file ·/)).toBeNull();
    await user.clear(password);
    // Enter twice is one unlock: each needs several copies of the file.
    expect(unlocks()).toBe(1);
    await user.type(password, "owner256{Enter}{Enter}");
    expect(await screen.findByText(/^1 file · 2 pages/)).toBeTruthy();
    expect(unlocks()).toBe(2);
    expect(screen.queryByLabelText("PDF password")).toBeNull();
  });

  it("Merge waits with its button until the next file is read", async () => {
    const silent: PdfJobType[] = [];
    stubPdfWorker({ silent });
    const user = userEvent.setup();
    render(<MergePdf />);
    await user.upload(input(), [await pdf("a.pdf", 1), await pdf("b.pdf", 1)]);
    const run = await screen.findByRole("button", { name: "Merge 2 PDFs (2 pages)" });
    await waitFor(() => expect(run).toHaveProperty("disabled", false));
    silent.push("open");
    await user.upload(input(), await pdf("c.pdf", 1));
    expect(await screen.findByText("Reading c.pdf…")).toBeTruthy();
    expect(run).toHaveProperty("disabled", true);
  });

  it("Split makes the ZIP only when it is asked for", async () => {
    stubPdfWorker();
    const user = userEvent.setup();
    render(<SplitPdf />);
    await user.upload(input(), await pdf("book.pdf", 4));
    await user.click(await screen.findByRole("button", { name: "Split into 2 files" }));
    const all = await screen.findByRole("button", { name: "Download all (ZIP)" });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    await user.click(all);
    const [zip] = vi.mocked(URL.createObjectURL).mock.calls[0] as [Blob];
    expect(zip.type).toBe("application/zip");
    expect(zip.size).toBeGreaterThan(1000);
  });
});

describe("ThumbStore", () => {
  /** A PDF whose drawings finish when the test says so. */
  function made() {
    const opened: { drawn: number[]; disposed: boolean; finish: () => void }[] = [];
    const open = async (): Promise<PageThumbnailer> => {
      const waiting: { resolve: (blob: Blob) => void; reject: (err: Error) => void }[] = [];
      const entry = { drawn: [] as number[], disposed: false, finish: () => waiting.splice(0).forEach((w) => w.resolve(new Blob(["x"]))) };
      opened.push(entry);
      return {
        pageCount: 9,
        render: (page: number) => {
          entry.drawn.push(page);
          return new Promise<Blob>((resolve, reject) => waiting.push({ resolve, reject }));
        },
        dispose: () => {
          entry.disposed = true;
          waiting.splice(0).forEach((w) => w.reject(new Error("The previews were closed.")));
        },
      } as unknown as PageThumbnailer;
    };
    return { opened, open };
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

  it("closes the PDF while it is paused, keeps its pictures, and draws what waited afterwards", async () => {
    const { opened, open } = made();
    const store = new ThumbStore(open);
    const first = store.get(0);
    await settle();
    opened[0]!.finish();
    expect(await first).toBe("blob:made-up");

    const cutOff = store.get(1);
    await settle();
    store.setPaused(true);
    const asked = store.get(2);
    await settle();
    expect(opened[0]!.disposed).toBe(true);
    expect(opened).toHaveLength(1);
    expect(await store.get(0)).toBe("blob:made-up");

    // A second job right after the first keeps it closed.
    store.setPaused(false);
    store.setPaused(true);
    store.setPaused(false);
    await settle();
    expect(opened).toHaveLength(1);
    await vi.waitFor(() => expect(opened).toHaveLength(2), { timeout: 3000 });
    await settle();
    opened[1]!.finish();
    await settle();
    expect([...opened[1]!.drawn].sort()).toEqual([1, 2]);
    opened[1]!.finish();
    expect(await Promise.all([cutOff, asked])).toEqual(["blob:made-up", "blob:made-up"]);
    store.dispose();
    await settle();
    expect(opened[1]!.disposed).toBe(true);
  });

  it("gives up on a page that cannot be drawn, and on everything once it is closed", async () => {
    const broken = async () => ({ render: () => Promise.reject(new Error("Damaged page.")), dispose: () => undefined }) as unknown as PageThumbnailer;
    await expect(new ThumbStore(broken).get(0)).rejects.toThrow("Damaged page.");
    await expect(new ThumbStore(() => Promise.reject(new Error("Not a PDF."))).ready()).rejects.toThrow("Not a PDF.");
    const { open } = made();
    const store = new ThumbStore(open);
    const waiting = store.get(3);
    await settle();
    store.dispose();
    await expect(waiting).rejects.toThrow("The previews were closed.");
    await expect(store.get(4)).rejects.toThrow("The previews were closed.");
  });

  it("closes a PDF as soon as its first page is drawn, before the next one opens", async () => {
    const { opened, open } = made();
    const next = oneAtATime(open);
    const [first, second] = [new ThumbStore(next, true), new ThumbStore(next, true)];
    const pictures = [first.get(0), second.get(0)];
    await vi.waitFor(() => expect(opened[0]?.drawn).toEqual([0]));
    expect(opened).toHaveLength(1);
    opened[0]!.finish();
    await vi.waitFor(() => expect(opened[1]?.drawn).toEqual([0]));
    expect(opened[0]!.disposed).toBe(true);
    // The one that waits is taken away, and the one after it still opens.
    const [third, fourth] = [new ThumbStore(next, true), new ThumbStore(next, true)];
    const gone = third.get(0);
    pictures.push(fourth.get(0));
    third.dispose();
    opened[1]!.finish();
    await expect(gone).rejects.toThrow();
    await vi.waitFor(() => expect(opened.at(-1)?.drawn).toEqual([0]));
    opened.at(-1)!.finish();
    expect(await Promise.all(pictures)).toEqual(["blob:made-up", "blob:made-up", "blob:made-up"]);
  });

  it("stops an opening that is still under way when a job starts, and opens again afterwards", async () => {
    const { opened, open } = made();
    const signals: AbortSignal[] = [];
    let slow = true;
    const store = new ThumbStore((signal) => {
      signals.push(signal);
      if (!slow) return open();
      return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("Worker was destroyed."))));
    });
    const ready = store.ready();
    const first = store.get(0);
    store.setPaused(true);
    expect(signals.map((signal) => signal.aborted)).toEqual([true]);
    slow = false;
    store.setPaused(false);
    await vi.waitFor(() => expect(opened[0]?.drawn).toEqual([0]), { timeout: 3000 });
    opened[0]!.finish();
    await ready;
    expect(await first).toBe("blob:made-up");
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
  });
});
