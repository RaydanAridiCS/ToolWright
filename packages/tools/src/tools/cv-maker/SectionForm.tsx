"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, Textarea, Toggle } from "@toolwright/ui";
import { CV_LIMITS, addEntry, addPair, type CvEntry, type CvKind, type CvPair, type CvSection } from "@toolwright/core/cv";
import { moveInList } from "../../shared/drag-reorder";

export const KIND_NAMES: Record<CvKind, string> = { contact: "Contact", summary: "Summary", work: "Work", education: "Education", skills: "Skills", languages: "Languages", links: "Links" };

const ENTRY_WORDS = {
  work: { title: "Job", place: "Employer and place", text: "What you did, one point per line", add: "Add a job" },
  education: { title: "Degree or course", place: "School and place", text: "Details, one point per line", add: "Add a course" },
} as const;
const PAIR_WORDS = {
  languages: { name: "Language", value: "Level", add: "Add a language" },
  links: { name: "Name of the link", value: "Address", add: "Add a link" },
} as const;

/** A text of the CV. It finds its own direction, so Arabic starts on the right while it is typed. */
function TextField({ label, value, onChange, className, type }: { label: string; value: string; onChange: (value: string) => void; className?: string; type?: "email" | "tel" }) {
  return (
    <Field label={label} className={className}>
      {(id) => <Input id={id} type={type} dir="auto" maxLength={CV_LIMITS.line} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}
function LongField({ label, value, onChange, rows }: { label: string; value: string; onChange: (value: string) => void; rows: number }) {
  return (
    <Field label={label}>
      {(id) => <Textarea id={id} mono={false} dir="auto" spellCheck rows={rows} maxLength={CV_LIMITS.text} className="min-h-0 [unicode-bidi:plaintext]" value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

function ItemButtons({ name, index, onUp, onRemove }: { name: string; index: number; onUp: () => void; onRemove: () => void }) {
  return (
    <div className="flex shrink-0">
      <Button variant="ghost" size="icon" className="size-10" aria-label={`Move ${name} up`} disabled={index === 0} onClick={onUp}>
        <ArrowUp />
      </Button>
      <Button variant="ghost" size="icon" className="size-10" aria-label={`Remove ${name}`} onClick={onRemove}>
        <Trash2 />
      </Button>
    </div>
  );
}

function Entries({ kind, entries, onChange }: { kind: "work" | "education"; entries: CvEntry[]; onChange: (entries: CvEntry[]) => void }) {
  const words = ENTRY_WORDS[kind];
  return (
    <>
      {entries.map((entry, i) => {
        const set = (part: Partial<CvEntry>) => onChange(entries.map((e) => (e.id === entry.id ? { ...e, ...part } : e)));
        const name = `${KIND_NAMES[kind].toLowerCase()} ${i + 1}`;
        return (
          <div key={entry.id} role="group" aria-label={`${KIND_NAMES[kind]} ${i + 1}`} className="flex flex-col gap-3 border-t border-border pt-3">
            <div className="flex items-end gap-2">
              <TextField label={words.title} value={entry.title} onChange={(title) => set({ title })} className="flex-1" />
              <ItemButtons name={name} index={i} onUp={() => onChange(moveInList(entries, i, i - 1))} onRemove={() => onChange(entries.filter((e) => e.id !== entry.id))} />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <TextField label={words.place} value={entry.place} onChange={(place) => set({ place })} className="col-span-2 sm:col-span-1" />
              <TextField label="From" value={entry.from} onChange={(from) => set({ from })} />
              <TextField label="To" value={entry.to} onChange={(to) => set({ to })} />
            </div>
            <LongField label={words.text} value={entry.text} onChange={(text) => set({ text })} rows={3} />
          </div>
        );
      })}
      <Button size="sm" variant="outline" className="self-start" disabled={entries.length >= CV_LIMITS.entries} onClick={() => onChange(addEntry(entries))}>
        <Plus /> {words.add}
      </Button>
    </>
  );
}

function Pairs({ kind, pairs, onChange }: { kind: "languages" | "links"; pairs: CvPair[]; onChange: (pairs: CvPair[]) => void }) {
  const words = PAIR_WORDS[kind];
  return (
    <>
      {pairs.map((pair, i) => {
        const set = (part: Partial<CvPair>) => onChange(pairs.map((p) => (p.id === pair.id ? { ...p, ...part } : p)));
        const name = `${kind === "links" ? "link" : "language"} ${i + 1}`;
        return (
          <div key={pair.id} role="group" aria-label={`${kind === "links" ? "Link" : "Language"} ${i + 1}`} className="flex flex-wrap items-end gap-x-3 gap-y-2">
            <TextField label={words.name} value={pair.name} onChange={(next) => set({ name: next })} className="flex-1 basis-32" />
            <TextField label={words.value} value={pair.value} onChange={(value) => set({ value })} className="flex-1 basis-32" />
            <ItemButtons name={name} index={i} onUp={() => onChange(moveInList(pairs, i, i - 1))} onRemove={() => onChange(pairs.filter((p) => p.id !== pair.id))} />
          </div>
        );
      })}
      <Button size="sm" variant="outline" className="self-start" disabled={pairs.length >= CV_LIMITS.pairs} onClick={() => onChange(addPair(pairs))}>
        <Plus /> {words.add}
      </Button>
    </>
  );
}

function Fields({ section, onChange }: { section: CvSection; onChange: (section: CvSection) => void }) {
  switch (section.kind) {
    case "contact":
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label="Email" type="email" value={section.email} onChange={(email) => onChange({ ...section, email })} />
          <TextField label="Phone" type="tel" value={section.phone} onChange={(phone) => onChange({ ...section, phone })} />
          <TextField label="Town or address" value={section.address} onChange={(address) => onChange({ ...section, address })} />
        </div>
      );
    case "summary":
      return <LongField label="A few sentences about you" rows={4} value={section.text} onChange={(text) => onChange({ ...section, text })} />;
    case "skills":
      return <LongField label="Skills, one group per line" rows={3} value={section.text} onChange={(text) => onChange({ ...section, text })} />;
    case "work":
    case "education":
      return <Entries kind={section.kind} entries={section.entries} onChange={(entries) => onChange({ ...section, entries })} />;
    case "languages":
    case "links":
      return <Pairs kind={section.kind} pairs={section.pairs} onChange={(pairs) => onChange({ ...section, pairs })} />;
  }
}

/** One section of the form: its heading, whether it is printed, its place in the order, and its fields. */
export function SectionForm({ section, index, count, onChange, onMove }: { section: CvSection; index: number; count: number; onChange: (section: CvSection) => void; onMove: (by: 1 | -1) => void }) {
  const name = KIND_NAMES[section.kind];
  return (
    <li className="flex flex-col gap-3 border-t border-foreground py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h4 className="font-display text-[15px] font-bold">
          <span className="mr-2 font-mono text-xs font-normal text-muted-foreground">{index + 1}</span>
          {name}
        </h4>
        <div className="flex items-center gap-1">
          <Toggle label="Print" aria-label={`Print ${name}`} className="mr-3" checked={section.shown} onCheckedChange={(shown) => onChange({ ...section, shown })} />
          <Button id={`cv-${section.kind}-up`} variant="ghost" size="icon" className="size-10" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp />
          </Button>
          <Button id={`cv-${section.kind}-down`} variant="ghost" size="icon" className="size-10" aria-label={`Move ${name} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown />
          </Button>
        </div>
      </div>
      {section.shown ? (
        <>
          <TextField label={`Heading of ${name}, or empty for none`} value={section.title} onChange={(title) => onChange({ ...section, title })} />
          <Fields section={section} onChange={onChange} />
        </>
      ) : null}
    </li>
  );
}
