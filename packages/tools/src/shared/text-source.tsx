"use client";

import { useRef, useState, type ClipboardEvent, type ReactNode, type Ref } from "react";
import { ClipboardPaste, Eraser, FileUp, Sparkles } from "lucide-react";
import { Alert, Button, LiveRegion, LongTextView, Panel, Textarea, formatFileSize, isLongText, readFileText } from "@toolwright/ui";

export interface TextSourceProps {
  /** Heading of the panel and accessible name of the text box. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  sample?: string;
  /** File types for "Open file", e.g. ".txt,.md". No button without it. */
  accept?: string;
  /** Reads a file in another way than as plain text, e.g. only its start. */
  readFile?: (file: File) => Promise<{ text: string } | { problem: string }>;
  /** Largest file it opens, in megabytes. */
  maxFileMB?: number;
  rows?: number;
  mono?: boolean;
  placeholder?: string;
  /** Extra buttons at the start of the row. */
  actions?: ReactNode;
  textareaRef?: Ref<HTMLTextAreaElement>;
  /** Turns formatted text from the clipboard into the text to insert. Return null to take the plain form instead. */
  fromClipboard?: (html: string, plain: string) => string | null;
}

/**
 * The text box of a tool that does more than "text in, text out": with Sample, Paste, Open file and Clear.
 * It never touches the page address, so it suits private text.
 */
export function TextSource({ label, value, onChange, sample, accept, readFile, maxFileMB = 20, rows = 10, mono = false, placeholder = "Type or paste here…", actions, textareaRef, fromClipboard }: TextSourceProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (text: string) => {
    setProblem(null);
    onChange(text);
  };
  const paste = async () => {
    try {
      set((fromClipboard && (await readFormatted(fromClipboard))) ?? (await navigator.clipboard.readText()));
    } catch {
      setProblem("Your browser blocked clipboard access. Paste with Ctrl+V instead.");
    }
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const plain = e.clipboardData.getData("text/plain");
    const html = fromClipboard ? e.clipboardData.getData("text/html") : "";
    const converted = html && fromClipboard ? fromClipboard(html, plain) : null;
    const { value: before, selectionStart, selectionEnd } = e.currentTarget;
    const whole = before.slice(0, selectionStart) + (converted ?? plain) + before.slice(selectionEnd);
    // A long text does not pass through the box, which would take seconds to lay it out.
    if (isLongText(whole)) {
      e.preventDefault();
      set(whole);
      return;
    }
    if (converted === null) return;
    e.preventDefault();
    // insertText keeps the browser's undo. Where it is missing, the text goes in directly.
    if (document.execCommand("insertText", false, converted)) return;
    const box = e.currentTarget;
    box.setRangeText(converted, box.selectionStart, box.selectionEnd, "end");
    set(box.value);
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > maxFileMB * 1024 * 1024) {
      setProblem(`That file is ${formatFileSize(file.size)}. This page opens text files up to ${maxFileMB} MB.`);
      return;
    }
    try {
      const read = readFile ? await readFile(file) : { text: await readFileText(file) };
      if ("problem" in read) setProblem(read.problem);
      else set(read.text);
    } catch {
      setProblem("That file could not be read.");
    }
  };

  return (
    <Panel
      title={label}
      actions={
        <>
          {actions}
          {sample ? (
            <Button size="sm" variant="ghost" onClick={() => set(sample)}>
              <Sparkles /> Sample
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={paste}>
            <ClipboardPaste /> Paste
          </Button>
          {accept ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
                <FileUp /> Open file
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept={accept}
                className="sr-only"
                aria-label="Open a file"
                tabIndex={-1}
                onChange={(e) => {
                  void open(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </>
          ) : null}
          <Button size="sm" variant="ghost" disabled={!value} onClick={() => set("")}>
            <Eraser /> Clear
          </Button>
        </>
      }
    >
      {isLongText(value) ? (
        <LongTextView ref={textareaRef} aria-label={label} value={value} note="It is too long to edit here. The page works on all of it." rows={rows} mono={mono} className="min-h-40" />
      ) : (
        <Textarea ref={textareaRef} aria-label={label} value={value} onChange={(e) => set(e.target.value)} onPaste={onPaste} placeholder={placeholder} rows={rows} mono={mono} className="min-h-40" />
      )}
      {problem ? <Alert tone="warning">{problem}</Alert> : null}
    </Panel>
  );
}

/** Under the text box while a long text is worked on in the background, and when that failed. */
export function TextWorkState({ working, error }: { working: boolean; error: string | null }) {
  if (error) return <Alert tone="error">{error}</Alert>;
  return working ? <LiveRegion as="p" className="text-sm">Working on the whole text…</LiveRegion> : null;
}

/** The formatted clipboard, converted, or null when there is none or the plain form is the better one. */
async function readFormatted(convert: (html: string, plain: string) => string | null): Promise<string | null> {
  if (!navigator.clipboard.read) return null;
  const [item] = await navigator.clipboard.read();
  if (!item?.types.includes("text/html")) return null;
  const read = async (type: string) => (item.types.includes(type) ? (await item.getType(type)).text() : "");
  return convert(await read("text/html"), await read("text/plain"));
}
