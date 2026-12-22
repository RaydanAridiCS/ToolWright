"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, DownloadButton, Field, LiveRegion, Select, Toggle, baseName, formatFileSize } from "@toolwright/ui";
import { checkOcrFile, OCR_LANGUAGES, type OcrLanguage } from "@toolwright/core/ocr";
import { recognizeDocument, type OcrProgress } from "../../shared/ocr-client";
import { LongOcrNote, OcrStopButtons, StoppedNote } from "../../shared/ocr-ui";
import { ContinueWith, PdfDrop, PdfLoadStatus, PdfSourceCard, RunProgress, usePdfSource } from "../../shared/pdf-ui";
import { errorMessage, pluralize } from "../../shared/format";

interface Result { data: Uint8Array; skipped: number; empty: number; recognized: number; pages: number; done: number; problem?: string }

export default function Tool() {
  const pdf = usePdfSource({ checkSize: checkOcrFile });
  const [language, setLanguage] = useState<OcrLanguage>("eng");
  const [skipExistingText, setSkipExistingText] = useState(true);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const finish = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const busy = progress !== null;
  const source = pdf.source;
  const filename = `${baseName(source?.file.name ?? "document")}-searchable.pdf`;

  function reset() { controller.current?.abort(); controller.current = null; setProgress(null); setResult(null); setError(null); }
  function remove() { reset(); pdf.clear(); }
  async function run() {
    if (!source || busy) return;
    reset();
    const stop = new AbortController();
    controller.current = stop;
    const reading = (finish.current = new AbortController());
    setProgress({ label: "Preparing your PDF", percent: 0 });
    try {
      checkOcrFile(source.file.size, source.info.pageCount);
      const read = await recognizeDocument(source.file, language, true, stop.signal, setProgress, { pdfTextOnly: true, skipExistingText, finish: reading.signal });
      if (stop.signal.aborted) return;
      setProgress({ label: "Adding searchable text to the original pages", percent: 100 });
      const { addSearchableText } = await import("@toolwright/core/searchable-pdf");
      // Pages after a stop stay as they are.
      const layers = Array.from({ length: read.pageCount }, (_, index) => read.pages[index]?.trim() ? read.textLayers[index] ?? null : null);
      const recognized = layers.filter(Boolean).length;
      const data = recognized === 0 ? source.bytes : await addSearchableText(source.bytes, layers, { signal: stop.signal });
      if (!stop.signal.aborted) setResult({ data, skipped: read.skippedPages, recognized, empty: read.pages.length - read.skippedPages - recognized, pages: source.info.pageCount, done: read.pages.length, problem: read.problem });
    } catch (err) { if (!stop.signal.aborted) setError(errorMessage(err, "This PDF could not be made searchable. Try again with a smaller document.")); }
    finally { if (controller.current === stop) { controller.current = null; setProgress(null); } }
  }

  return <div className="flex flex-col gap-6">
    {!source ? <PdfDrop onFile={(file) => { reset(); try { checkOcrFile(file.size); void pdf.load(file); } catch (err) { pdf.setError(errorMessage(err)); } }} onReject={pdf.setError} loading={pdf.loading} /> : <PdfSourceCard source={source} onRemove={remove} />}
    <PdfLoadStatus pdf={pdf} />
    <Field label="Document language">{(id) => <Select id={id} value={language} disabled={busy} onChange={(event) => { reset(); setLanguage(event.target.value as OcrLanguage); }}>{OCR_LANGUAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select>}</Field>
    <Toggle label="Skip pages with existing text" hint="Skips a page if any selectable text is found, including a header or an earlier OCR layer." checked={skipExistingText} disabled={busy} onCheckedChange={(value) => { reset(); setSkipExistingText(value); }} />
    <p className="text-sm text-muted-foreground">Up to 100 MB and 100 pages. Engine and language files load from this site on the first run. Clear, upright scans work best; review recognized words in your PDF reader.</p>
    <div className="flex flex-wrap gap-2"><Button onClick={() => void run()} disabled={!source || busy || pdf.loading}>Make searchable PDF</Button><OcrStopButtons progress={progress} onCancel={reset} onFinish={() => finish.current?.abort()} /></div>
    {!result ? <LongOcrNote pages={source?.info.pageCount} /> : null}
    {progress ? <RunProgress label={progress.label} done={progress.percent} total={100} /> : null}
    {error ? <Alert tone="error">{error}</Alert> : null}
    {result ? <div className="flex flex-col gap-4">
      <StoppedNote done={result.done} total={result.pages} problem={result.problem} />
      <LiveRegion as="p" role="status" className="text-sm">{result.skipped === result.pages ? "Every page already contains text. Your original PDF is ready to download." : `Added searchable text to ${result.recognized} of ${pluralize(result.pages, "page")}. Skipped ${pluralize(result.skipped, "page")} with existing text.`}</LiveRegion>
      {result.empty ? <Alert tone="warning">No words were recognized on {pluralize(result.empty, "page")}. Those pages may be blank, unclear or in another language. Pages with no recognized words were kept as they were.</Alert> : null}
      <p className="text-sm text-muted-foreground">Original: {formatFileSize(source?.file.size ?? 0)}. Result: {formatFileSize(result.data.length)}. Adding text usually makes a PDF larger.</p>
      <DownloadButton data={result.data} filename={filename} mime="application/pdf" label="Download searchable PDF" />
      <ContinueWith data={result.data} filename={filename} />
    </div> : null}
  </div>;
}
