import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BigFileWarning } from "@toolwright/ui";
import { errorMessage } from "../src/shared/format";
import { handOffFiles, registerToolNavigator } from "../src/shared/file-handoff";
import EncryptFile from "../src/tools/encrypt-file/Tool";
import MergePdf from "../src/tools/merge-pdf/Tool";
import PdfToWord from "../src/tools/pdf-to-word/Tool";
import RotatePdf from "../src/tools/rotate-pdf/Tool";
import UnlockPdf from "../src/tools/unlock-pdf/Tool";

const MB = 1024 * 1024;

// jsdom has no Blob.arrayBuffer.
Blob.prototype.arrayBuffer ??= function (this: Blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(this);
  });
};

const SMALL_PDF = readFileSync(join(import.meta.dirname, "../../core/tests/fixtures/pdf/text-only.pdf"));

/** A small PDF that says it is `size` bytes long, with a count of how often its content was read. */
async function pdf(name: string, size: number) {
  const file = new File([new Uint8Array(SMALL_PDF)], name, { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: size });
  const reads = vi.spyOn(file, "arrayBuffer");
  return { file, reads };
}

const input = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;
const proceed = () => screen.findByRole("button", { name: "Continue anyway" });

afterEach(() => {
  registerToolNavigator(null);
  window.history.replaceState(null, "", "/");
  Reflect.deleteProperty(navigator, "deviceMemory");
});

describe("the question about big files", () => {
  it("comes before the file is read, and opens it after Continue anyway", async () => {
    const user = userEvent.setup();
    render(<RotatePdf />);
    const { file, reads } = await pdf("made-up.pdf", 110 * MB);
    await user.upload(input(), file);
    expect(await screen.findByText(/This is a big file \(110 MB\)/)).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
    expect(reads).not.toHaveBeenCalled();
    await user.click(await proceed());
    await waitFor(() => expect(screen.getByText("made-up.pdf")).toBeTruthy());
    expect(reads).toHaveBeenCalled();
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
    expect(big.reads).not.toHaveBeenCalled();
    const small = await pdf("small.pdf", 100 * MB);
    await user.upload(input(), small.file);
    await waitFor(() => expect(screen.getByText("small.pdf")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Continue anyway" })).toBeNull();
  });

  it("refuses a file over 300 MB without reading it, and still takes the others", async () => {
    const user = userEvent.setup();
    render(<RotatePdf />);
    const huge = await pdf("huge.pdf", 301 * MB);
    const fine = await pdf("fine.pdf", 2 * MB);
    await user.upload(input(), [huge.file, fine.file]);
    expect(await screen.findByText(/huge\.pdf: This file is 301 MB\. A PDF can be up to 300 MB here\. Split it/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText("fine.pdf")).toBeTruthy());
    expect(huge.reads).not.toHaveBeenCalled();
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
    expect(b.reads).not.toHaveBeenCalled();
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
    expect(await screen.findByText(/Choose a PDF smaller than 30 MB/)).toBeTruthy();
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
    expect(screen.getByText(/^Up to 250 MB/)).toBeTruthy();
    await user.upload(input(), named("made-up.bin", 250 * MB));
    expect(await screen.findByText(/made-up\.bin \(250 MB\)/)).toBeTruthy();
    await user.upload(input(), named("too-big.bin", 251 * MB));
    expect(await screen.findByText(/This file is 251 MB\. Files up to 250 MB can be encrypted here/)).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /Decrypt/ }));
    await user.upload(input(), named("made-up.bin.twenc", 250 * MB + 4096));
    expect(await screen.findByText(/made-up\.bin\.twenc \(250 MB\)/)).toBeTruthy();
  });
});

describe("errorMessage", () => {
  it("explains a failed allocation in plain words", () => {
    expect(errorMessage(new RangeError("Array buffer allocation failed"))).toBe("The browser ran out of memory. Close other tabs and try again, or use a smaller file.");
    expect(errorMessage(new RangeError("Width must be at least 1."))).toBe("Width must be at least 1.");
  });
});
