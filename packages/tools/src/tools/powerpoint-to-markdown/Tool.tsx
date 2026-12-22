"use client";

import { useMemo, useRef, useState } from "react";
import { Alert, CopyButton, DownloadButton, FileDropzone, FileListItem, LiveRegion, LongTextView, Panel, ResultSlab, Toggle, baseName } from "@toolwright/ui";
import { PPTX_MAX_MB, slidesToMarkdown, type PptxMarkdownOptions } from "@toolwright/core/pptx-markdown";
import { readPptx, type PptxReadResult } from "../../shared/pptx-reader";
import { TOKENIZER_NOTE, useTokenCounts } from "../../shared/token-savings";
import { errorMessage, formatInt, pluralize } from "../../shared/format";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";

const TOGGLES: { key: keyof PptxMarkdownOptions; label: string; hint: string }[] = [
  { key: "slideNumbers", label: "Slide numbers in headings", hint: "Writes \"## Slide 3: Title\" so you can refer to slides by number." },
  { key: "notes", label: "Speaker notes", hint: "Adds each slide's notes below it as a quote." },
  { key: "images", label: "Picture descriptions", hint: "Adds a line for each picture that has alt text." },
  { key: "hidden", label: "Hidden slides", hint: "Includes slides hidden in the presentation." },
];

export default function Tool() {
  const [file, setFile] = useState<File | null>(null);
  const [deck, setDeck] = useState<PptxReadResult | null>(null);
  const [options, setOptions] = useState<PptxMarkdownOptions>({ slideNumbers: true, notes: true, images: true, hidden: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef(0);

  const result = useMemo(() => (deck ? slidesToMarkdown(deck.slides, options) : null), [deck, options]);
  const { counts } = useTokenCounts([result?.markdown ?? ""]);

  async function open(next: File) {
    const id = ++opened.current;
    setFile(next); setDeck(null); setError(null); setBusy(true);
    try {
      const bytes = new Uint8Array(await next.arrayBuffer());
      if (opened.current === id) setDeck(readPptx(next.name, bytes));
    } catch (err) {
      if (opened.current === id) setError(errorMessage(err, "This presentation could not be read."));
    } finally {
      if (opened.current === id) setBusy(false);
    }
  }

  useIncomingFileHandoff(([first]) => { if (first) void open(first); }, { maxMB: PPTX_MAX_MB, onReject: setError });

  function clear() { opened.current++; setFile(null); setDeck(null); setError(null); setBusy(false); }

  return (
    <div className="flex flex-col gap-6">
      {!file ? (
        <FileDropzone accept=".pptx,.ppt" maxSizeMB={PPTX_MAX_MB} label="Drop a PowerPoint presentation (.pptx), or click to browse" onFiles={(files) => { if (files[0]) void open(files[0]); }} onReject={setError} />
      ) : (
        <ul><FileListItem name={file.name} size={file.size} onRemove={clear} /></ul>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {TOGGLES.map((toggle) => (
          <Toggle key={toggle.key} label={toggle.label} hint={toggle.hint} checked={options[toggle.key]} onCheckedChange={(on) => setOptions((current) => ({ ...current, [toggle.key]: on }))} />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">Reads .pptx files from PowerPoint, Google Slides, Keynote and LibreOffice, up to {PPTX_MAX_MB} MB. Each slide becomes a heading with its text, lists and tables below it. Pictures, charts and slide designs are left out. Files stay on your device.</p>
      {busy ? <LiveRegion as="p" className="text-sm">Reading slides…</LiveRegion> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {deck && result ? (
        <div className="flex flex-col gap-4">
          <ResultSlab label="Tokens (o200k)" value={counts ? formatInt(counts[0] ?? 0) : "Counting…"} note={TOKENIZER_NOTE} valueTestId="markdown-tokens" />
          <p className="text-sm text-muted-foreground">
            {[pluralize(result.stats.slides, "slide"), pluralize(result.stats.listItems, "list item"), pluralize(result.stats.tables, "table"), pluralize(result.stats.notes, "slide with notes", "slides with notes")].join(", ")}.
            {result.stats.hiddenSkipped ? ` ${pluralize(result.stats.hiddenSkipped, "hidden slide")} left out.` : ""}
          </p>
          {deck.charts ? <Alert tone="info">{pluralize(deck.charts, "chart or diagram", "charts or diagrams")} left out. Describe any that matter in your prompt.</Alert> : null}
          {!result.markdown ? <Alert tone="warning">No text was found on these slides.</Alert> : (
            <Panel
              title="Markdown"
              actions={
                <>
                  <CopyButton text={result.markdown} label="Copy Markdown" />
                  <DownloadButton data={result.markdown} filename={`${baseName(file?.name ?? "slides")}.md`} mime="text/markdown" label="Download .md" />
                </>
              }
            >
              <LongTextView aria-label="Markdown" dir="auto" rows={18} value={result.markdown} />
            </Panel>
          )}
        </div>
      ) : null}
    </div>
  );
}
