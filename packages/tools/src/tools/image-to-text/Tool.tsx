"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, CopyButton, DownloadButton, Field, FileDropzone, FileListItem, LiveRegion, Select, Textarea, baseName } from "@toolwright/ui";
import { assembleOcrText, checkOcrFile, OCR_LANGUAGES, OCR_LIMITS, type OcrLanguage } from "@toolwright/core/ocr";
import { recognizeDocument, type OcrProgress } from "../../shared/ocr-client";
import { LongOcrNote, OcrStopButtons, StoppedNote } from "../../shared/ocr-ui";
import { PdfLoadStatus, PdfSourceCard, RunProgress, usePdfSource } from "../../shared/pdf-ui";
import { errorMessage } from "../../shared/format";
import { ImageHandoffBanner, useImageHandoff } from "../../shared/image-handoff-ui";

export default function Tool() {
  const pdf = usePdfSource({ checkSize: checkOcrFile });
  const [image, setImage] = useState<File | null>(null);
  const [language, setLanguage] = useState<OcrLanguage>("eng");
  const [text, setText] = useState("");
  const [complete, setComplete] = useState(false);
  const [emptyPages, setEmptyPages] = useState(0);
  const [reached, setReached] = useState<{ done: number; total: number; problem?: string }>({ done: 1, total: 1 });
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [opening, setOpening] = useState(false);
  const selection = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const finish = useRef<AbortController | null>(null);
  const handoff = useImageHandoff(([incoming]) => {
    if (incoming) void choose(incoming);
  });
  useEffect(() => () => { selection.current++; controller.current?.abort(); }, []);
  const file = image ?? pdf.source?.file;
  const busy = progress !== null;

  function reset() {
    controller.current?.abort();
    controller.current = null;
    setProgress(null);
    setText("");
    setComplete(false);
    setEmptyPages(0);
    setError(null);
  }

  function remove() { selection.current++; reset(); setOpening(false); setImage(null); pdf.clear(); }

  async function choose(selected: File) {
    remove();
    const version = selection.current;
    setOpening(true);
    try {
      checkOcrFile(selected.size);
      if (selected.type === "application/pdf" || /\.pdf$/i.test(selected.name)) {
        await pdf.load(selected);
      } else {
        // Decode before starting the engine, and bound the pixel allocation passed to OCR.
        const bitmap = await createImageBitmap(selected);
        const pixels = bitmap.width * bitmap.height;
        bitmap.close();
        if (selection.current !== version) return;
        if (pixels > OCR_LIMITS.maxImagePixels) throw new Error("This image exceeds 24 million pixels. Resize it first.");
        setImage(selected);
      }
    } catch (err) {
      if (selection.current === version) setError(errorMessage(err, "This image could not be opened. Choose a valid PNG, JPG or WebP file."));
    } finally { if (selection.current === version) setOpening(false); }
  }

  async function run() {
    if (!file || busy) return;
    reset();
    const stop = new AbortController();
    controller.current = stop;
    const reading = (finish.current = new AbortController());
    setProgress({ label: "Preparing your document", percent: 0 });
    try {
      if (pdf.source) checkOcrFile(file.size, pdf.source.info.pageCount);
      const result = await recognizeDocument(file, language, !!pdf.source, stop.signal, setProgress, { finish: reading.signal });
      if (stop.signal.aborted) return;
      setText(assembleOcrText(result.pages));
      setReached({ done: result.pages.length, total: result.pageCount, problem: result.problem });
      setEmptyPages(result.pages.filter((page) => !page.trim()).length);
      setComplete(true);
    } catch (err) {
      if (!stop.signal.aborted) setError(errorMessage(err, "Text recognition failed. Try a smaller, clearer image."));
    } finally {
      if (controller.current === stop) { controller.current = null; setProgress(null); }
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <ImageHandoffBanner state={handoff} onClear={remove} />
      {!file ? <FileDropzone accept=".png,.jpg,.jpeg,.webp,.pdf" maxSizeMB={OCR_LIMITS.maxFileMB} label="Drop an image or scanned PDF" hint="PNG, JPG, WebP or PDF. Up to 100 MB and 100 PDF pages. Files stay on your device." disabled={opening || pdf.loading} onFiles={(files) => { handoff.dismiss(); if (files[0]) void choose(files[0]); }} onReject={setError} />
        : image ? <ul><FileListItem name={image.name} size={image.size} onRemove={remove} /></ul>
          : pdf.source ? <PdfSourceCard source={pdf.source} onRemove={remove} /> : null}
      <PdfLoadStatus pdf={pdf} />
      {opening || pdf.loading ? <LiveRegion as="p" role="status" className="text-sm text-muted-foreground">Opening your document...</LiveRegion> : null}
      <Field label="Document language" hint="Choose the language printed in your document.">
        {(id) => <Select id={id} value={language} disabled={busy} onChange={(e) => { reset(); setLanguage(e.target.value as OcrLanguage); }}>{OCR_LANGUAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select>}
      </Field>
      <p className="text-sm text-muted-foreground">The first run downloads the recognition engine and selected language from this site. Clear, upright printed text works best; review the result for mistakes.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void run()} disabled={!file || busy || pdf.loading}>Extract text</Button>
        <OcrStopButtons progress={progress} onCancel={reset} onFinish={() => finish.current?.abort()} />
      </div>
      {!complete ? <LongOcrNote pages={pdf.source?.info.pageCount} /> : null}
      {progress ? <RunProgress label={progress.label} done={progress.percent} total={100} /> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {complete ? <div className="flex flex-col gap-4">
        <StoppedNote {...reached} />
        {emptyPages > 0 ? <Alert tone="warning">No text was found on {emptyPages} {emptyPages === 1 ? "page" : "pages"}. Try a clearer image and check the selected language.</Alert> : null}
        <Field label="Recognized text" hint="You can correct mistakes before copying or downloading.">{(id) => <Textarea id={id} dir="auto" rows={16} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
        <div className="flex flex-wrap gap-2"><CopyButton text={text} label="Copy text" /><DownloadButton data={text} filename={`${baseName(file?.name ?? "document")}.txt`} mime="text/plain;charset=utf-8" label="Download .txt" /></div>
      </div> : null}
    </div>
  );
}
