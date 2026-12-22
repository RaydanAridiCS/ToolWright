"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Eraser, FileText, FolderOpen } from "lucide-react";
import { Alert, Button, Field, Input, LiveRegion, Panel, SegmentedControl, Select, Textarea, Toggle, readFileText } from "@toolwright/ui";
import type { MdDocumentStats } from "@toolwright/core/markdown-document";
import { DownloadResult, JobError, RunButton, useJob } from "./pdf-ui";
import { loadPdfFont } from "./pdf-fonts";
import { usePagePreview } from "./pdf-page-preview";
import { buildWordFromMarkdown } from "./word-client";
import { pluralize } from "./format";
import { useTextHandoff } from "./use-text-handoff";

export const MARKDOWN_SAMPLE = `# Project update

The new release is **faster** and *smaller*. Read the [release notes](https://example.com/notes) for details.

## What changed

- Start-up time cut in half
- Downloads are 30% smaller
  - Images load on demand
- [x] Docs updated
- [ ] Translations

1. Install the update
2. Restart the app

> Tip: keep a backup before you update.

| Platform | Start-up | Download |
| -------- | -------: | -------: |
| Windows  | 1.2 s    | 48 MB    |
| macOS    | 0.9 s    | 52 MB    |

\`\`\`bash
npm install my-app@latest
\`\`\`
`;

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
type PageSize = "a4" | "letter";
type Result = { format: "pdf"; data: Uint8Array; pages: number; skipped: string[] } | { format: "word"; data: Uint8Array; stats: MdDocumentStats };

/** A file name from the title, or from the first heading of the Markdown. */
function fileName(title: string, markdown: string, extension: string): string {
  const source = title.trim() || /^#{1,6}[ \t]+(.+?)[ \t#]*$/m.exec(markdown)?.[1] || "document";
  const slug = source.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "").toLowerCase();
  return `${slug || "document"}.${extension}`;
}

function PagePreview({ data, name }: { data: Uint8Array; name: string }) {
  const file = useMemo(() => new File([data as BlobPart], name, { type: "application/pdf" }), [data, name]);
  const { url, failed } = usePagePreview(file, 0, 900);
  if (failed) return null;
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm text-muted-foreground">Page 1 preview</figcaption>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="Preview of the first page of the PDF" className="w-full max-w-xl border border-border bg-white" />
      ) : (
        <LiveRegion as="p" className="text-sm text-muted-foreground">Drawing the preview…</LiveRegion>
      )}
    </figure>
  );
}

/** Editor, options and result shared by Markdown to PDF and Markdown to Word. */
export function MarkdownExport({ format }: { format: "pdf" | "word" }) {
  const [markdown, setMarkdown] = useState("");
  const carried = useTextHandoff(format === "pdf" ? "markdown-to-pdf" : "markdown-to-word");
  useEffect(() => {
    if (carried) setMarkdown(carried.text);
  }, [carried]);
  const [title, setTitle] = useState("");
  const [pageSize, setPageSize] = useState<PageSize>("a4");
  const [textSize, setTextSize] = useState<"10" | "11" | "13">("11");
  const [pageNumbers, setPageNumbers] = useState(true);
  const job = useJob<Result>();
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const { reset } = job;

  // Any change to the input makes the last file out of date.
  useEffect(() => reset(), [markdown, title, pageSize, textSize, pageNumbers, reset]);
  useEffect(() => () => abort.current?.abort(), []);

  async function openFile(file: File | undefined) {
    if (!file) return;
    setMarkdown(await readFileText(file));
  }

  async function create(): Promise<Result> {
    if (format === "pdf") {
      const { markdownToPdf } = await import("@toolwright/core/markdown-to-pdf");
      const result = await markdownToPdf(markdown, { pageSize, fontSize: Number(textSize), pageNumbers, title, loadFont: loadPdfFont });
      return { format, ...result };
    }
    abort.current?.abort();
    abort.current = new AbortController();
    const result = await buildWordFromMarkdown(markdown, title, pageSize, abort.current.signal);
    return { format, ...result };
  }

  const name = fileName(title, markdown, format === "pdf" ? "pdf" : "docx");
  const result = job.result;

  return (
    <div className="flex flex-col gap-5">
      <Panel
        title="Markdown"
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => setMarkdown(MARKDOWN_SAMPLE)}>
              <FileText /> Sample
            </Button>
            <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()}>
              <FolderOpen /> Open file
            </Button>
            <Button size="sm" variant="ghost" disabled={!markdown} onClick={() => setMarkdown("")}>
              <Eraser /> Clear
            </Button>
          </>
        }
      >
        <input
          ref={fileInput}
          type="file"
          accept=".md,.markdown,.mdown,.txt"
          className="sr-only"
          tabIndex={-1}
          aria-label="Open a Markdown file"
          onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ""; }}
        />
        <Textarea aria-label="Markdown" rows={16} className="min-h-72" value={markdown} onChange={(e) => setMarkdown(e.target.value)} placeholder="# Paste an answer from ChatGPT, Claude or Gemini, or any Markdown…" />
      </Panel>

      <div className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Title" hint="Stored in the file. Leave empty to use the first heading.">
          {(id) => <Input id={id} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <Field label="Page size">
          {(id) => (
            <Select id={id} value={pageSize} onChange={(e) => setPageSize(e.target.value as PageSize)}>
              <option value="a4">A4</option>
              <option value="letter">US Letter</option>
            </Select>
          )}
        </Field>
        {format === "pdf" ? (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium" aria-hidden="true">Text size</span>
              <SegmentedControl
                label="Text size"
                value={textSize}
                onValueChange={setTextSize}
                options={[
                  { value: "10", label: "Small" },
                  { value: "11", label: "Normal" },
                  { value: "13", label: "Large" },
                ]}
              />
            </div>
            <Toggle label="Page numbers" checked={pageNumbers} onCheckedChange={setPageNumbers} className="self-center" />
          </>
        ) : null}
      </div>

      <RunButton busy={job.busy} disabled={!markdown.trim()} onClick={() => job.run(create)}>
        {format === "pdf" ? "Create PDF" : "Create Word document"}
      </RunButton>

      <JobError error={job.error} />
      {result?.format === "pdf" ? (
        <>
          <DownloadResult data={result.data} filename={name} note={pluralize(result.pages, "page")} />
          {result.skipped.length ? (
            <Alert tone="warning">
              Left out {pluralize(result.skipped.length, "character")} the PDF fonts cannot print: {result.skipped.slice(0, 12).join(" ")}. Emoji and some symbols are not supported. Markdown to Word keeps them.
            </Alert>
          ) : null}
          <PagePreview data={result.data} name={name} />
        </>
      ) : null}
      {result?.format === "word" ? (
        <DownloadResult
          data={result.data}
          filename={name}
          mime={DOCX}
          continueWith={false}
          note={[pluralize(result.stats.headings, "heading"), pluralize(result.stats.tables, "table"), pluralize(result.stats.words, "word")].join(", ")}
        />
      ) : null}
    </div>
  );
}
