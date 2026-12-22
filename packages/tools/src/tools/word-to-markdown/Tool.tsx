"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, CopyButton, DownloadButton, FileDropzone, FileListItem, LiveRegion, Panel, Textarea, Toggle, baseName } from "@toolwright/ui";
import { DOCX_MAX_MB } from "@toolwright/core/word-to-markdown";
import { docxToMarkdown, type DocxMarkdownResult } from "../../shared/docx-markdown";
import { TokenSavings } from "../../shared/token-savings";
import { errorMessage, pluralize } from "../../shared/format";

export default function Tool() {
  const [file, setFile] = useState<File | null>(null);
  const [links, setLinks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DocxMarkdownResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  useEffect(() => {
    if (!file) return;
    const id = ++run.current;
    setBusy(true); setError(null); setResult(null);
    file.arrayBuffer()
      .then((buffer) => docxToMarkdown(file.name, buffer, { links }))
      .then((output) => { if (run.current === id) setResult(output); },
        (err) => { if (run.current === id) setError(errorMessage(err, "This Word document could not be converted.")); })
      .finally(() => { if (run.current === id) setBusy(false); });
  }, [file, links]);

  function clear() { run.current++; setFile(null); setResult(null); setError(null); setBusy(false); }

  return <div className="flex flex-col gap-6">
    {!file ? <FileDropzone accept=".docx,.doc" maxSizeMB={DOCX_MAX_MB} label="Drop a Word document (.docx), or click to browse" onFiles={(files) => setFile(files[0] ?? null)} onReject={setError} />
      : <ul><FileListItem name={file.name} size={file.size} onRemove={clear} /></ul>}
    <Toggle label="Keep links" hint="Writes links as [text](address). Turn off to keep only the link text, which uses fewer tokens." checked={links} disabled={busy} onCheckedChange={setLinks} />
    <p className="text-sm text-muted-foreground">Reads .docx files from Word, Google Docs and LibreOffice, up to {DOCX_MAX_MB} MB. Headings, lists, tables, links, bold and italic are kept; pictures are left out. Files stay on your device.</p>
    {busy ? <LiveRegion as="p" className="text-sm">Converting…</LiveRegion> : null}
    {error ? <Alert tone="error">{error}</Alert> : null}
    {result ? <div className="flex flex-col gap-4">
      <TokenSavings before={result.html} after={result.markdown} beforeLabel="Word as HTML" afterLabel="Markdown" />
      {result.images ? <Alert tone="info">{pluralize(result.images, "picture")} left out. Describe any that matter in your prompt.</Alert> : null}
      {result.warnings.length ? <Alert tone="warning">Some formatting was simplified: {result.warnings.join("; ")}.</Alert> : null}
      {!result.markdown ? <Alert tone="warning">No text was found in this document.</Alert> : <Panel title="Markdown" actions={<>
        <CopyButton text={result.markdown} label="Copy Markdown" />
        <DownloadButton data={result.markdown} filename={`${baseName(file?.name ?? "document")}.md`} mime="text/markdown" label="Download .md" />
      </>}>
        <Textarea aria-label="Markdown" readOnly rows={18} value={result.markdown} />
      </Panel>}
    </div> : null}
  </div>;
}
