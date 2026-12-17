"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { Check, ClipboardType } from "lucide-react";
import { Alert, Button, CopyButton, Panel, SegmentedControl, Select, Textarea, Toggle, copyRichText, useDebounced } from "@toolwright/ui";
import { AI_TEXT_DEFAULTS, aiTextToHtml, aiTextToPlain, cleanAiText, prefersHtml, withoutFalseBold, type AiTextChange, type AiTextRemoved } from "@toolwright/core/ai-text";
import { htmlToMarkdown } from "@toolwright/core/html-to-markdown";
import { errorMessage, formatInt } from "../../shared/format";
import { sanitizeMarkdownHtml } from "../../shared/markdown-sanitize";
import { TextSource } from "../../shared/text-source";

const SAMPLE = `## 🚀 Plan for the open day

The doors open at **10:00**. Last year's visitors liked the *workshops* most【3†source】, so there are more of them [1].

### What to prepare

- Rooms
  - Chairs for 40 people
  - A screen in the large room
- Food and drinks
- Signs, from [the template](https://example.com/signs?utm_source=chatgpt.com)

| Time  | Room  | Guests |
| ----- | ----- | -----: |
| 10:00 | Large |     40 |
| 11:30 | Small |     12 |

1. Book the rooms
2. Send the invitation

\`\`\`
Subject: Open day
  Dear neighbours,
\`\`\``;

const OPTIONS: { key: AiTextChange; label: string; hint?: string }[] = [
  { key: "citations", label: "Remove citation marks", hint: "Such as 【3†source】 and [1]. The numbers in a list of sources stay." },
  { key: "emoji", label: "Remove emoji", hint: "One that is alone in a table cell stays, because it is the answer." },
  { key: "boldHeadings", label: "Headings as bold lines", hint: "Better for an email." },
  { key: "straightQuotes", label: "Straight quotes" },
  { key: "normalSpaces", label: "Normal spaces", hint: "Also removes invisible characters." },
  { key: "cleanLinks", label: "Remove tracking tags from links", hint: "Such as utm_source." },
];

const DONE: Record<AiTextChange, [one: string, many: string]> = {
  citations: ["citation mark removed", "citation marks removed"],
  emoji: ["emoji removed", "emoji removed"],
  boldHeadings: ["heading made a bold line", "headings made bold lines"],
  straightQuotes: ["curly quote made straight", "curly quotes made straight"],
  normalSpaces: ["unusual space or invisible character cleaned", "unusual spaces or invisible characters cleaned"],
  cleanLinks: ["link without its tracking tags", "links without their tracking tags"],
};

const fromClipboard = (html: string, plain: string) => (prefersHtml(html, plain) ? htmlToMarkdown(withoutFalseBold(html), { images: false }) || null : null);

export default function Tool() {
  const [text, setText] = useState("");
  const [options, setOptions] = useState(AI_TEXT_DEFAULTS);
  const [view, setView] = useState<"formatted" | "plain">("formatted");
  const [links, setLinks] = useState(true);
  const [tables, setTables] = useState<"aligned" | "tabs">("aligned");
  const [copied, setCopied] = useState<"no" | "yes" | "refused">("no");
  const input = useDebounced(text, 150);

  const result = useMemo((): { html: string; blocks: ReturnType<typeof cleanAiText>["blocks"]; removed: AiTextRemoved[]; error: string | null } => {
    if (!input.trim()) return { html: "", blocks: [], removed: [], error: null };
    try {
      const { blocks, removed } = cleanAiText(input, options);
      return { html: sanitizeMarkdownHtml(aiTextToHtml(blocks)), blocks, removed, error: null };
    } catch (err) {
      return { html: "", blocks: [], removed: [], error: errorMessage(err) };
    }
  }, [input, options]);
  const plain = useMemo(() => aiTextToPlain(result.blocks, { links, tables }), [result, links, tables]);

  const copyFormatted = async () => {
    const ok = await copyRichText(result.html, plain);
    setCopied(ok ? "yes" : "refused");
    if (ok) setTimeout(() => setCopied((c) => (c === "yes" ? "no" : c)), 1600);
  };
  // A link in the preview opens in a new tab, so the text here is not lost.
  const openLink = (e: MouseEvent<HTMLElement>) => {
    const link = (e.target as HTMLElement).closest("a");
    if (!link) return;
    e.preventDefault();
    window.open(link.href, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="flex flex-col gap-6">
      <TextSource label="AI answer" value={text} onChange={setText} sample={SAMPLE} accept=".md,.markdown,.txt" rows={12} fromClipboard={fromClipboard} placeholder="Paste an answer here, as Markdown or as formatted text…" />

      <div role="group" aria-label="Options" className="grid gap-x-5 gap-y-4 border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
        {OPTIONS.map(({ key, label, hint }) => (
          <Toggle key={key} label={label} hint={hint} checked={options[key]} onCheckedChange={(on) => setOptions((o) => ({ ...o, [key]: on }))} />
        ))}
      </div>

      {result.error ? <Alert tone="error">{result.error}</Alert> : null}

      <Panel
        title="Result"
        actions={
          <>
            <Button size="sm" variant="primary" disabled={!result.html} onClick={copyFormatted}>
              {copied === "yes" ? <Check /> : <ClipboardType />}
              <span aria-live="polite">{copied === "yes" ? "Copied" : "Copy formatted"}</span>
            </Button>
            <CopyButton text={plain} label="Copy plain" />
          </>
        }
      >
        {copied === "refused" ? (
          <Alert tone="warning" title="Your browser does not allow formatted text on the clipboard here.">
            Use Copy plain instead, or Markdown to Word for a file with the formatting.
          </Alert>
        ) : null}
        <SegmentedControl
          label="View"
          value={view}
          onValueChange={setView}
          options={[
            { value: "formatted", label: "Formatted" },
            { value: "plain", label: "Plain" },
          ]}
        />
        {view === "formatted" ? (
          <article
            aria-label="Formatted result"
            tabIndex={0}
            onClick={openLink}
            className="prose-tw max-h-[36rem] min-h-40 overflow-auto border border-border bg-card p-5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
            dangerouslySetInnerHTML={{ __html: result.html || '<p class="text-muted-foreground">The result appears here.</p>' }}
          />
        ) : (
          <>
            <Textarea aria-label="Plain result" readOnly mono rows={16} className="min-h-40 whitespace-pre bg-muted/40" value={plain} placeholder="The result appears here." />
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <Toggle label="Show link addresses" checked={links} onCheckedChange={setLinks} />
              <div className="flex items-center gap-2 text-sm">
                <label htmlFor="plain-tables">Table columns</label>
                <Select id="plain-tables" value={tables} onChange={(e) => setTables(e.target.value as "aligned" | "tabs")} className="w-auto">
                  <option value="aligned">Lined up with spaces</option>
                  <option value="tabs">Separated by tabs</option>
                </Select>
              </div>
            </div>
          </>
        )}
      </Panel>

      {result.html ? (
        <Panel title="What was changed">
          {result.removed.length ? (
            <ul data-testid="changes" className="border-t border-border text-sm">
              {result.removed.map((r) => (
                <li key={r.kind} className="flex flex-wrap gap-x-4 gap-y-1 border-b border-border py-2">
                  <span className="min-w-8 font-mono tabular-nums">{formatInt(r.count)}</span>
                  <span>{DONE[r.kind][r.count === 1 ? 0 : 1]}</span>
                  {r.examples.length ? <span className="break-all text-muted-foreground">{r.examples.join("  ")}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Only the Markdown marks. Nothing else was removed.</p>
          )}
        </Panel>
      ) : null}
    </div>
  );
}
