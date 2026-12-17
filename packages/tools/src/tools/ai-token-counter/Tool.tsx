"use client";

import { useMemo, useRef } from "react";
import { Eraser, FolderOpen } from "lucide-react";
import { Button, Panel, ResultSlab, Stat, StatGrid, Textarea, readFileText } from "@toolwright/ui";
import { CONTEXT_SIZES, contextShare, formatContextSize } from "@toolwright/core/ai-tokens";
import { countText } from "@toolwright/core/text";
import { formatInt } from "../../shared/format";
import { TOKENIZER_NOTE, useTokenCounts } from "../../shared/token-savings";
import { useTextState } from "../../shared/use-text-handoff";

export default function Tool() {
  const { state, setState } = useTextState("ai-token-counter", { text: "" }, ({ text }) => ({ text }));
  const fileInput = useRef<HTMLInputElement>(null);
  const stats = useMemo(() => countText(state.text), [state.text]);
  const { counts, error } = useTokenCounts([state.text]);
  const tokens = state.text ? counts?.[0] ?? null : 0;

  async function openFile(file: File | undefined) {
    if (!file) return;
    setState({ text: await readFileText(file) });
  }

  return (
    <div className="flex flex-col gap-5">
      <Panel
        title="Your text"
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()}>
              <FolderOpen /> Open file
            </Button>
            <Button size="sm" variant="ghost" disabled={!state.text} onClick={() => setState({ text: "" })}>
              <Eraser /> Clear
            </Button>
          </>
        }
      >
        <input
          ref={fileInput}
          type="file"
          accept=".txt,.md,.markdown,.csv,.json,.html,.htm,.xml,.yaml,.yml"
          className="sr-only"
          tabIndex={-1}
          aria-label="Open a text file"
          onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ""; }}
        />
        <Textarea
          aria-label="Your text"
          mono={false}
          rows={12}
          className="min-h-56 text-base"
          placeholder="Paste a prompt, an article or a whole document…"
          value={state.text}
          onChange={(e) => setState({ text: e.target.value })}
        />
      </Panel>

      <ResultSlab label="Tokens (o200k)" value={tokens === null ? (error ? "–" : "Counting…") : formatInt(tokens)} note={error ?? TOKENIZER_NOTE} valueTestId="token-count" />

      <StatGrid>
        <Stat label="Words" value={formatInt(stats.words)} />
        <Stat label="Characters" value={formatInt(stats.characters)} />
        <Stat label="Characters per token" value={tokens ? (stats.characters / tokens).toFixed(1) : "–"} />
        <Stat label="Size (UTF-8)" value={`${formatInt(stats.bytes)} B`} />
      </StatGrid>

      <Panel title="Share of a context window">
        <StatGrid className="lg:grid-cols-5">
          {CONTEXT_SIZES.map((size) => (
            <Stat key={size} label={`${formatContextSize(size)} tokens`} value={tokens === null ? "…" : `${contextShare(tokens, size)}%`} />
          ))}
        </StatGrid>
      </Panel>
    </div>
  );
}
