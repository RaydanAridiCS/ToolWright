"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { VERDICT_TEXT, readImageLabels, type ImageLabel, type ImageLabels, type LabelStep } from "@toolwright/core/image-labels";
import { Alert, CopyButton, FileDropzone, LiveRegion, Panel, ResultSlab, ScrollArea, formatFileSize, readFileBytes } from "@toolwright/ui";
import { errorMessage } from "../../shared/format";

const MAX_MB = 200;

const VERDICT_NOTE: Record<ImageLabels["verdict"], string> = {
  ai: "This is what the file says. The signature was not checked, and a label can be faked.",
  labels: "This is what the file says. It does not rule out AI: not every tool writes a label, and a label can be changed or faked.",
  none: "This does not mean the image is real. Labels are removed by many apps and by a screenshot.",
};

/** "2026-12-01T10:00:00Z" as "2026-12-01 10:00 UTC". Anything else stays as the file has it. */
function showDate(when: string): string {
  const m = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.exec(when);
  return m ? `${m[1]} ${m[2]}${m[3] === "Z" ? " UTC" : m[3] ? ` (UTC${m[3]})` : ""}` : when.slice(0, 60);
}

/** The file decides how long a name is. The full one is in the raw values. */
const short = (text: string, max = 120) => (text.length > max ? `${text.slice(0, max)}…` : text);

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="font-medium text-primary underline" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function Step({ step }: { step: LabelStep }) {
  const about = [step.tool ? short(step.tool) : "", step.when ? showDate(step.when) : ""].filter(Boolean).join(", ");
  return (
    <li className="break-words">
      <span className="font-medium text-foreground">{step.what}</span>
      {step.source ? (
        <>
          : <span className={step.ai ? "bg-marker px-1 text-marker-foreground" : ""}>{step.source}</span>
        </>
      ) : null}
      {about ? <span> ({about})</span> : null}
      {step.note ? <span>. {short(step.note, 300)}</span> : null}
    </li>
  );
}

const SHOWN_STEPS = 30;

function Label({ label, number }: { label: ImageLabel; number: number }) {
  const steps = label.steps ?? [];
  return (
    <li className="flex gap-4 border-b border-border bg-card px-4 py-3">
      <span aria-hidden className="font-mono text-sm text-muted-foreground">
        {String(number).padStart(2, "0")}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold">{label.title}</h3>
        <p className="mt-0.5 break-words text-sm">{label.says}</p>
        {label.tool && label.kind !== "software" ? <p className="mt-1 break-words text-sm text-muted-foreground">Written by: {short(label.tool)}</p> : null}
        {steps.length ? (
          <>
            <p className="label-plate mt-3">History in the file</p>
            <ol className="mt-1 flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
              {steps.slice(0, SHOWN_STEPS).map((s, i) => (
                <Step key={i} step={s} />
              ))}
            </ol>
            {steps.length > SHOWN_STEPS ? <p className="mt-1 text-sm text-muted-foreground">And {steps.length - SHOWN_STEPS} more. All of them are in the raw values.</p> : null}
          </>
        ) : null}
      </div>
    </li>
  );
}

interface Opened {
  name: string;
  size: number;
  url: string;
  result: ImageLabels;
}

export default function Tool() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drawable, setDrawable] = useState(true);
  const turn = useRef(0);

  const url = opened?.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const open = async (file: File | undefined) => {
    if (!file) return;
    const mine = ++turn.current;
    setError(null);
    setOpened(null);
    setBusy(true);
    try {
      const result = readImageLabels(await readFileBytes(file));
      if (mine !== turn.current) return;
      setDrawable(true);
      setOpened({ name: file.name, size: file.size, url: URL.createObjectURL(new Blob([file], { type: `image/${result.kind}` })), result });
    } catch (e) {
      if (mine === turn.current) setError(errorMessage(e, "This file could not be read."));
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  };

  const result = opened?.result;
  return (
    <div className="flex flex-col gap-5">
      <FileDropzone
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        maxSizeMB={MAX_MB}
        label={opened ? "Drop another picture here, or click to browse" : "Drop a picture here, or click to browse"}
        hint={`JPEG, PNG or WebP, up to ${MAX_MB} MB. Use the file you were given, not a screenshot of it. It is read on your device.`}
        onReject={(message) => {
          turn.current++;
          setBusy(false);
          setOpened(null);
          setError(message);
        }}
        onFiles={([file]) => void open(file)}
      />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {busy ? <LiveRegion as="p" role="status">Reading the file…</LiveRegion> : null}

      {opened && result ? (
        <>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {drawable ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={opened.url} alt={`Preview of ${opened.name}`} onError={() => setDrawable(false)} className="max-h-48 max-w-full shrink-0 self-start border border-border object-contain sm:max-w-64" />
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <p className="break-all text-sm text-muted-foreground">
                {opened.name}, {formatFileSize(opened.size)}
              </p>
              <ResultSlab label="Labels in the file" size="md" value={VERDICT_TEXT[result.verdict]} valueTestId="verdict" note={VERDICT_NOTE[result.verdict]} />
            </div>
          </div>

          {result.incomplete ? <Alert tone="warning">A part of the labels is compressed, damaged or cut off, and could not be read. There may be more in the file than this page shows.</Alert> : null}

          {result.labels.length ? (
            <Panel title="What each label says">
              <ol aria-label="Labels found" className="border-x border-t border-border">
                {result.labels.map((label, i) => (
                  <Label key={i} label={label} number={i + 1} />
                ))}
              </ol>
            </Panel>
          ) : null}

          {result.raw.length ? (
            <Panel title="Raw values" actions={<CopyButton text={result.raw.map((r) => `${r.where}: ${r.name}\n${r.value}`).join("\n\n")} label="Copy all" size="sm" variant="ghost" />}>
              <ScrollArea label="Raw label values" className="max-h-96 border border-border bg-card">
                <dl className="divide-y divide-border">
                  {result.raw.map((r, i) => (
                    <div key={i} className="px-4 py-2.5">
                      <dt className="break-words text-sm text-muted-foreground">
                        {r.where}: <span className="font-mono">{r.name}</span>
                      </dt>
                      <dd className="mt-1 whitespace-pre-wrap break-all font-mono text-[13px]">{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </ScrollArea>
            </Panel>
          ) : null}
        </>
      ) : null}

      <Alert tone="info" title="What this page cannot see">
        An invisible watermark in the picture itself, such as SynthID, cannot be read here. This page also does not judge the picture by how it looks. OpenAI says that images made with ChatGPT carry both Content Credentials and SynthID, and that a
        screenshot or a conversion can remove the Content Credentials (<Link href="https://help.openai.com/en/articles/8912793-c2pa-in-chatgpt-images">OpenAI help</Link>, read 17 December 2026).
      </Alert>
    </div>
  );
}
