"use client";

import { useRef, useState, type ReactNode, type Ref } from "react";
import { ClipboardPaste, Eraser, FileUp, Sparkles } from "lucide-react";
import { Alert, Button, Panel, Textarea, formatFileSize, readFileText } from "@toolwright/ui";

export interface TextSourceProps {
  /** Heading of the panel and accessible name of the text box. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  sample?: string;
  /** File types for "Open file", e.g. ".txt,.md". No button without it. */
  accept?: string;
  /** Largest file it opens, in megabytes. */
  maxFileMB?: number;
  rows?: number;
  mono?: boolean;
  placeholder?: string;
  /** Extra buttons at the start of the row. */
  actions?: ReactNode;
  textareaRef?: Ref<HTMLTextAreaElement>;
}

/**
 * The text box of a tool that does more than "text in, text out": with Sample, Paste, Open file and Clear.
 * It never touches the page address, so it suits private text.
 */
export function TextSource({ label, value, onChange, sample, accept, maxFileMB = 5, rows = 10, mono = false, placeholder = "Type or paste here…", actions, textareaRef }: TextSourceProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (text: string) => {
    setProblem(null);
    onChange(text);
  };
  const paste = async () => {
    try {
      set(await navigator.clipboard.readText());
    } catch {
      setProblem("Your browser blocked clipboard access. Paste with Ctrl+V instead.");
    }
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > maxFileMB * 1024 * 1024) {
      setProblem(`That file is ${formatFileSize(file.size)}. This page opens text files up to ${maxFileMB} MB.`);
      return;
    }
    try {
      set(await readFileText(file));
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
      <Textarea ref={textareaRef} aria-label={label} value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} rows={rows} mono={mono} className="min-h-40" />
      {problem ? <Alert tone="warning">{problem}</Alert> : null}
    </Panel>
  );
}
