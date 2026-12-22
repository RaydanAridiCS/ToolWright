"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, DownloadButton, Field, ResultSlab, Select, Stat, StatGrid, Toggle, baseName } from "@toolwright/ui";
import { checkWordFile } from "@toolwright/core/word-layout";
import { OCR_LANGUAGES, type OcrLanguage } from "@toolwright/core/ocr";
import { convertPdfToWord, type WordReadMode } from "../../shared/pdf-word-convert";
import { PdfDrop, PdfLoadStatus, PdfSourceCard, RunProgress, usePdfSource } from "../../shared/pdf-ui";
import type { OcrProgress } from "../../shared/ocr-client";
import { LongOcrNote, OcrStopButtons, StoppedNote } from "../../shared/ocr-ui";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

type Result = Awaited<ReturnType<typeof convertPdfToWord>>;
export default function Tool() {
  const pdf = usePdfSource({ checkSize: checkWordFile });
  const [mode, setMode] = useState<WordReadMode>("auto");
  const [language, setLanguage] = useState<OcrLanguage>("eng");
  const [includeImages, setIncludeImages] = useState(true);
  const [detectTables, setDetectTables] = useState(true);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const finish = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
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
      const output = await convertPdfToWord(source.file, { mode, language, includeImages, detectTables, signal: stop.signal, finish: reading.signal, onProgress: setProgress });
      if (!stop.signal.aborted) setResult(output);
    } catch (err) { if (!stop.signal.aborted) setError(errorMessage(err, "This PDF could not be converted to Word.")); }
    finally { if (controller.current === stop) { controller.current = null; setProgress(null); } }
  }
  return <div className="flex flex-col gap-6">
    {!source ? <PdfDrop onFile={(file) => { reset(); try { checkWordFile(file.size); void pdf.load(file); } catch (err) { pdf.setError(errorMessage(err)); } }} onReject={pdf.setError} loading={pdf.loading} /> : <PdfSourceCard source={source} onRemove={remove} />}
    <PdfLoadStatus pdf={pdf} />
    <Field label="Read PDF content" hint="Automatic mode reads existing text and uses OCR on pages without text.">{(id) => <Select id={id} value={mode} disabled={busy} onChange={(event) => { reset(); setMode(event.target.value as WordReadMode); }}>
      <option value="auto">Automatic: text and scanned pages</option><option value="text">Existing text only</option><option value="ocr">Recognize every page (OCR)</option>
    </Select>}</Field>
    {mode !== "text" ? <Field label="OCR language">{(id) => <Select id={id} value={language} disabled={busy} onChange={(event) => { reset(); setLanguage(event.target.value as OcrLanguage); }}>{OCR_LANGUAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select>}</Field> : null}
    <Toggle label="Include embedded images" hint="Includes supported pictures in reading order. Whole-page scan images and vector drawings are omitted." checked={includeImages} disabled={busy || mode === "ocr"} onCheckedChange={(value) => { reset(); setIncludeImages(value); }} />
    <Toggle label="Detect basic tables" hint="Looks for at least three rows of aligned cells. Turn off for documents with text columns." checked={detectTables} disabled={busy || mode === "ocr"} onCheckedChange={(value) => { reset(); setDetectTables(value); }} />
    <p className="text-sm text-muted-foreground">Up to 100 MB and 300 pages, or 100 pages with OCR. Text is reflowed into editable Word content. Review columns, tables and formatting after conversion. Files stay on your device.</p>
    <div className="flex flex-wrap gap-2"><Button disabled={!source || busy || pdf.loading} onClick={() => void run()}>Convert to Word</Button><OcrStopButtons progress={progress} onCancel={reset} onFinish={() => finish.current?.abort()} /></div>
    {mode === "ocr" && !result ? <LongOcrNote pages={source?.info.pageCount} /> : null}
    {progress ? <RunProgress label={progress.label} done={progress.percent} total={100} /> : null}
    {error ? <Alert tone="error">{error}</Alert> : null}
    {result ? <div className="flex flex-col gap-4">
      <StoppedNote done={result.done} total={result.pageCount} problem={result.problem} />
      <ResultSlab label="Editable words" value={formatInt(result.stats.words)} note={`${pluralize(result.stats.pages, "source page")}; ${pluralize(result.ocrPages, "page")} read with OCR`} />
      <StatGrid><Stat label="Paragraphs" value={result.stats.paragraphs} /><Stat label="Tables" value={result.stats.tables} /><Stat label="Images" value={result.stats.images} /></StatGrid>
      {result.emptyPages ? <Alert tone="warning">No text was found on {pluralize(result.emptyPages, "page")}. {mode === "text" ? "Try Automatic mode to read scanned pages." : "Check the selected OCR language and scan quality."}</Alert> : null}
      {result.skippedImages && includeImages ? <Alert tone="warning">Some images were omitted, including page-sized scans or unsupported image types. Vector graphics are not converted.</Alert> : null}
      <DownloadButton data={result.data} filename={`${baseName(source?.file.name ?? "document")}.docx`} mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document" label="Download Word document" />
    </div> : null}
  </div>;
}
