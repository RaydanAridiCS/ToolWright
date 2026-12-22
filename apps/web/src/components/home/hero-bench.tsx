"use client";

import { useCallback, useEffect, useId, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, FileUp, Loader2, X } from "lucide-react";
import { Alert, Badge, Button, Plate, StatusLine, Textarea, cn, formatFileSize } from "@toolwright/ui";
import { sniffFileKind } from "@toolwright/core/file-signatures";
import { readZipNames } from "@toolwright/core/file-type";
import {
  MAX_HANDOFF_BYTES,
  detectDroppedFiles,
  detectPastedText,
  textForTool,
  type DetectedInput,
  type DroppedFileProbe,
  type SuggestedTool,
} from "@toolwright/core/input-detect";
import { handOffFiles, registerToolNavigator, type HandoffFile } from "@toolwright/tools/handoff";
import { holdText } from "@toolwright/tools/text-handoff";
import { NetworkLedger } from "../network-ledger";

const QUICK_STARTS = [
  { slug: "merge-pdf", label: "Merge PDF" },
  { slug: "compress-pdf", label: "Compress PDF" },
  { slug: "image-compressor", label: "Compress images" },
  { slug: "json-formatter", label: "JSON Formatter" },
] as const;

/** How long typing has to stop before the suggestions change, so the list does not move on every key. */
const TYPING_PAUSE_MS = 250;
const MAX_INTAKE_FILES = 25;
/** Enough of a file to tell every type apart: an MP3 without a tag is known by its second frame. */
const HEAD_BYTES = 4096;

const TEXT_LIKE_EXT = new Set([
  "txt", "json", "csv", "tsv", "xml", "yaml", "yml", "toml", "html", "htm", "css",
  "js", "mjs", "cjs", "jsx", "ts", "tsx", "sql", "md", "markdown", "mdown", "svg", "log",
  "graphql", "gql", "mmd", "eml", "dockerfile",
]);

function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

async function probeFile(file: File): Promise<DroppedFileProbe> {
  let head: Uint8Array | undefined;
  let zipEntries: string[] | undefined;
  try {
    const slice = typeof file.slice === "function" ? file.slice(0, HEAD_BYTES) : file;
    if (typeof slice.arrayBuffer === "function") {
      head = new Uint8Array(await slice.arrayBuffer());
      if (sniffFileKind(head)?.id === "zip") {
        // Reads the list of contents at the end of the file. Nothing is unpacked, so the size does not matter.
        zipEntries = (await readZipNames(file.size, async (start, length) => new Uint8Array(await file.slice(start, start + length).arrayBuffer()))) ?? undefined;
      }
    }
  } catch {
    // Without them the name and the type decide.
  }

  let textSample: string | undefined;
  const ext = extOf(file.name);
  if (file.size <= 2 * 1024 * 1024 && (file.type.startsWith("text/") || TEXT_LIKE_EXT.has(ext) || !ext)) {
    try {
      const textSlice = typeof file.slice === "function" ? file.slice(0, 4096) : file;
      if (typeof textSlice.text === "function") {
        textSample = await textSlice.text();
      }
    } catch {
      textSample = undefined;
    }
  }

  return { name: file.name, type: file.type, size: file.size, head, zipEntries, textSample };
}

function inferredMime(file: File, kind: DetectedInput["kind"]): string {
  if (file.type && file.type !== "application/octet-stream") return file.type;
  const ext = extOf(file.name);
  if (kind === "pdf" || ext === "pdf") return "application/pdf";
  if (kind === "image-svg" || ext === "svg") return "image/svg+xml";
  if (kind === "image-gif" || ext === "gif") return "image/gif";
  if (kind === "image-heic" || ext === "heic" || ext === "heif") return "image/heic";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "avif") return "image/avif";
  if (ext === "bmp") return "image/bmp";
  if (kind === "word-docx" || ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (kind === "excel") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (kind === "powerpoint") return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  if (kind === "zip" || ext === "zip") return "application/zip";
  return "application/octet-stream";
}

/**
 * Universal home-page intake box: drop any file or paste text/code/links, inspect it locally in tab memory,
 * guess the best matching tools and hand the files or the text straight into the chosen tool without uploading anything.
 */
export function HeroBench() {
  const router = useRouter();
  const inputId = useId();
  const pasteId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focusTextBox = useRef(false);

  const [dragging, setDragging] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [pastedText, setPastedText] = useState("");
  const [detected, setDetected] = useState<DetectedInput | null>(null);
  const [openingSlug, setOpeningSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    registerToolNavigator((href) => router.push(href));
    return () => registerToolNavigator(null);
  }, [router]);

  const handleFiles = useCallback(async (incoming: File[]) => {
    if (incoming.length === 0) return;
    clearTimeout(typingTimer.current);
    setError(null);
    const capped = incoming.slice(0, MAX_INTAKE_FILES);
    if (incoming.length > MAX_INTAKE_FILES) {
      setError(`Showing the first ${MAX_INTAKE_FILES} files.`);
    }
    const probes = await Promise.all(capped.map(probeFile));
    clearTimeout(typingTimer.current);
    setPastedText("");
    setFiles(capped);
    setDetected(detectDroppedFiles(probes));
  }, []);

  const handleTextChange = useCallback((value: string, typed = false) => {
    clearTimeout(typingTimer.current);
    setError(null);
    setFiles([]);
    setPastedText(value);
    if (typed && value.trim()) {
      typingTimer.current = setTimeout(() => setDetected(detectPastedText(value)), TYPING_PAUSE_MS);
    } else {
      setDetected(detectPastedText(value));
    }
  }, []);

  useEffect(() => () => clearTimeout(typingTimer.current), []);

  // After "Clear" the text box is the place to go on from. With files it is only back on the page after this render.
  useEffect(() => {
    if (!focusTextBox.current || !pasteRef.current) return;
    focusTextBox.current = false;
    pasteRef.current.focus();
  });

  // Text typed or pasted before the page's scripts started is already in the box, but no change event will come for it.
  useEffect(() => {
    const early = pasteRef.current?.value ?? "";
    if (early !== "") handleTextChange(early);
  }, [handleTextChange]);

  const clear = useCallback(() => {
    clearTimeout(typingTimer.current);
    focusTextBox.current = true;
    setFiles([]);
    setPastedText("");
    setDetected(null);
    setError(null);
    setOpeningSlug(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const openSuggestion = useCallback(
    async (suggestion: SuggestedTool) => {
      if (!suggestion.handoff || files.length === 0) {
        router.push(`/tools/${suggestion.slug}`);
        return;
      }

      const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
      if (totalBytes > MAX_HANDOFF_BYTES) {
        setError("These files are too large to carry in memory at once. Open the tool directly and drop them there.");
        return;
      }

      setOpeningSlug(suggestion.slug);
      setError(null);
      try {
        const payload: HandoffFile[] = await Promise.all(
          files.map(async (file) => ({
            name: file.name,
            mime: inferredMime(file, detected?.kind ?? "unknown-file"),
            bytes: new Uint8Array(await file.arrayBuffer()),
          })),
        );
        const navigated = handOffFiles(suggestion.slug, payload, {
          fromSlug: null,
          fromName: "Home intake",
        });
        if (!navigated) {
          router.push(`/tools/${suggestion.slug}`);
        }
      } catch {
        setOpeningSlug(null);
        setError("Could not read the selected file. Try opening the tool directly.");
      }
    },
    [files, detected, router],
  );

  /** Puts the text in tab memory for the tool behind a suggestion; the link itself does the navigating. */
  const carryText = (event: MouseEvent, suggestion: SuggestedTool) => {
    if (!suggestion.handoff || !detected || files.length > 0) return;
    // A new tab or window has its own memory, so nothing is held for it and the tool opens empty there.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const text = textForTool(detected.kind, suggestion.slug, pastedText);
    if (detected.kind === "image-svg") {
      // The SVG tools take files, so the markup travels as one.
      const file: HandoffFile = { name: "pasted.svg", mime: "image/svg+xml", bytes: new TextEncoder().encode(text) };
      if (handOffFiles(suggestion.slug, [file], { fromSlug: null, fromName: "Home intake" })) event.preventDefault();
      return;
    }
    holdText(suggestion.slug, text, detected.kind);
  };

  const totalSize = files.reduce((sum, f) => sum + f.size, 0);
  const hasFiles = files.length > 0;
  const announcement = !detected ? "" : detected.suggestions[0] ? `Suggested tools: ${detected.suggestions.length}, starting with ${detected.suggestions[0].label}.` : detected.summary;

  return (
    <Plate
      label="Drop anything · local"
      className="rise"
      footer={
        <StatusLine>
          <NetworkLedger link={false} />
          <span>Inspected in your browser.</span>
        </StatusLine>
      }
    >
      <div
        className="flex flex-col gap-4"
        onPaste={(e) => {
          const clipFiles = Array.from(e.clipboardData?.files ?? []);
          if (clipFiles.length > 0) {
            e.preventDefault();
            void handleFiles(clipFiles);
            return;
          }
          // Let the textarea handle its own text paste natively; capture pastes elsewhere in the plate.
          const target = e.target as HTMLElement | null;
          if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT")) return;
          const text = e.clipboardData?.getData("text/plain") ?? "";
          if (text.trim()) {
            e.preventDefault();
            handleTextChange(text);
          }
        }}
      >
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          multiple
          className="sr-only"
          aria-label="Drop or choose any file"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            if (picked.length > 0) void handleFiles(picked);
            e.target.value = "";
          }}
        />

        {/* On the page from the start, so that screen readers announce what is put in it later. */}
        <p aria-live="polite" aria-atomic="true" className="sr-only" data-testid="intake-announcement">
          {announcement}
        </p>

        {!hasFiles ? (
          <>
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const dropped = Array.from(e.dataTransfer?.files ?? []);
                if (dropped.length > 0) void handleFiles(dropped);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2.5 border-2 border-dashed px-5 py-8 text-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                dragging ? "border-primary bg-marker/20" : "border-foreground/40 bg-background hover:border-foreground",
              )}
            >
              <FileUp className="h-6 w-6 text-foreground" aria-hidden />
              <p className="font-display text-lg font-bold leading-snug text-foreground">
                Drop any file and we&rsquo;ll pick the tool
              </p>
              <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                PDF, JPG, PNG, HEIC, SVG, Word .docx, ZIP, JSON, CSV or code — click to browse or press Ctrl+V.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={pasteId} className="label-plate">
                Or paste text, JSON, code or a link
              </label>
              <Textarea
                id={pasteId}
                ref={pasteRef}
                rows={2}
                value={pastedText}
                onChange={(e) => handleTextChange(e.target.value, true)}
                placeholder='Paste {"json": true}, a JWT, cURL, CSV, SQL, Markdown, a URL or #color…'
                className="min-h-[4.25rem] resize-none text-sm"
              />
            </div>

            {!detected ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-3.5 border-t border-border pt-3">
                <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Quick start:</span>
                {QUICK_STARTS.map((item) => (
                  <Link
                    key={item.slug}
                    href={`/tools/${item.slug}`}
                    className="tap-tall border border-border bg-background px-2 py-1 text-xs font-medium text-foreground transition-colors hover:border-foreground hover:bg-marker hover:text-marker-foreground"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </>
        ) : null}

        {detected ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-foreground pb-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{detected.badge}</Badge>
                  {hasFiles ? (
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {files.length === 1 ? files[0]!.name : `${files[0]!.name} + ${files.length - 1} more`} ·{" "}
                      {formatFileSize(totalSize)}
                    </span>
                  ) : (
                    <span className="font-mono text-xs text-muted-foreground">
                      {pastedText.trim().length.toLocaleString("en-US")} chars
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm text-foreground">{detected.summary}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={clear} aria-label="Clear detected input">
                <X aria-hidden /> Clear
              </Button>
            </div>

            <ul aria-label="Suggested tools" hidden={detected.suggestions.length === 0} className="flex flex-col border-t border-foreground">
              {detected.suggestions.map((suggestion, index) => {
                const isOpening = openingSlug === suggestion.slug;
                const isPrimary = index === 0;
                const rowNumber = String(index + 1).padStart(2, "0");
                // The first row sits on a lime tint, where the muted colour is too faint in the dark theme.
                const quiet = isPrimary ? "text-foreground" : "text-muted-foreground";

                if (suggestion.handoff && files.length > 0) {
                  return (
                    <li key={suggestion.slug} className="border-b border-border">
                      <button
                        type="button"
                        disabled={openingSlug !== null}
                        onClick={() => void openSuggestion(suggestion)}
                        className={cn(
                          "group flex w-full items-center gap-3 px-2 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                          isPrimary ? "bg-marker/25 hover:bg-marker hover:text-marker-foreground" : "hover:bg-marker hover:text-marker-foreground",
                        )}
                      >
                        <span className={cn("font-mono text-xs font-semibold tabular-nums group-hover:text-marker-foreground", quiet)}>
                          {rowNumber}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-display text-base font-bold leading-tight">{suggestion.label}</span>
                          <span className={cn("mt-0.5 block text-xs group-hover:text-marker-foreground/80", quiet)}>
                            {suggestion.note}
                          </span>
                        </span>
                        {isOpening ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                        ) : (
                          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                        )}
                      </button>
                    </li>
                  );
                }

                return (
                  <li key={suggestion.slug} className="border-b border-border">
                    <Link
                      href={`/tools/${suggestion.slug}`}
                      onClick={(e) => carryText(e, suggestion)}
                      className={cn(
                        "group flex w-full items-center gap-3 px-2 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                        isPrimary ? "bg-marker/25 hover:bg-marker hover:text-marker-foreground" : "hover:bg-marker hover:text-marker-foreground",
                      )}
                    >
                      <span className={cn("font-mono text-xs font-semibold tabular-nums group-hover:text-marker-foreground", quiet)}>
                        {rowNumber}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-display text-base font-bold leading-tight">{suggestion.label}</span>
                        <span className={cn("mt-0.5 block text-xs group-hover:text-marker-foreground/80", quiet)}>
                          {suggestion.note}
                        </span>
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              {hasFiles ? (
                <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                  Try another file
                </Button>
              ) : null}
              <Link
                href="/tools"
                className="tap-area font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground"
              >
                Browse all tools →
              </Link>
            </div>
          </div>
        ) : null}

        {error ? <Alert tone="error">{error}</Alert> : null}
      </div>
    </Plate>
  );
}
