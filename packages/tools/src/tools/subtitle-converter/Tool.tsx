"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, Sparkles, Undo2 } from "lucide-react";
import { Alert, Button, CopyButton, Field, FileDropzone, FileListItem, Input, LiveRegion, Panel, ScrollArea, SegmentedControl, Select, Textarea, baseName, downloadBlob } from "@toolwright/ui";
import {
  REPAIRS,
  checkCues,
  findLosses,
  formatTime,
  parseSubtitles,
  parseTime,
  plainText,
  shiftTimes,
  stretchTimes,
  writePlain,
  writeSrt,
  writeVtt,
  type Cue,
  type CueProblem,
  type Loss,
  type SubtitleFormat,
  type SubtitleLimits,
  type Subtitles,
} from "@toolwright/core/subtitles";
import { LEGACY_ENCODINGS, decodeText, type LegacyEncoding, type TextEncodingName } from "@toolwright/core/text-encoding";
import { errorMessage, formatInt, pluralize } from "../../shared/format";
import { NumberField, num } from "../../shared/number-field";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { useTextHandoff } from "../../shared/use-text-handoff";
import { CueRow } from "./CueRow";

const MAX_MB = 5;
const PAGE = 50;
const MAX_UNDO = 100;

const SAMPLE = `1
00:00:01,000 --> 00:00:03,500
<i>Welcome back to the workshop.</i>

2
00:00:03,200 --> 00:00:05,000
Today we fix a clock
that runs two seconds late.

4
00:00:06,000 --> 00:00:06,400
مرحبا بكم جميعا

5
00:00:08,000 --> 00:00:09,000

6
00:00:09,500 --> 00:00:12,000
First we open the case and look at every single wheel inside it.
`;

type Target = SubtitleFormat | "txt";
const TARGETS: { value: Target; label: string }[] = [
  { value: "srt", label: "SRT" },
  { value: "vtt", label: "WebVTT" },
  { value: "txt", label: "Plain text" },
];
const TYPES: Record<Target, string> = { srt: "application/x-subrip", vtt: "text/vtt", txt: "text/plain" };
const FORMAT_NAMES: Record<SubtitleFormat, string> = { srt: "SRT", vtt: "WebVTT" };

const LOSSES: Record<Loss["kind"], [one: string, many: string]> = {
  styles: ["block with styles", "blocks with styles"],
  regions: ["region", "regions"],
  notes: ["note", "notes"],
  head: ["block of lines at the top of the file", "blocks of lines at the top of the file"],
  names: ["name of a subtitle", "names of subtitles"],
  positions: ["place on the screen", "places on the screen"],
  speakers: ["speaker name", "speaker names"],
  classes: ["style on words", "styles on words"],
  languages: ["mark of a language", "marks of a language"],
  ruby: ["reading aid above a word", "reading aids above words"],
  "word-times": ["time inside a subtitle", "times inside subtitles"],
  fonts: ["font or colour", "fonts or colours"],
  strike: ["crossed-out part", "crossed-out parts"],
  codes: ["code for the place on the screen", "codes for the place on the screen"],
};

type Limits = Record<keyof SubtitleLimits, string>;
const LIMITS: Limits = { shortest: "1", longest: "7", speed: "20", width: "42" };

const KINDS = ["below-zero", "backwards", "order", "overlap", "empty", "blank-line", "short", "long", "fast", "wide"] as const satisfies readonly CueProblem[];

function problemText(kind: CueProblem, limits: Limits): string {
  switch (kind) {
    case "below-zero":
      return "starts before zero";
    case "backwards":
      return "has no time on the screen";
    case "order":
      return "starts before the one above";
    case "overlap":
      return "starts before the one above ends";
    case "empty":
      return "has no words";
    case "blank-line":
      return "has an empty line inside";
    case "short":
      return `is shorter than ${limits.shortest} s`;
    case "long":
      return `is longer than ${limits.longest} s`;
    case "fast":
      return `has more than ${limits.speed} characters a second`;
    case "wide":
      return `has a line with more than ${limits.width} characters`;
  }
}

/** "has no words" for one, and "have no words" for more. */
const MANY: Record<string, string> = { starts: "start", has: "have", is: "are" };
const forCount = (text: string, count: number) => (count === 1 ? text : text.replace(/^\w+/, (verb) => MANY[verb] ?? verb));

type Repair = keyof typeof REPAIRS;
const REPAIR_TEXTS: Record<Repair, { button: string; done: string }> = {
  "below-zero": { button: "Start at zero, and remove those that end before it", done: "times below zero cut" },
  order: { button: "Sort by start time", done: "sorted by start time" },
  overlap: { button: "End each one where the next starts", done: "overlaps taken out" },
  empty: { button: "Remove", done: "subtitles without words removed" },
  "blank-line": { button: "Take out the empty lines", done: "empty lines taken out" },
};
const isRepair = (kind: CueProblem): kind is Repair => kind in REPAIRS;

type Shown = "all" | "any" | CueProblem;
interface Given {
  /** Null for pasted text. */
  name: string | null;
  size: number;
  bytes: Uint8Array | null;
  encoding: TextEncodingName | null;
}
/** The subtitles together with the ones before each change, so that a change can be taken back. */
interface Work {
  cues: Cue[];
  undo: { step: string; label: string; cues: Cue[] }[];
}
const NOTHING: Work = { cues: [], undo: [] };

/** The first lines with letters that the older encodings read in different ways. */
function encodingPreview(bytes: Uint8Array, legacy: LegacyEncoding): string {
  const { cues } = parseSubtitles(decodeText(bytes, legacy).text);
  const lines = cues.flatMap((cue) => plainText(cue.text).split("\n")).filter((line) => /[^\x20-\x7e]/.test(line));
  return lines.slice(0, 2).join(" / ").slice(0, 120);
}

export default function Tool() {
  const [given, setGiven] = useState<Given | null>(null);
  const [pasted, setPasted] = useState("");
  const [doc, setDoc] = useState<Omit<Subtitles, "cues"> | null>(null);
  const [work, setWork] = useState<Work>(NOTHING);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState<string | null>(null);
  const [mode, setMode] = useState<"shift" | "stretch">("shift");
  const [shift, setShift] = useState("");
  const [points, setPoints] = useState([
    { number: "1", time: "" },
    { number: "", time: "" },
  ]);
  const [limits, setLimits] = useState(LIMITS);
  const [shown, setShown] = useState<Shown>("all");
  const [search, setSearch] = useState("");
  /** Ids of the subtitles in the list, or null for all. Typing does not change it, so a row stays while someone repairs it. */
  const [listed, setListed] = useState<number[] | null>(null);
  const [page, setPage] = useState(0);
  const [target, setTarget] = useState<Target>("vtt");
  const nextId = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const { cues, undo } = work;

  function load(text: string, from: Given | null, keepTarget = false) {
    setShown("all");
    setSearch("");
    setListed(null);
    setPage(0);
    setGiven(from);
    try {
      const { cues: found, ...rest } = parseSubtitles(text);
      if (text.trim() && !found.length) throw new Error("There are no times in it. This page reads SRT and WebVTT.");
      nextId.current = found.length;
      setWork({ cues: found, undo: [] });
      setDoc(found.length ? rest : null);
      setPoints([
        { number: "1", time: "" },
        { number: String(found.length), time: "" },
      ]);
      if (!keepTarget) setTarget(rest.format === "srt" ? "vtt" : "srt");
      setError(null);
    } catch (err) {
      setWork(NOTHING);
      setDoc(null);
      setError(errorMessage(err, "This file could not be read."));
    }
  }

  async function open(file: File) {
    setRejected(null);
    setPasted("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { text, encoding } = decodeText(bytes);
      load(text, { name: file.name, size: file.size, bytes, encoding });
    } catch (err) {
      setError(errorMessage(err, "This file could not be read."));
    }
  }
  function paste(text: string) {
    setRejected(null);
    setPasted(text);
    load(text, text ? { name: null, size: 0, bytes: null, encoding: null } : null);
  }
  useIncomingFileHandoff((files) => files[0] && void open(files[0]), { maxMB: MAX_MB, onReject: setRejected });
  const carried = useTextHandoff("subtitle-converter");
  const pasteRef = useRef(paste);
  useEffect(() => {
    pasteRef.current = paste;
  });
  useEffect(() => {
    if (carried) pasteRef.current(carried.text);
  }, [carried]);

  const bytes = given && LEGACY_ENCODINGS.some((e) => e.value === given.encoding) ? given.bytes : null;
  const previews = useMemo(() => (bytes ? LEGACY_ENCODINGS.map((e) => ({ ...e, text: encodingPreview(bytes, e.value) })) : []), [bytes]);

  /** Every change goes through here, so that it can be taken back. Changes of the same step, such as typing in one field, count as one. */
  const change = useCallback((step: string, label: string, make: (old: Cue[]) => Cue[]) => {
    setWork(({ cues: old, undo: steps }) => ({ cues: make(old), undo: steps.at(-1)?.step === step ? steps : [...steps.slice(1 - MAX_UNDO), { step, label, cues: old }] }));
  }, []);

  const checked = useMemo<SubtitleLimits>(() => {
    const or = (text: string, factor: number, otherwise: number) => (num(text) > 0 ? num(text) * factor : otherwise);
    return { shortest: or(limits.shortest, 1000, 0), longest: or(limits.longest, 1000, Infinity), speed: or(limits.speed, 1, Infinity), width: or(limits.width, 1, Infinity) };
  }, [limits]);
  const problems = useMemo(() => checkCues(cues, checked), [cues, checked]);
  const counts = new Map<CueProblem, number>();
  for (const kinds of problems.values()) for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const belowZero = counts.get("below-zero") ?? 0;

  function refresh(next: readonly Cue[], show: Shown, find: string) {
    const wanted = find.trim().toLowerCase();
    const wrong = show === "all" ? null : checkCues(next, checked);
    const fits = (cue: Cue, i: number) => (!wrong || (show === "any" ? wrong.has(i) : wrong.get(i)?.includes(show as CueProblem))) && (!wanted || plainText(cue.text).toLowerCase().includes(wanted));
    setShown(show);
    setSearch(find);
    setPage(0);
    setListed(show === "all" && !wanted ? null : next.filter(fits).map((cue) => cue.id));
  }

  /** A change of many subtitles at once. The list is made anew after it. */
  function changeAll(label: string, next: Cue[]) {
    change(`all ${undo.length}`, label, () => next);
    refresh(next, shown, search);
  }

  const onChange = useCallback(
    (id: number, part: Partial<Pick<Cue, "start" | "end" | "text">>) => change(`${Object.keys(part).join()} ${id}`, "edit", (old) => old.map((cue) => (cue.id === id ? { ...cue, ...part } : cue))),
    [change],
  );
  const onRemove = useCallback((id: number) => change(`remove ${id}`, "one removed", (old) => old.filter((cue) => cue.id !== id)), [change]);
  const onAdd = useCallback(
    (id: number) => {
      const added = nextId.current++;
      change(`add ${added}`, "one added", (old) => {
        const at = old.findIndex((cue) => cue.id === id);
        const start = old[at]?.end ?? 0;
        const next = old[at + 1]?.start ?? Infinity;
        return [...old.slice(0, at + 1), { id: added, start, end: next > start ? Math.min(next, start + 2000) : start + 2000, text: "" }, ...old.slice(at + 1)];
      });
      setListed((old) => old && old.flatMap((n) => (n === id ? [n, added] : [n])));
    },
    [change],
  );

  function takeBack() {
    const last = undo.at(-1);
    if (!last) return;
    setWork({ cues: last.cues, undo: undo.slice(0, -1) });
    refresh(last.cues, shown, search);
  }

  const format = doc?.format ?? "srt";
  const seconds = parseTime(shift);
  const pointCues = points.map((p) => cues[num(p.number) - 1]);
  const pointTimes = points.map((p) => parseTime(p.time));
  let stretched: Cue[] | null = null;
  let stretchError = false;
  const [a, b] = pointCues;
  const [toA, toB] = pointTimes;
  if (a && b && toA != null && toB != null) {
    try {
      stretched = stretchTimes(cues, { from: a.start, to: toA }, { from: b.start, to: toB });
    } catch {
      stretchError = true;
    }
  }

  const places = useMemo(() => new Map(cues.map((cue, i) => [cue.id, i])), [cues]);
  const rows = listed ? listed.flatMap((id) => places.get(id) ?? []) : cues.map((_, i) => i);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages - 1);
  const turn = (to: number) => {
    setPage(to);
    list.current?.focus();
  };

  const losses = doc && target !== "txt" ? findLosses({ ...doc, cues }, target) : [];
  const blocked = !cues.length || (belowZero > 0 && target !== "txt");
  const output = useMemo(() => {
    if (!doc || blocked) return "";
    return target === "txt" ? writePlain(cues) : target === "srt" ? writeSrt({ format: doc.format, cues }) : writeVtt({ ...doc, cues });
  }, [doc, cues, target, blocked]);
  const first = cues.reduce((least, cue) => Math.min(least, cue.start), cues[0]?.start ?? 0);
  const last = cues.reduce((most, cue) => Math.max(most, cue.end), first);
  const targetName = TARGETS.find((t) => t.value === target)!.label;

  return (
    <div className="flex flex-col gap-6">
      <Panel
        title="Subtitles"
        actions={
          pasted ? (
            <Button size="sm" variant="ghost" onClick={() => paste("")}>
              Clear
            </Button>
          ) : null
        }
      >
        {given?.name ? (
          <ul>
            <FileListItem name={given.name} size={given.size} detail={given.encoding ?? undefined} onRemove={() => paste("")} />
          </ul>
        ) : (
          <>
            {pasted ? null : (
              <FileDropzone accept=".srt,.vtt,.txt,text/vtt,application/x-subrip" maxSizeMB={MAX_MB} label="Drop an SRT or WebVTT file, or click to browse" className="min-h-28 py-6" onFiles={(files) => files[0] && void open(files[0])} onReject={setRejected} />
            )}
            <Textarea aria-label="Subtitles, pasted" rows={pasted ? 6 : 2} mono value={pasted} onChange={(e) => paste(e.target.value)} placeholder="Or paste subtitles here…" spellCheck={false} />
          </>
        )}
        {rejected ? <Alert tone="warning">{rejected}</Alert> : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        {given ? null : (
          <Button size="sm" variant="outline" className="self-start" onClick={() => paste(SAMPLE)}>
            <Sparkles /> Try a sample
          </Button>
        )}
      </Panel>

      {given && bytes ? (
        <Panel title="Which letters are right?">
          <p className="text-sm text-muted-foreground">
            This file is not UTF-8, and it does not say which letters it has. Choose the line that you can read.
            {undo.length ? " Another choice reads the file again and drops your changes." : ""}
          </p>
          <ScrollArea label="Letters" className="max-h-56 border border-border bg-card">
            <fieldset>
              <legend className="sr-only">Letters of the file</legend>
              {previews.map((e) => (
                <label key={e.value} className="flex min-h-10 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/50 px-4 py-2 text-sm last:border-b-0">
                  <input type="radio" name="letters" className="size-4 accent-primary" checked={given.encoding === e.value} onChange={() => load(decodeText(bytes, e.value).text, { ...given, encoding: e.value }, true)} />
                  <span className="w-40 font-semibold">{e.name}</span>
                  <span dir="auto" className="min-w-0 flex-1 basis-48 break-words">
                    {e.text || "No letters that differ"}
                  </span>
                </label>
              ))}
            </fieldset>
          </ScrollArea>
        </Panel>
      ) : null}

      {doc ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 border border-border bg-card p-4">
            <LiveRegion as="p" className="text-sm" data-testid="summary">
              <span className="font-semibold">{pluralize(cues.length, "subtitle")}</span> in {FORMAT_NAMES[format]}, from <span className="font-mono">{formatTime(first, format)}</span> to <span className="font-mono">{formatTime(last, format)}</span>
            </LiveRegion>
            <Button size="sm" variant="outline" disabled={!undo.length} onClick={takeBack}>
              <Undo2 /> Undo{undo.length ? `: ${undo.at(-1)!.label}` : ""}
            </Button>
          </div>

          <Panel title="Move the times">
            <SegmentedControl<"shift" | "stretch">
              label="How to move the times"
              value={mode}
              onValueChange={setMode}
              options={[
                { value: "shift", label: "Shift all" },
                { value: "stretch", label: "Stretch between two points" },
              ]}
            />
            {mode === "shift" ? (
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Seconds later, or earlier with a minus" className="w-72">
                  {(id) => <Input id={id} mono value={shift} onChange={(e) => setShift(e.target.value)} placeholder="2 or -1.5 or 00:01:10" aria-invalid={(shift.trim() !== "" && seconds === null) || undefined} />}
                </Field>
                <Button disabled={!seconds} onClick={() => seconds && changeAll(`shift by ${seconds / 1000} s`, shiftTimes(cues, seconds))}>
                  Shift
                </Button>
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">For subtitles that drift more and more. Pick two of them, far apart, and give each the time at which it should start.</p>
                {points.map((point, i) => {
                  const cue = pointCues[i];
                  const set = (part: Partial<typeof point>) => setPoints(points.map((p, n) => (n === i ? { ...p, ...part } : p)));
                  return (
                    <div key={i} role="group" aria-label={`Point ${i + 1}`} className="flex flex-wrap items-end gap-3">
                      <NumberField label="Subtitle" value={point.number} min={1} max={cues.length} step={1} onChange={(number) => set({ number })} className="w-28" />
                      <Field label="Should start at" className="w-44">
                        {(id) => <Input id={id} mono value={point.time} onChange={(e) => set({ time: e.target.value })} placeholder={cue ? formatTime(cue.start, format) : ""} aria-invalid={(point.time.trim() !== "" && pointTimes[i] === null) || undefined} />}
                      </Field>
                      <p className="min-w-0 flex-1 basis-48 pb-2.5 text-sm break-words text-muted-foreground">
                        {cue ? (
                          <>
                            Now {formatTime(cue.start, format)}: <bdi>{plainText(cue.text).replace(/\n/g, " ").slice(0, 80)}</bdi>
                          </>
                        ) : (
                          `Pick a number from 1 to ${formatInt(cues.length)}.`
                        )}
                      </p>
                    </div>
                  );
                })}
                {stretchError ? <Alert tone="warning">These two points cannot both fit. Pick two subtitles with different times, and keep the earlier one first.</Alert> : null}
                <Button className="self-start" disabled={!stretched} onClick={() => stretched && changeAll("stretch", stretched)}>
                  Stretch
                </Button>
              </>
            )}
          </Panel>

          <Panel title="Check">
            <p className="text-sm text-muted-foreground">Limits differ between platforms and teams. Set the ones that you need, or empty a field to leave it out.</p>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <NumberField label="Shortest time" suffix="s" min={0} value={limits.shortest} onChange={(shortest) => setLimits({ ...limits, shortest })} />
              <NumberField label="Longest time" suffix="s" min={0} value={limits.longest} onChange={(longest) => setLimits({ ...limits, longest })} />
              <NumberField label="Characters a second" min={0} value={limits.speed} onChange={(speed) => setLimits({ ...limits, speed })} />
              <NumberField label="Characters in a line" min={0} value={limits.width} onChange={(width) => setLimits({ ...limits, width })} />
            </div>
            <LiveRegion as="p" className="text-sm font-semibold" data-testid="check">
              {problems.size ? `${pluralize(problems.size, "subtitle")} to look at` : "Nothing found with these limits."}
            </LiveRegion>
            {counts.size || doc.wrongNumbers ? (
              <ul aria-label="What was found" className="border-t border-border">
                {doc.wrongNumbers ? <li className="border-b border-border py-2.5 text-sm">{pluralize(doc.wrongNumbers, "wrong or missing number")} in the file. The download is numbered anew.</li> : null}
                {KINDS.filter((kind) => counts.has(kind)).map((kind) => (
                  <li key={kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border py-2 text-sm">
                    <span>
                      <span className="font-semibold">{formatInt(counts.get(kind) as number)}</span> {forCount(problemText(kind, limits), counts.get(kind) as number)}
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <Button size="sm" variant="ghost" aria-label={`Show what ${problemText(kind, limits)}`} onClick={() => refresh(cues, kind, "")}>
                        Show
                      </Button>
                      {isRepair(kind) ? (
                        <Button size="sm" variant="outline" onClick={() => changeAll(REPAIR_TEXTS[kind].done, REPAIRS[kind](cues))}>
                          {REPAIR_TEXTS[kind].button}
                        </Button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>

          <Panel title="Edit">
            <div className="flex flex-wrap items-end gap-4">
              <Field label="Search" className="w-64">
                {(id) => <Input id={id} type="search" value={search} onChange={(e) => refresh(cues, shown, e.target.value)} />}
              </Field>
              <Field label="Show" className="w-72">
                {(id) => (
                  <Select id={id} value={shown} onChange={(e) => refresh(cues, e.target.value as Shown, search)}>
                    <option value="all">All subtitles</option>
                    <option value="any">All with something to look at</option>
                    {KINDS.filter((kind) => counts.has(kind) || kind === shown).map((kind) => (
                      <option key={kind} value={kind}>
                        Only what {problemText(kind, limits)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <div ref={list} tabIndex={-1} className="focus:outline-none">
              {rows.length ? (
                <ol aria-label="List of subtitles" className="border-t border-border">
                  {rows.slice(at * PAGE, (at + 1) * PAGE).map((i) => {
                    const cue = cues[i] as Cue;
                    return <CueRow key={cue.id} cue={cue} number={i + 1} format={format} problems={(problems.get(i) ?? []).map((kind) => problemText(kind, limits)).join(", ").replace(/^\w/, (letter) => letter.toUpperCase())} onChange={onChange} onRemove={onRemove} onAdd={onAdd} />;
                  })}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">No subtitle fits.</p>
              )}
            </div>
            {pages > 1 ? (
              <nav aria-label="Pages of the list" className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="outline" disabled={at === 0} onClick={() => turn(at - 1)}>
                  <ArrowLeft /> Before
                </Button>
                <span className="text-sm">
                  {formatInt(at * PAGE + 1)} to {formatInt(Math.min(rows.length, (at + 1) * PAGE))} of {formatInt(rows.length)}
                </span>
                <Button size="sm" variant="outline" disabled={at === pages - 1} onClick={() => turn(at + 1)}>
                  Next <ArrowRight />
                </Button>
              </nav>
            ) : null}
          </Panel>

          <Panel title="Save">
            <SegmentedControl<Target> label="Save as" value={target} onValueChange={setTarget} options={TARGETS} />
            {target === "txt" ? <p className="text-sm text-muted-foreground">The words alone, one line for each subtitle. Times and styles are left out.</p> : null}
            {losses.length ? (
              <Alert tone="warning" title={`${targetName} cannot hold everything. This is left out:`}>
                <ul data-testid="losses">
                  {losses.map(({ kind, count, example }) => (
                    <li key={kind} className="break-words">
                      {formatInt(count)} {LOSSES[kind][count === 1 ? 0 : 1]}
                      {example ? `, such as ${example}` : ""}
                    </li>
                  ))}
                </ul>
              </Alert>
            ) : null}
            {belowZero && target !== "txt" ? (
              <Alert tone="error">
                {pluralize(belowZero, "subtitle")} would start before 00:00:00, and a file cannot hold that. Shift {belowZero === 1 ? "it" : "them"} later, or repair {belowZero === 1 ? "it" : "them"} under Check.
              </Alert>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" disabled={blocked} onClick={() => downloadBlob(new Blob([output], { type: `${TYPES[target]};charset=utf-8` }), `${given?.name ? baseName(given.name) : "subtitles"}.${target}`)}>
                <Download /> Download {targetName}
              </Button>
              <CopyButton text={output} disabled={blocked} />
            </div>
          </Panel>
        </>
      ) : null}
    </div>
  );
}
