"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Panel, cn } from "@toolwright/ui";
import { formatInt } from "./format";

export interface TextMark {
  /** Start and length in the text, in UTF-16 units. */
  index: number;
  length: number;
  /** Shown in place of the marked characters, for characters nobody can see. */
  stand?: string;
  /** "strong" is the marker colour; "weak" is a dashed line for signs that mean less. */
  tone?: "strong" | "weak";
  /** One line naming the finding, shown when it is the current one. */
  title: string;
  /** What it means, shown under the title. */
  detail?: ReactNode;
}

/** A very long text is shown in a window around the current finding, so the page stays quick. */
const WINDOW = 30_000;
const MAX_MARKS = 1_500;

/** Puts marks in order and drops any that overlap an earlier one. */
export function orderMarks(marks: readonly TextMark[]): TextMark[] {
  const sorted = [...marks].sort((a, b) => a.index - b.index || b.length - a.length);
  const out: TextMark[] = [];
  let end = -1;
  for (const m of sorted) {
    if (m.index < end) continue;
    out.push(m);
    end = m.index + m.length;
  }
  return out;
}

/** The part of the text to show: everything, or a window around a position that does not cut a mark or a character in two. */
export function textWindow(length: number, around: number, marks: readonly TextMark[]): { start: number; end: number } {
  if (length <= WINDOW) return { start: 0, end: length };
  let start = Math.max(0, Math.min(around - WINDOW / 3, length - WINDOW));
  start = Math.floor(start);
  let end = Math.min(length, start + WINDOW);
  for (const m of marks) {
    if (m.index < start && m.index + m.length > start) start = m.index;
    if (m.index < end && m.index + m.length > end) end = m.index + m.length;
  }
  return { start, end };
}

/**
 * A text with its findings marked in place, and buttons to step through them. The text is drawn as plain text, never as
 * HTML, so it can hold anything. `noun` names one finding ("finding", "replacement").
 */
export function MarkedText({ text, marks, label, noun = "finding", empty }: { text: string; marks: readonly TextMark[]; label: string; noun?: string; empty?: ReactNode }) {
  const ordered = useMemo(() => orderMarks(marks), [marks]);
  const [chosen, setChosen] = useState(0);
  const current = Math.min(chosen, Math.max(0, ordered.length - 1));
  const box = useRef<HTMLDivElement>(null);
  const active = ordered[current];

  useEffect(() => setChosen(0), [text]);

  // Bring the current finding into view inside its own box, without moving the page.
  useEffect(() => {
    const host = box.current;
    const el = host?.querySelector<HTMLElement>("[data-current]");
    if (host && el) host.scrollTop = Math.max(0, el.offsetTop - host.clientHeight / 2);
  }, [current, ordered]);

  const { start, end } = textWindow(text.length, active?.index ?? 0, ordered);
  const visible = ordered.map((m, i) => ({ m, i })).filter(({ m }) => m.index >= start && m.index < end);
  const from = Math.max(0, visible.findIndex((v) => v.i === current) - MAX_MARKS / 2);
  const shown = visible.slice(from, from + MAX_MARKS);

  const pieces: ReactNode[] = [];
  let at = start;
  for (const { m, i } of shown) {
    if (m.index > at) pieces.push(text.slice(at, m.index));
    pieces.push(
      <mark
        key={i}
        data-current={i === current ? "" : undefined}
        className={cn(
          "text-foreground",
          m.tone === "weak" ? "border-b-2 border-dashed border-foreground bg-muted" : "bg-marker text-marker-foreground",
          m.stand && "mx-px whitespace-nowrap border border-foreground px-1 font-mono text-[11px] font-bold",
          i === current && "outline-2 outline-offset-1 outline-ring",
        )}
      >
        {m.stand ?? text.slice(m.index, m.index + m.length)}
      </mark>,
    );
    at = m.index + m.length;
  }
  if (at < end) pieces.push(text.slice(at, end));

  return (
    <Panel
      title={label}
      actions={
        ordered.length > 0 ? (
          <>
            <Button size="sm" variant="outline" disabled={current === 0} onClick={() => setChosen(current - 1)}>
              <ChevronLeft /> Previous
            </Button>
            <Button size="sm" variant="outline" disabled={current >= ordered.length - 1} onClick={() => setChosen(current + 1)}>
              Next <ChevronRight />
            </Button>
          </>
        ) : null
      }
    >
      <div aria-live="polite" className="min-h-11 border-l-4 border-l-marker pl-3 text-sm">
        {active ? (
          <>
            <p className="font-semibold">
              {noun[0]!.toUpperCase() + noun.slice(1)} {formatInt(current + 1)} of {formatInt(ordered.length)}: {active.title}
            </p>
            {active.detail ? <p className="text-muted-foreground">{active.detail}</p> : null}
          </>
        ) : (
          <p className="text-muted-foreground">{empty ?? "Nothing is marked."}</p>
        )}
      </div>
      <div
        ref={box}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="relative max-h-96 overflow-auto whitespace-pre-wrap break-words border border-border bg-card p-4 text-sm leading-7 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {pieces}
      </div>
      {start > 0 || end < text.length ? (
        <p className="text-xs text-muted-foreground">
          This text is long, so only characters {formatInt(start + 1)} to {formatInt(end)} of {formatInt(text.length)} are shown. Use Previous and Next to move through it.
        </p>
      ) : null}
    </Panel>
  );
}
