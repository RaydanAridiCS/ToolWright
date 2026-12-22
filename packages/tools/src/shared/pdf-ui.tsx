"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Alert, Button, FileDropzone, FileListItem, Select, baseName } from "@toolwright/ui";
import type { OpenKind } from "@toolwright/core/file-limits";
import { getPdfInfo, isPdf, type PdfInfo } from "@toolwright/core/pdf";
import { BigFileQuestion, useBigFileGate, type BigFileGate } from "./big-file";
import { errorMessage } from "./format";
import { createZip, type ZipEntry } from "./zip";
import { canHandOff, currentToolSlug, handOffPdf, HANDOFF_TARGETS, usePdfHandoff } from "./pdf-handoff";
import { ResultCard } from "./job-ui";
import { PasswordField } from "./password-field";

export { JobError, RunButton, RunProgress, useJob } from "./job-ui";

/** An open PDF, as every PDF tool knows it. */
export interface PdfFile {
  file: File;
  info: PdfInfo;
}

/** An open PDF whose bytes the page holds, for the tools that work on them in the page. */
export interface PdfSource extends PdfFile {
  bytes: Uint8Array;
}

/** A dropped PDF that needs its password before it can be used. */
export interface LockedPdf {
  locked: true;
  file: File;
}

/** Wraps decrypted bytes as a source with the original name, so previews and downloads read the unlocked file. */
async function sourceFrom(file: File, bytes: Uint8Array): Promise<PdfSource> {
  const plain = new File([bytes as Uint8Array<ArrayBuffer>], file.name, { type: "application/pdf", lastModified: file.lastModified });
  return { file: plain, bytes, info: await getPdfInfo(bytes) };
}

/**
 * Reads one dropped file into a PdfSource, or throws a message naming the file. A password-protected PDF comes
 * back as a LockedPdf; one that opens without a password (it only restricts printing or copying) is decrypted
 * straight away, as any reader would open it. The crypto code loads only when such a file turns up.
 */
export async function readPdfFile(file: File): Promise<PdfSource | LockedPdf> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(bytes)) throw new Error(`${file.name} does not look like a PDF file.`);
  try {
    return { file, bytes, info: await getPdfInfo(bytes) };
  } catch (err) {
    if (!/password-protected/.test(errorMessage(err))) throw err;
    const { decryptPdf, readPdfSecurity } = await import("@toolwright/core/pdf-crypto");
    const security = await readPdfSecurity(bytes);
    if (security && !security.needsPassword) return sourceFrom(file, await decryptPdf(bytes, ""));
    return { locked: true, file };
  }
}

async function unlockPdfFile(file: File, password: string): Promise<PdfSource> {
  const { decryptPdf } = await import("@toolwright/core/pdf-crypto");
  return sourceFrom(file, await decryptPdf(new Uint8Array(await file.arrayBuffer()), password));
}

/** How a tool opens its files: in the page (`usePdfSource`), or in a worker (`usePagePdf` in `pdf-pages-ui.tsx`). */
export interface PdfReader<S extends PdfFile> {
  /** Which size limits apply. */
  sizes: OpenKind;
  /** The signal says that nobody waits for the file any more. */
  read(file: File, signal: AbortSignal): Promise<S | LockedPdf>;
  unlock(file: File, password: string, signal: AbortSignal): Promise<S>;
}

const IN_PAGE: PdfReader<PdfSource> = { sizes: "pdf", read: readPdfFile, unlock: unlockPdfFile };

export const isLockedPdf = (x: PdfFile | LockedPdf): x is LockedPdf => "locked" in x;

/** A signal for work that must end when the tool goes away, or when `renew` is called because the work is not wanted any more. */
export function useEndSignal() {
  const controller = useRef<AbortController | null>(null);
  const signal = useCallback(() => (controller.current ??= new AbortController()).signal, []);
  const renew = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
  }, []);
  useEffect(() => renew, [renew]);
  return { signal, renew };
}

/**
 * The queue of password-protected files waiting for their password. `unlock` opens the first one and hands it
 * to `onOpened`; a wrong password keeps it waiting with a message. Render it with `PdfLoadStatus`.
 */
export const useLockedPdfs = (onOpened: (source: PdfSource) => void) => useLocks(IN_PAGE, onOpened);

/** `useLockedPdfs` for any way of opening files. `reader` has to stay the same object. */
export function useLocks<S extends PdfFile>(reader: PdfReader<S>, onOpened: (source: S) => void) {
  const [locked, setLocked] = useState<LockedPdf[]>([]);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const opened = useRef(onOpened);
  useEffect(() => {
    opened.current = onOpened;
  });
  const { signal } = useEndSignal();

  const addLocked = useCallback((items: LockedPdf[], replace = false) => {
    setUnlockError(null);
    setLocked((current) => (replace ? items : [...current, ...items]));
  }, []);

  /** Resolves true when the file opened. */
  const unlock = useCallback(
    async (password: string): Promise<boolean> => {
      const first = locked[0];
      if (!first) return false;
      setUnlockError(null);
      setUnlocking(true);
      try {
        const source = await reader.unlock(first.file, password, signal());
        setLocked((current) => current.slice(1));
        opened.current(source);
        return true;
      } catch (err) {
        setUnlockError(errorMessage(err));
        return false;
      } finally {
        setUnlocking(false);
      }
    },
    [locked, reader, signal],
  );

  const skipLocked = useCallback(() => {
    setUnlockError(null);
    setLocked((current) => current.slice(1));
  }, []);

  return { locked, unlockError, unlocking, addLocked, unlock, skipLocked };
}

/**
 * Loads a PDF from a drop, reads its structure, and tracks errors.
 *
 * Tools that support batch work call `loadMany` with every dropped file: `all` then holds each readable PDF,
 * `source` is the first one (for previews and page counts), and files that could not be read are reported by name.
 * Password-protected files wait in `locked` until `unlock(password)` opens them, and big files until the visitor
 * chooses "Continue anyway" (render `PdfLoadStatus`, which shows both questions).
 *
 * `checkSize` is for a tool whose own limit is lower than the one for PDFs. It throws the message to show.
 */
export const usePdfSource = (options?: PdfSourceOptions) => usePdfFiles(IN_PAGE, options);

export interface PdfSourceOptions {
  handoff?: boolean;
  checkSize?: (bytes: number) => void;
}

/** `usePdfSource` for any way of opening files. `reader` has to stay the same object. */
export function usePdfFiles<S extends PdfFile>(reader: PdfReader<S>, { handoff = true, checkSize }: PdfSourceOptions = {}) {
  const [all, setAll] = useState<S[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const locks = useLocks(reader, (source) => setAll((current) => [...current, source]));
  const { addLocked } = locks;
  const { signal, renew } = useEndSignal();
  const gate = useBigFileGate(reader.sizes);
  const { admit, dismiss } = gate;
  const heldBytes = useRef(0);
  useEffect(() => {
    heldBytes.current = all.reduce((sum, s) => sum + s.file.size, 0) + locks.locked.reduce((sum, l) => sum + l.file.size, 0);
  });

  const read = useCallback(
    async (file: File) => {
      const wanted = signal();
      setLoading(true);
      setError(null);
      try {
        const read = await reader.read(file, wanted);
        if (wanted.aborted) return;
        setAll(isLockedPdf(read) ? [] : [read]);
        addLocked(isLockedPdf(read) ? [read] : [], true);
      } catch (err) {
        if (wanted.aborted) return;
        setAll([]);
        addLocked([], true);
        setError(errorMessage(err));
      } finally {
        if (!wanted.aborted) setLoading(false);
      }
    },
    [addLocked, reader, signal],
  );

  const load = useCallback(
    async (file: File) => {
      let refused: string[];
      let reading: Promise<void> | undefined;
      try {
        checkSize?.(file.size);
        refused = admit([file], () => {
          reading = read(file);
        });
      } catch (err) {
        dismiss();
        refused = [errorMessage(err)];
      }
      if (refused.length > 0) {
        setAll([]);
        addLocked([], true);
        setError(refused.join(" "));
      }
      await reading;
    },
    [checkSize, admit, dismiss, read, addLocked],
  );

  const readMany = useCallback(
    async (files: File[]) => {
      const wanted = signal();
      setLoading(true);
      const read: S[] = [];
      const waiting: LockedPdf[] = [];
      const problems: string[] = [];
      for (const file of files) {
        try {
          const one = await reader.read(file, wanted);
          if (isLockedPdf(one)) waiting.push(one);
          else read.push(one);
        } catch (err) {
          if (wanted.aborted) return;
          problems.push(errorMessage(err));
        }
      }
      if (wanted.aborted) return;
      setAll((current) => [...current, ...read]);
      addLocked(waiting);
      if (problems.length) setError((current) => [current, ...problems].filter(Boolean).join(" "));
      setLoading(false);
    },
    [addLocked, reader, signal],
  );

  /** Adds files to the batch (keeping the ones already there). The size warning counts all of them together. */
  const loadMany = useCallback(
    async (files: File[]) => {
      let reading: Promise<void> | undefined;
      const refused = admit(
        files,
        (fitting) => {
          reading = readMany(fitting);
        },
        heldBytes.current,
      );
      setError(refused.length > 0 ? refused.join(" ") : null);
      await reading;
    },
    [admit, readMany],
  );

  const remove = useCallback((index: number) => {
    setAll((current) => current.filter((_, i) => i !== index));
  }, []);

  const clear = useCallback(() => {
    renew();
    setLoading(false);
    setAll([]);
    addLocked([], true);
    setError(null);
    dismiss();
  }, [addLocked, dismiss, renew]);

  // A file passed on from another tool ("Continue with…") loads as if it had been dropped.
  usePdfHandoff((file) => void load(file), handoff);

  return { source: all[0] ?? null, all, ...locks, question: gate.question, error, setError, loading, load, loadMany, remove, clear };
}

/** The load error, the question about big files, and a password prompt for each protected file waiting to be opened. */
export function PdfLoadStatus({ pdf }: { pdf: { error: string | null } & Pick<ReturnType<typeof useLockedPdfs>, "locked" | "unlockError" | "unlocking" | "unlock" | "skipLocked"> & Pick<BigFileGate, "question"> }) {
  const [password, setPassword] = useState("");
  const first = pdf.locked[0];
  const submit = () => {
    if (!password || pdf.unlocking) return;
    void pdf.unlock(password).then((opened) => {
      if (opened) setPassword("");
    });
  };
  return (
    <>
      {pdf.error ? <Alert tone="error">{pdf.error}</Alert> : null}
      <BigFileQuestion gate={pdf} />
      {first ? (
        <div className="flex flex-col gap-3 border border-l-4 border-foreground border-l-marker bg-card p-4" role="group" aria-label={`Password for ${first.file.name}`}>
          <p className="text-sm">
            <span className="font-medium">{first.file.name}</span> is password-protected. Type its password to open it here. It is decrypted in this tab and the password is not stored.
            {pdf.locked.length > 1 ? ` ${pdf.locked.length - 1} more protected file${pdf.locked.length === 2 ? "" : "s"} after this one.` : ""}
          </p>
          <PasswordField label="PDF password" value={password} onChange={setPassword} onEnter={submit} autoComplete="current-password" invalid={pdf.unlockError !== null} />
          {pdf.unlockError ? <Alert tone="error">{pdf.unlockError}</Alert> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="md" disabled={!password || pdf.unlocking} onClick={submit}>
              {pdf.unlocking ? <Loader2 className="animate-spin" /> : null}
              Open PDF
            </Button>
            <Button variant="ghost" size="md" onClick={() => (setPassword(""), pdf.skipLocked())}>
              {pdf.locked.length > 1 ? "Skip this file" : "Cancel"}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function PdfDrop({ onFile, onReject, loading }: { onFile: (file: File) => void; onReject?: (message: string) => void; loading?: boolean }) {
  return (
    <FileDropzone
      accept=".pdf,application/pdf"
      label={loading ? "Reading PDF…" : "Drop a PDF here, or click to browse"}
      hint="Your PDF is processed in this tab and never uploaded."
      maxSizeMB={Infinity} // the gate in usePdfSource decides, and says what to do instead
      disabled={loading}
      onReject={onReject}
      onFiles={([f]) => f && onFile(f)}
    />
  );
}

/** Drop zone for tools that can process many PDFs with the same settings. */
export function PdfBatchDrop({ onFiles, onReject, loading, more = false }: { onFiles: (files: File[]) => void; onReject?: (message: string) => void; loading?: boolean; more?: boolean }) {
  return (
    <FileDropzone
      accept=".pdf,application/pdf"
      multiple
      label={loading ? "Reading PDFs…" : more ? "Add more PDFs" : "Drop one or more PDFs here, or click to browse"}
      hint={more ? "Every file gets the same settings." : "Drop several files to process them all at once. Nothing is uploaded."}
      maxSizeMB={Infinity}
      disabled={loading}
      onReject={onReject}
      onFiles={onFiles}
    />
  );
}

/** The batch: one row per file, each removable. */
export function PdfSourceList({ sources, onRemove }: { sources: PdfFile[]; onRemove: (index: number) => void }) {
  return (
    <ul aria-label={`${sources.length} PDF${sources.length === 1 ? "" : "s"} to process`} className="flex flex-col gap-2">
      {sources.map((s, i) => (
        <FileListItem key={`${s.file.name}-${s.file.size}-${i}`} name={s.file.name} size={s.file.size} detail={`${s.info.pageCount} page${s.info.pageCount === 1 ? "" : "s"}`} onRemove={() => onRemove(i)} />
      ))}
    </ul>
  );
}

export interface BatchOutput {
  data: Uint8Array;
  filename: string;
  mime: string;
  note?: string;
}

/**
 * Runs `work` on every file, one at a time, and returns one PDF (a single file) or one ZIP (several files).
 * A failure names the file it happened on.
 */
export async function runOnAll<S extends { file: File }>(sources: S[], suffix: string, work: (source: S) => Promise<Uint8Array>, onProgress?: (done: number, total: number) => void): Promise<BatchOutput> {
  const outputs: ZipEntry[] = [];
  for (const [i, source] of sources.entries()) {
    onProgress?.(i, sources.length);
    try {
      outputs.push({ name: `${baseName(source.file.name)}-${suffix}.pdf`, data: await work(source) });
    } catch (err) {
      throw new Error(sources.length > 1 ? `${source.file.name}: ${errorMessage(err)}` : errorMessage(err));
    }
  }
  onProgress?.(sources.length, sources.length);
  const [only] = outputs;
  if (outputs.length === 1 && only) return { data: only.data, filename: only.name, mime: "application/pdf" };
  return { data: createZip(outputs), filename: `${suffix}-pdfs.zip`, mime: "application/zip", note: `${outputs.length} PDFs` };
}

export function PdfSourceCard({ source, onRemove }: { source: PdfFile; onRemove: () => void }) {
  return (
    <ul>
      <FileListItem name={source.file.name} size={source.file.size} detail={`${source.info.pageCount} page${source.info.pageCount === 1 ? "" : "s"}`} onRemove={onRemove} />
    </ul>
  );
}

/** `continueWith={false}` hides the hand-off row, for results other tools could not open (a password-protected PDF). */
export function DownloadResult({ data, filename, mime = "application/pdf", note, continueWith = true }: { data: Uint8Array | Blob; filename: string; mime?: string; note?: string; continueWith?: boolean }) {
  return (
    <ResultCard data={data} filename={filename} mime={mime} note={note}>
      {continueWith && mime === "application/pdf" ? <ContinueWith data={data} filename={filename} /> : null}
    </ResultCard>
  );
}

const QUICK_TARGETS = 4;

/**
 * Buttons that open the finished PDF in another tool, already loaded. The file moves in memory during a
 * client-side navigation; it is not stored or sent anywhere.
 */
export function ContinueWith({ data, filename }: { data: Uint8Array | Blob; filename: string }) {
  const [ready, setReady] = useState(false);
  // Read after mount: the navigator and the current path only exist in the browser.
  useEffect(() => setReady(canHandOff()), []);
  if (!ready) return null;
  const here = currentToolSlug();
  const targets = HANDOFF_TARGETS.filter((t) => t.slug !== here);
  const quick = targets.slice(0, QUICK_TARGETS);
  const more = targets.slice(QUICK_TARGETS);
  const go = (slug: string) => handOffPdf(slug, filename, data);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-3">
      <span className="text-sm text-muted-foreground">Continue with this file:</span>
      {quick.map((t) => (
        <Button key={t.slug} variant="outline" size="sm" onClick={() => go(t.slug)}>
          {t.label}
        </Button>
      ))}
      <Select
        aria-label="More tools to continue with"
        className="w-auto text-[13px]"
        value=""
        onChange={(e) => {
          if (e.target.value) go(e.target.value);
        }}
      >
        <option value="">More tools…</option>
        {more.map((t) => (
          <option key={t.slug} value={t.slug}>
            {t.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
