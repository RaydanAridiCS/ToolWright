"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, CopyButton, DownloadButton, Field, FileDropzone, FileListItem, Panel, ResultSlab, Select, Textarea, Toggle, baseName } from "@toolwright/ui";
import { checkOcrFile, OCR_LANGUAGES, OCR_LIMITS, type OcrLanguage } from "@toolwright/core/ocr";
import { wordPageFromOcrLayout } from "@toolwright/core/ocr-layout";
import { pdfToMarkdown, type PdfMarkdownStats } from "@toolwright/core/pdf-to-markdown";
import { recognizeDocument, type OcrProgress } from "../../shared/ocr-client";
import { RunProgress } from "../../shared/pdf-ui";
import { TOKENIZER_NOTE, useTokenCounts } from "../../shared/token-savings";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

interface Picture { file: File; url: string; width: number; height: number }

export default function Tool() {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [language, setLanguage] = useState<OcrLanguage>("eng");
  const [tables, setTables] = useState(true);
  const [markdown, setMarkdown] = useState("");
  const [stats, setStats] = useState<PdfMarkdownStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const controller = useRef<AbortController | null>(null);
  const opened = useRef(0);
  const busy = progress !== null;
  const { counts } = useTokenCounts([markdown]);

  useEffect(() => () => { controller.current?.abort(); }, []);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);

  function reset() {
    controller.current?.abort();
    controller.current = null;
    setProgress(null);
    setMarkdown("");
    setStats(null);
    setError(null);
  }

  async function open(file: File) {
    reset();
    const version = ++opened.current;
    try {
      checkOcrFile(file.size);
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      bitmap.close();
      if (opened.current !== version) return;
      if (width * height > OCR_LIMITS.maxImagePixels) throw new Error("This image is larger than 24 million pixels. Resize it first.");
      setPicture({ file, url: URL.createObjectURL(file), width, height });
    } catch (err) {
      if (opened.current === version) setError(errorMessage(err, "This image could not be opened. Choose a PNG, JPG or WebP file."));
    }
  }

  // A screenshot on the clipboard can be pasted straight onto the page.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      // Pasting into a text field is typing, not an image to convert. The target can be the document itself.
      if (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable='true']")) return;
      const image = [...(event.clipboardData?.files ?? [])].find((file) => file.type.startsWith("image/"));
      if (!image) return;
      event.preventDefault();
      void open(new File([image], image.name && image.name !== "image.png" ? image.name : "pasted-screenshot.png", { type: image.type }));
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
    // open only uses refs and setters, so the listener never needs replacing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function remove() { opened.current++; reset(); setPicture(null); }

  async function run() {
    if (!picture || busy) return;
    reset();
    const stop = new AbortController();
    controller.current = stop;
    setProgress({ label: "Preparing your image", percent: 0 });
    try {
      const result = await recognizeDocument(picture.file, language, false, stop.signal, setProgress, { layout: true });
      if (stop.signal.aborted) return;
      const page = wordPageFromOcrLayout(result.layouts[0] ?? [], picture.width, picture.height);
      const output = pdfToMarkdown([page], { detectTables: tables, removeRepeated: false, markPages: false });
      if (!output.markdown.trim()) throw new Error("No text was found. Try a sharper image, or check the language.");
      setMarkdown(output.markdown);
      setStats(output.stats);
    } catch (err) {
      if (!stop.signal.aborted) setError(errorMessage(err, "Text recognition failed. Try a smaller, clearer image."));
    } finally {
      if (controller.current === stop) { controller.current = null; setProgress(null); }
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {!picture ? (
        <FileDropzone accept=".png,.jpg,.jpeg,.webp" maxSizeMB={OCR_LIMITS.maxFileMB} label="Drop an image or screenshot, or paste one with Ctrl+V" hint="PNG, JPG or WebP of printed text: a screenshot, a slide, a photo of a page. Files stay on your device." onFiles={(files) => { if (files[0]) void open(files[0]); }} onReject={setError} />
      ) : (
        <div className="flex flex-col gap-3">
          <ul><FileListItem name={picture.file.name} size={picture.file.size} onRemove={remove} /></ul>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture.url} alt="The image to convert" className="max-h-72 w-auto max-w-full self-start border border-border object-contain" />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Language of the text">
          {(id) => <Select id={id} value={language} disabled={busy} onChange={(e) => { reset(); setLanguage(e.target.value as OcrLanguage); }}>{OCR_LANGUAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select>}
        </Field>
        <Toggle label="Find tables" hint="Turns aligned columns of figures into Markdown tables." checked={tables} disabled={busy} onCheckedChange={(on) => { reset(); setTables(on); }} className="self-center" />
      </div>
      <p className="text-sm text-muted-foreground">The first run downloads the recognition engine and language from this site. Big text becomes a heading, bullets and numbers become lists, and aligned columns become tables. Printed text reads best; check the result for mistakes.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void run()} disabled={!picture || busy}>Convert to Markdown</Button>
        {busy ? <Button variant="outline" onClick={reset}>Cancel</Button> : null}
      </div>
      {progress ? <RunProgress label={progress.label} done={progress.percent} total={100} /> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {stats ? (
        <div className="flex flex-col gap-4">
          <ResultSlab label="Tokens (o200k)" value={counts ? formatInt(counts[0] ?? 0) : "Counting…"} note={TOKENIZER_NOTE} valueTestId="markdown-tokens" />
          <p className="text-sm text-muted-foreground">
            {[pluralize(stats.headings, "heading"), pluralize(stats.listItems, "list item"), pluralize(stats.tables, "table"), pluralize(stats.paragraphs, "paragraph")].join(", ")}.
          </p>
          <Panel
            title="Markdown"
            actions={
              <>
                <CopyButton text={markdown} label="Copy Markdown" />
                <DownloadButton data={markdown} filename={`${baseName(picture?.file.name ?? "image")}.md`} mime="text/markdown" label="Download .md" />
              </>
            }
          >
            <Textarea aria-label="Markdown" dir="auto" rows={16} value={markdown} onChange={(e) => setMarkdown(e.target.value)} />
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
