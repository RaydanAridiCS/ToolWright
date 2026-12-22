"use client";

import { memo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Input, Textarea } from "@toolwright/ui";
import { formatTime, parseTime, type Cue, type SubtitleFormat } from "@toolwright/core/subtitles";
import { formatInt } from "../../shared/format";

function TimeInput({ label, ms, format, onCommit }: { label: string; ms: number; format: SubtitleFormat; onCommit: (ms: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const wrong = draft !== null && parseTime(draft) === null;
  const commit = () => {
    if (draft === null) return;
    const next = parseTime(draft);
    // Something that is no time stays in the field, marked as wrong, until it is put right.
    if (next === null) return;
    setDraft(null);
    if (next !== ms) onCommit(next);
  };
  return (
    <Input
      mono
      className="w-35"
      aria-label={label}
      aria-invalid={wrong || undefined}
      title={wrong ? "Write a time such as 00:01:10.500" : undefined}
      value={draft ?? formatTime(ms, format)}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

export interface CueRowProps {
  cue: Cue;
  /** The number in the list, from 1. */
  number: number;
  format: SubtitleFormat;
  /** What is wrong with this subtitle, joined into one line. Empty when nothing is. */
  problems: string;
  onChange: (id: number, part: Partial<Pick<Cue, "start" | "end" | "text">>) => void;
  onRemove: (id: number) => void;
  onAdd: (id: number) => void;
}

/** One subtitle: its times, its text and what is wrong with it. */
export const CueRow = memo(function CueRow({ cue, number, format, problems, onChange, onRemove, onAdd }: CueRowProps) {
  const name = `subtitle ${formatInt(number)}`;
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-border py-3">
      <span className="w-12 shrink-0 pt-2.5 font-mono text-xs text-muted-foreground">{formatInt(number)}</span>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <TimeInput label={`Start of ${name}`} ms={cue.start} format={format} onCommit={(start) => onChange(cue.id, { start })} />
        <TimeInput label={`End of ${name}`} ms={cue.end} format={format} onCommit={(end) => onChange(cue.id, { end })} />
      </div>
      <div className="min-w-0 flex-1 basis-60">
        {/* Each line finds its own direction, so Arabic and English can stand in one subtitle. */}
        <Textarea
          aria-label={`Text of ${name}`}
          mono={false}
          dir="auto"
          rows={Math.max(2, cue.text.split("\n").length)}
          className="min-h-0 [unicode-bidi:plaintext]"
          value={cue.text}
          onChange={(e) => onChange(cue.id, { text: e.target.value })}
        />
        {problems ? <p className="mt-1 text-xs font-semibold text-danger">{problems}</p> : null}
      </div>
      <div className="flex shrink-0">
        <Button variant="ghost" size="icon" className="size-10" aria-label={`Add a subtitle after ${name}`} onClick={() => onAdd(cue.id)}>
          <Plus />
        </Button>
        <Button variant="ghost" size="icon" className="size-10" aria-label={`Remove ${name}`} onClick={() => onRemove(cue.id)}>
          <Trash2 />
        </Button>
      </div>
    </li>
  );
});
