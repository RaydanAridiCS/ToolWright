"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, CopyButton, DownloadButton, Field, LongTextView, Panel, ResultSlab, Select, Stat, StatGrid, Toggle, baseName } from "@toolwright/ui";
import { checkWordFile } from "@toolwright/core/word-layout";
import { OCR_LANGUAGES, type OcrLanguage } from "@toolwright/core/ocr";
import { pdfToMarkdown, type PdfMarkdownStats } from "@toolwright/core/pdf-to-markdown";
import { readPdfLayout, type WordReadMode } from "../../shared/pdf-word-convert";
import { PdfDrop, PdfLoadStatus, PdfSourceCard, RunProgress, usePdfSource } from "../../shared/pdf-ui";
import type { OcrProgress } from "../../shared/ocr-client";
import { TOKENIZER_NOTE, useTokenCounts } from "../../shared/token-savings";
import { LongOcrNote, OcrStopButtons, StoppedNote } from "../../shared/ocr-ui";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

interface Result { markdown: string; stats: PdfMarkdownStats; ocrPages: number; emptyPages: number; done: number; pageCount: number; problem?: string }

export default function Tool() {
  const pdf = usePdfSource({ checkSize: checkWordFile });
  const [mode, setMode] = useState<WordReadMode>("auto");
  const [language, setLanguage] = useState<OcrLanguage>("eng");
  const [detectTables, setDetectTables] = useState(true);
  const [removeRepeated, setRemoveRepeated] = useState(true);
  const [markPages, setMarkPages] = useState(false);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const finish = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const { counts, error: tokenError } = useTokenCounts([result?.markdown ?? ""]);
  const busy = progress !== null, source = pdf.source;

  function reset() { controller.current?.abort(); controller.current = null; setProgress(null); setResult(null); setError(null); }
  function remove() { reset(); pdf.clear(); }
  async function run() {
    if (!source || busy) return;
    reset(); const stop = new AbortController(); controller.current = stop;
    const reading = (finish.current = new AbortController());
    setProgress({ label: "Preparing your PDF", percent: 0 });
    try {
      checkWordFile(source.file.size, source.info.pageCount);
      const read = await readPdfLayout(source.file, { mode, language, includeImages: false, signal: stop.signal, finish: reading.signal, onProgress: setProgress });
      setProgress({ label: "Writing Markdown", percent: 100 });
      const { markdown, stats } = pdfToMarkdown(read.pages, { detectTables: detectTables && mode !== "ocr", removeRepeated, markPages });
      if (!stop.signal.aborted) setResult({ markdown, stats, done: read.pages.length, pageCount: read.pageCount, problem: read.problem, ocrPages: read.ocrPages, emptyPages: read.pages.filter((page) => !page.rows.length).length });
    } catch (err) { if (!stop.signal.aborted) setError(errorMessage(err, "This PDF could not be converted to Markdown.")); }
    finally { if (controller.current === stop) { controller.current = null; setProgress(null); } }
  }

  const tokens = result && counts?.[0] !== undefined ? formatInt(counts[0]) : null;
  return <div className="flex flex-col gap-6">
    {!source ? <PdfDrop onFile={(file) => { reset(); try { checkWordFile(file.size); void pdf.load(file); } catch (err) { pdf.setError(errorMessage(err)); } }} onReject={pdf.setError} loading={pdf.loading} /> : <PdfSourceCard source={source} onRemove={remove} />}
    <PdfLoadStatus pdf={pdf} />
    <Field label="Read PDF content" hint="Automatic mode reads existing text and uses OCR on pages without text.">{(id) => <Select id={id} value={mode} disabled={busy} onChange={(event) => { reset(); setMode(event.target.value as WordReadMode); }}>
      <option value="auto">Automatic: text and scanned pages</option><option value="text">Existing text only</option><option value="ocr">Recognize every page (OCR)</option>
    </Select>}</Field>
    {mode !== "text" ? <Field label="OCR language">{(id) => <Select id={id} value={language} disabled={busy} onChange={(event) => { reset(); setLanguage(event.target.value as OcrLanguage); }}>{OCR_LANGUAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select>}</Field> : null}
    <Toggle label="Detect tables" hint="Turns three or more rows of aligned cells into a Markdown table. Turn off for documents with text columns." checked={detectTables} disabled={busy || mode === "ocr"} onCheckedChange={(value) => { reset(); setDetectTables(value); }} />
    <Toggle label="Remove repeated headers and footers" hint="Drops lines that repeat in the top or bottom margin of most pages, and page numbers. Needs 3 or more pages." checked={removeRepeated} disabled={busy} onCheckedChange={(value) => { reset(); setRemoveRepeated(value); }} />
    <Toggle label="Mark pages" hint="Adds <!-- page 2 --> before each page, so an AI can say which page an answer came from." checked={markPages} disabled={busy} onCheckedChange={(value) => { reset(); setMarkPages(value); }} />
    <p className="text-sm text-muted-foreground">Up to 100 MB and 300 pages, or 100 pages with OCR. Images and drawings are left out. Check multi-column pages and complex tables after converting. Files stay on your device.</p>
    <div className="flex flex-wrap gap-2"><Button disabled={!source || busy || pdf.loading} onClick={() => void run()}>Convert to Markdown</Button><OcrStopButtons progress={progress} onCancel={reset} onFinish={() => finish.current?.abort()} /></div>
    {mode === "ocr" && !result ? <LongOcrNote pages={source?.info.pageCount} /> : null}
    {progress ? <RunProgress label={progress.label} done={progress.percent} total={100} /> : null}
    {error ? <Alert tone="error">{error}</Alert> : null}
    {result ? <div className="flex flex-col gap-4">
      <StoppedNote done={result.done} total={result.pageCount} problem={result.problem} />
      <ResultSlab label="AI tokens (o200k)" value={tokens ?? (tokenError ? "–" : "Counting…")} note={tokenError ?? TOKENIZER_NOTE} valueTestId="markdown-tokens" />
      <StatGrid>
        <Stat label="Headings" value={result.stats.headings} />
        <Stat label="Paragraphs" value={result.stats.paragraphs} />
        <Stat label="List items" value={result.stats.listItems} />
        <Stat label="Tables" value={result.stats.tables} />
        <Stat label="Repeated lines removed" value={result.stats.removedLines} />
        <Stat label="Pages read with OCR" value={result.ocrPages} />
      </StatGrid>
      {result.emptyPages ? <Alert tone="warning">No text was found on {pluralize(result.emptyPages, "page")}. {mode === "text" ? "Try Automatic mode to read scanned pages." : "Check the OCR language and the scan quality."}</Alert> : null}
      {!result.markdown ? <Alert tone="warning">No text was found in this PDF.</Alert> : <Panel title="Markdown" actions={<>
        <CopyButton text={result.markdown} label="Copy Markdown" />
        <DownloadButton data={result.markdown} filename={`${baseName(source?.file.name ?? "document")}.md`} mime="text/markdown" label="Download .md" />
      </>}>
        <LongTextView aria-label="Markdown" rows={18} value={result.markdown} />
      </Panel>}
    </div> : null}
  </div>;
}
