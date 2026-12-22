/**
 * "Continue with…": passes a finished PDF straight into the next tool, so nobody has to download a file and
 * drop it in again.
 *
 * Built on the shared in-memory engine in `./file-handoff.ts`. The file is held in a module variable for one
 * client-side navigation and nothing else. It is never written to storage, never put in the URL and never sent
 * anywhere. A full page reload drops it, which is the point.
 */
import { useEffect, useRef } from "react";
import { tooLarge } from "@toolwright/ui";
import { canHandOff, currentToolSlug, handOffFiles, registerToolNavigator, takeFileHandoff, type HandoffFile } from "./file-handoff";

export { canHandOff, currentToolSlug, handOffFiles, registerToolNavigator, takeFileHandoff, type HandoffFile };

export interface PdfHandoff {
  /** Slug of the tool that should receive the file. */
  to: string;
  name: string;
  bytes: Uint8Array | Blob;
}

/** Tools that take one PDF as input and can pick up a handed-off file. Order is the order shown to people. */
export const HANDOFF_TARGETS: readonly { slug: string; label: string }[] = [
  { slug: "compress-pdf", label: "Compress" },
  { slug: "edit-pdf", label: "Edit" },
  { slug: "sign-pdf", label: "Sign" },
  { slug: "pdf-organizer", label: "Organize pages" },
  { slug: "merge-pdf", label: "Merge with more PDFs" },
  { slug: "insert-pdf-pages", label: "Insert pages" },
  { slug: "alternate-mix-pdf", label: "Mix with another PDF" },
  { slug: "pdf-watermark", label: "Add watermark" },
  { slug: "pdf-page-numbers", label: "Add page numbers" },
  { slug: "pdf-header-footer", label: "Add header and footer" },
  { slug: "rotate-pdf", label: "Rotate pages" },
  { slug: "crop-pdf", label: "Crop" },
  { slug: "grayscale-pdf", label: "Make grayscale" },
  { slug: "resize-pdf", label: "Resize pages" },
  { slug: "pdf-n-up", label: "Pages per sheet" },
  { slug: "pdf-booklet", label: "Make a booklet" },
  { slug: "split-pdf", label: "Split" },
  { slug: "delete-pdf-pages", label: "Delete pages" },
  { slug: "extract-pdf-pages", label: "Extract pages" },
  { slug: "remove-blank-pages", label: "Remove blank pages" },
  { slug: "redact-pdf", label: "Redact" },
  { slug: "sanitize-pdf", label: "Remove hidden data" },
  { slug: "protect-pdf", label: "Add a password" },
  { slug: "fill-pdf-form", label: "Fill form" },
  { slug: "flatten-pdf", label: "Flatten" },
  { slug: "pdf-metadata-editor", label: "Edit metadata" },
  { slug: "pdf-to-images", label: "Convert to images" },
  { slug: "pdf-to-text", label: "Copy the text" },
  { slug: "image-to-text", label: "Read scanned text (OCR)" },
  { slug: "ocr-pdf", label: "Make scans searchable" },
  { slug: "pdf-to-word", label: "Convert to Word" },
  { slug: "pdf-to-excel", label: "Extract tables to Excel/CSV" },
  { slug: "pdf-to-markdown", label: "Convert to Markdown" },
  { slug: "extract-pdf-images", label: "Extract images" },
];

/** Holds the file for `to` and moves there. Returns false when the site has not registered a navigator. */
export function handOffPdf(to: string, name: string, bytes: Uint8Array | Blob): boolean {
  return handOffFiles(to, [{ name, mime: "application/pdf", bytes }]);
}

/** Takes the waiting PDF file if it is meant for `slug`. It can be taken once. */
export function takePdfHandoff(slug: string): PdfHandoff | null {
  const taken = takeFileHandoff(slug, (p) => p.files[0]?.mime === "application/pdf");
  const first = taken?.files[0];
  if (!taken || !first) return null;
  return { to: taken.to, name: first.name, bytes: first.bytes };
}

/**
 * Calls `receive` once with a handed-off PDF, if one is waiting for the current tool page. A tool with a second
 * drop box (such as the pages to insert) passes `enabled: false` there, so the hand-off lands in the main one.
 */
export function usePdfHandoff(receive: (file: File) => void, enabled = true): void {
  const receiveRef = useRef(receive);
  useEffect(() => {
    receiveRef.current = receive;
  });
  useEffect(() => {
    if (!enabled) return;
    const slug = currentToolSlug();
    const handoff = slug ? takePdfHandoff(slug) : null;
    if (handoff) receiveRef.current(new File([handoff.bytes as BlobPart], handoff.name, { type: "application/pdf" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on mount; `enabled` is fixed per drop box
  }, []);
}

/**
 * Calls `receive` once with all handed-off PDFs waiting for the current tool (used by Merge PDF).
 */
export function useMultiPdfHandoff(receive: (files: File[]) => void, enabled = true): void {
  const receiveRef = useRef(receive);
  useEffect(() => {
    receiveRef.current = receive;
  });
  useEffect(() => {
    if (!enabled) return;
    const slug = currentToolSlug();
    const taken = slug ? takeFileHandoff(slug, (p) => p.files.length > 0 && p.files.every((f) => f.mime === "application/pdf")) : null;
    if (taken) {
      receiveRef.current(
        taken.files.map((f) => new File([f.bytes as BlobPart], f.name, { type: "application/pdf" })),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on mount
  }, []);
}

/**
 * Calls `receive` once with any handed-off files waiting for the current tool (used by Word, ZIP and HEIC tools). They do
 * not come through the drop box, so its limit is given here again: larger ones are named to `onReject`.
 */
export function useIncomingFileHandoff(receive: (files: File[]) => void, { maxMB, onReject }: { maxMB: number; onReject: (message: string) => void }): void {
  const receiveRef = useRef({ receive, onReject });
  useEffect(() => {
    receiveRef.current = { receive, onReject };
  });
  useEffect(() => {
    const slug = currentToolSlug();
    const taken = slug ? takeFileHandoff(slug) : null;
    if (!taken) return;
    const files = taken.files.map((f) => new File([f.bytes as BlobPart], f.name, { type: f.mime || "application/octet-stream" }));
    const problems = files.flatMap((f) => tooLarge(f, maxMB) ?? []);
    const fitting = files.filter((f) => !tooLarge(f, maxMB));
    if (fitting.length > 0) receiveRef.current.receive(fitting);
    if (problems.length > 0) receiveRef.current.onReject(problems.join(" "));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on mount
  }, []);
}
