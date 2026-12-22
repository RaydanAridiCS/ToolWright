import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BigFileWarning } from "@toolwright/ui";
import { errorMessage } from "../src/shared/format";
import { handOffFiles, registerToolNavigator } from "../src/shared/file-handoff";
import EncryptFile from "../src/tools/encrypt-file/Tool";
import MergePdf from "../src/tools/merge-pdf/Tool";
import PdfToWord from "../src/tools/pdf-to-word/Tool";
import RotatePdf from "../src/tools/rotate-pdf/Tool";
import UnlockPdf from "../src/tools/unlock-pdf/Tool";
import { stubPdfWorker, type StubbedJob } from "./pdf-worker-stub";

const MB = 1024 * 1024;

vi.mock("../src/shared/pdf-raster", () => ({ createThumbnailer: () => Promise.reject(new Error("No previews in jsdom.")) }));

const SMALL_PDF = readFileSync(join(import.meta.dirname, "../../core/tests/fixtures/pdf/text-only.pdf"));

/** The page tools read in a worker: the files it was given so far. It gets the small file without the made-up size. */
let jobs: StubbedJob[] = [];
beforeEach(() => {
  jobs = stubPdfWorker({ read: (file) => new File([new Uint8Array(SMALL_PDF)], file.name, { type: file.type }) });
});
const opened = () => jobs.map(({ job }) => ("file" in job ? job.file.name : ""));

/** A small PDF that says it is `size` bytes long, with a count of how often the page itself read its content. */
async function pdf(name: string, size: number) {
  const file = new File([new Uint8Array(SMALL_PDF)], name, { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: size });
  const reads = vi.spyOn(file, "arrayBuffer");
  return { file, reads };
}

const input = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;
const proceed = () => screen.findByRole("button", { name: "Continue anyway" });

afterEach(() => {
  vi.unstubAllGlobals();
  registerToolNavigator(null);
  window.history.replaceState(null, "", "/");
  Reflect.deleteProperty(navigator, "deviceMemory");
});

describe("the question about big files", () => {
  it("comes before the file is read, and opens it after Continue anyway", async () => {
    const user = userEvent.setup();
    render(<RotatePdf />);
    const { file } = await pdf("made-up.pdf", 110 * MB);
    await user.upload(input(), file);
    expect(await screen.findByText(/This is a big file \(110 MB\)/)).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
    expect(opened()).toEqual([]);
    await user.click(await proceed());
    await waitFor(() => expect(screen.getByText("made-up.pdf")).toBeTruthy());
    expect(opened()).toEqual(["made-up.pdf"]);
    expect(screen.queryByRole("button", { name: "Continue anyway" })).toBeNull();
  });

  it("is not asked for a normal file, and goes away with Choose another file", async () => {
    const user = userEvent.setup();
    render(<RotatePdf />);
    const big = await pdf("big.pdf", 150 * MB);
    await user.upload(input(), big.file);
    await proceed();
    const picker = vi.spyOn(input(), "click");
    await user.click(screen.getByRole("button", { name: "Choose another file" }));
    expect(picker).toHaveBeenCalledOnce();
    expect(opened()).toEqual([]);
    const small = await pdf("small.pdf", 100 * MB);
    await user.upload(input(), small.file);
    await waitFor(() => expect(screen.getByText("small.pdf")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Continue anyway" })).toBeNull();
  });

  it("refuses a file over 500 MB without reading it, and still takes the others", async () => {
    const user = userEvent.setup();
    render(<RotatePdf />);
    const huge = await pdf("huge.pdf", 501 * MB);
    const fine = await pdf("fine.pdf", 2 * MB);
    await user.upload(input(), [huge.file, fine.file]);
    expect(await screen.findByText(/huge\.pdf: This file is 501 MB\. A PDF can be up to 500 MB here\./)).toBeTruthy();
    await waitFor(() => expect(screen.getByText("fine.pdf")).toBeTruthy());
    expect(opened()).toEqual(["fine.pdf"]);
  });

  it("refuses more than 300 MB in a tool that works in the page", async () => {
    const user = userEvent.setup();
    render(<UnlockPdf />);
    const { file, reads } = await pdf("huge.pdf", 301 * MB);
    await user.upload(input(), file);
    expect(await screen.findByText(/This file is 301 MB\. A PDF can be up to 300 MB here\./)).toBeTruthy();
    expect(reads).not.toHaveBeenCalled();
  });

  it("refuses files that are too big together in Merge PDF, and keeps the ones that are open", async () => {
    const user = userEvent.setup();
    render(<MergePdf />);
    for (const name of ["a.pdf", "b.pdf"]) {
      await user.upload(input(), (await pdf(name, 450 * MB)).file);
      await user.click(await proceed());
      await waitFor(() => expect(screen.getAllByText(name).length).toBeGreaterThan(0));
    }
    await user.upload(input(), (await pdf("c.pdf", 200 * MB)).file);
    expect(await screen.findByText(/Together these files are 1100 MB\. Up to 1000 MB can be open here at once\./)).toBeTruthy();
    expect(opened()).toEqual(["a.pdf", "b.pdf"]);
    expect(screen.getByText(/^2 files/)).toBeTruthy();
  });

  it("counts the files of Merge PDF together, also when they are added one after the other", async () => {
    const user = userEvent.setup();
    render(<MergePdf />);
    const a = await pdf("a.pdf", 60 * MB);
    const b = await pdf("b.pdf", 60 * MB);
    await user.upload(input(), a.file);
    await waitFor(() => expect(screen.getAllByText(/a\.pdf/).length).toBeGreaterThan(0));
    await user.upload(input(), b.file);
    expect(await screen.findByText(/Together these files are big \(120 MB\)/)).toBeTruthy();
    expect(opened()).toEqual(["a.pdf"]);
    await user.click(await proceed());
    await waitFor(() => expect(screen.getAllByText(/b\.pdf/).length).toBeGreaterThan(0));
  });

  it("covers a file that another tool passed on", async () => {
    window.history.replaceState(null, "", "/tools/rotate-pdf");
    registerToolNavigator(() => undefined);
    const bytes = new Uint8Array(101 * MB);
    bytes.set(new TextEncoder().encode("%PDF-1.7\n"));
    handOffFiles("rotate-pdf", [{ name: "passed-on.pdf", mime: "application/pdf", bytes }]);
    render(<RotatePdf />);
    expect(await screen.findByText(/This is a big file \(101 MB\)/)).toBeTruthy();
  });

  it("comes from 50 MB on when the browser reports little memory", async () => {
    Object.defineProperty(navigator, "deviceMemory", { value: 4, configurable: true });
    const user = userEvent.setup();
    render(<UnlockPdf />);
    const { file, reads } = await pdf("made-up.pdf", 60 * MB);
    await user.upload(input(), file);
    await proceed();
    expect(reads).not.toHaveBeenCalled();
  });

  it("a tool with a lower limit says so at once instead of asking first", async () => {
    window.history.replaceState(null, "", "/tools/pdf-to-word");
    registerToolNavigator(() => undefined);
    handOffFiles("pdf-to-word", [{ name: "passed-on.pdf", mime: "application/pdf", bytes: new Uint8Array(101 * MB) }]);
    render(<PdfToWord />);
    expect(await screen.findByText(/Choose a PDF smaller than 100 MB/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue anyway" })).toBeNull();
  });
});

describe("BigFileWarning", () => {
  it("opens the nearest drop zone before it", async () => {
    const user = userEvent.setup();
    const cancel = vi.fn();
    render(
      <>
        <input type="file" data-testid="first" />
        <input type="file" data-testid="second" />
        <BigFileWarning message="Big." onContinue={() => undefined} onCancel={cancel} />
        <input type="file" data-testid="third" />
      </>,
    );
    const clicked: string[] = [];
    for (const id of ["first", "second", "third"]) screen.getByTestId(id).addEventListener("click", () => clicked.push(id));
    await user.click(await screen.findByRole("button", { name: "Choose another file" }));
    expect(clicked).toEqual(["second"]);
    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe("Encrypt File", () => {
  const named = (name: string, size: number) => {
    const file = new File([new TextEncoder().encode("TWENC made-up header")], name);
    Object.defineProperty(file, "size", { value: size });
    return file;
  };

  it("takes what the page says, and the slightly larger encrypted file", async () => {
    const user = userEvent.setup();
    render(<EncryptFile />);
    expect(screen.getByText(/^Up to 1 GB/)).toBeTruthy();
    await user.upload(input(), named("small.bin", 250 * MB));
    expect(await screen.findByText(/small\.bin \(250 MB\)/)).toBeTruthy();
    await user.upload(input(), named("made-up.bin", 1024 * MB));
    expect(screen.getByText(/^This is a big file \(1024 MB\)/)).toBeTruthy();
    expect(screen.queryByText(/small\.bin/)).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Continue anyway" }));
    expect(await screen.findByText(/made-up\.bin \(1\.0 GB\)/)).toBeTruthy();
    await user.upload(input(), named("too-big.bin", 1100 * MB));
    expect(await screen.findByText(/This file is 1\.1 GB\. Files up to 1 GB can be encrypted here/)).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /Decrypt/ }));
    expect(screen.getByText(/^Up to 1,050 MB/)).toBeTruthy();
    await user.upload(input(), named("made-up.bin.twenc", 1024 * MB + 20_524));
    await user.click(await screen.findByRole("button", { name: "Continue anyway" }));
    expect(await screen.findByText(/made-up\.bin\.twenc \(1\.0 GB\)/)).toBeTruthy();
  });
});

describe("errorMessage", () => {
  it("explains a failed allocation in plain words", () => {
    expect(errorMessage(new RangeError("Array buffer allocation failed"))).toBe("The browser ran out of memory. Close other tabs and try again, or use a smaller file.");
    expect(errorMessage(new RangeError("Width must be at least 1."))).toBe("Width must be at least 1.");
  });
});
