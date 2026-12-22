"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { EyeOff, Plus, Trash2, X } from "lucide-react";
import { Alert, Badge, Button, CopyButton, DownloadButton, Input, Label, LongTextView, Panel, Select, Toggle, useDebounced } from "@toolwright/ui";
import {
  PRIVATE_KINDS,
  restorePrivateData,
  type PlaceholderMap,
  type PrivateWord,
  type WordKind,
} from "@toolwright/core/hide-private-data";
import { pluralize } from "../../shared/format";
import { MarkedText, type TextMark } from "../../shared/marked-text";
import { TextSource, TextWorkState } from "../../shared/text-source";
import { useTextWork } from "../../shared/text-work-client";
import { details } from "./work";

/** Invented. The key is the example from the AWS documentation. */
const SAMPLE = `Hello Sam,

the contract with Example Trading is ready. Please send it to dana@example.com and call +44 20 7946 0123 before Friday.

Payment goes to DE37 9999 9999 0123 4567 89. The test server is 203.0.113.7, password: winter-2026!
The deploy key is AKIAIOSFODNN7EXAMPLE.

Regards,
Dana Example (dana@example.com)`;

const SAMPLE_WORDS: PrivateWord[] = [
  { text: "Dana Example", kind: "name" },
  { text: "Example Trading", kind: "company" },
];

/** How many rows of the list are drawn at once. */
const MAX_ROWS = 200;
const NOTHING: PlaceholderMap = new Map();
/** Stands in while a long text is worked on. An older result is never shown in its place: it can miss a new name. */
const EMPTY = details("", { words: [], keep: new Set(), sent: NOTHING });

export default function Tool() {
  const [text, setText] = useState("");
  const [words, setWords] = useState<PrivateWord[]>([]);
  const [newWord, setNewWord] = useState("");
  const [newKind, setNewKind] = useState<WordKind>("name");
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set());
  const [sent, setSent] = useState<PlaceholderMap>(NOTHING);
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const input = useDebounced(text, 150);
  const reply = useDebounced(answer, 150);

  const options = useMemo(() => ({ words, keep, sent }), [words, keep, sent]);
  const { result, error } = useTextWork("hide-private-data", details, input, options);
  const { hidden, list, pairs } = result ?? EMPTY;
  const marks = useMemo(
    () =>
      hidden.marks.map(
        (m): TextMark => ({ index: m.index, length: m.length, title: `${hidden.text.slice(m.index, m.index + m.length)}, ${PRIVATE_KINDS[m.kind].name}`, detail: <span className="break-all">Stands for: {m.value.slice(0, 200)}</span> }),
      ),
    [hidden],
  );

  // Values that went out earlier stay known, so an older answer can still be restored.
  const known = useMemo(() => new Map([...sent, ...[...pairs].filter(([value]) => !keep.has(value))]), [sent, pairs, keep]);
  const restored = useMemo(() => restorePrivateData(reply, known), [reply, known]);

  const addWord = (word: string, kind: WordKind) => {
    const clean = word.trim();
    if (clean.length < 2) {
      setNote("Enter at least two letters.");
      return false;
    }
    setNote(null);
    setWords((all) => (all.some((w) => w.text.toLowerCase() === clean.toLowerCase()) ? all : [...all, { text: clean, kind }]));
    setKeep((k) => new Set([...k].filter((v) => v.toLowerCase() !== clean.toLowerCase())));
    return true;
  };
  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    if (addWord(newWord, newKind)) setNewWord("");
  };
  const hideSelection = () => {
    const el = box.current;
    const selected = el ? el.value.slice(el.selectionStart, el.selectionEnd) : "";
    if (!selected.trim()) setNote("Select a word in the text first, then use this button.");
    else addWord(selected, newKind);
  };
  const forget = () => {
    setText("");
    setAnswer("");
    setWords([]);
    setKeep(new Set());
    setSent(NOTHING);
    setNote(null);
  };
  const remember = () => setSent(known);

  return (
    <div className="flex flex-col gap-6">
      <TextSource
        label="Text with private data"
        value={text}
        onChange={(value) => {
          setText(value);
          if (value === SAMPLE && words.length === 0) setWords(SAMPLE_WORDS);
        }}
        sample={SAMPLE}
        accept=".txt,.md,.csv,.json,.log,.eml,.html,.xml,.yaml,.yml,text/*"
        textareaRef={box}
      />

      <Panel title="Names and other words to hide">
        <p className="text-sm text-muted-foreground">Names cannot be found by a pattern. Type each one here, or select it in the text above and use Hide selected text.</p>
        <form onSubmit={onAdd} className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1.5">
            <Label htmlFor="private-word">Word or name</Label>
            <Input id="private-word" value={newWord} onChange={(e) => setNewWord(e.target.value)} autoComplete="off" maxLength={200} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="private-kind">Kind</Label>
            <Select id="private-kind" value={newKind} onChange={(e) => setNewKind(e.target.value as WordKind)} className="w-auto">
              <option value="name">Name</option>
              <option value="company">Company</option>
              <option value="other">Other</option>
            </Select>
          </div>
          <Button type="submit" variant="secondary">
            <Plus /> Add
          </Button>
          <Button type="button" variant="outline" onClick={hideSelection}>
            <EyeOff /> Hide selected text
          </Button>
        </form>
        {note ? <Alert tone="warning">{note}</Alert> : null}
        {words.length ? (
          <ul aria-label="Words to hide" className="flex flex-wrap gap-2">
            {words.map((w) => (
              <li key={w.text} className="flex max-w-full items-center gap-2 border border-border bg-card py-1 pl-3 pr-1 text-sm">
                <span className="min-w-0 truncate">{w.text}</span>
                <span className="text-xs text-muted-foreground">{PRIVATE_KINDS[w.kind].name}</span>
                <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${w.text}`} onClick={() => setWords((all) => all.filter((x) => x !== w))}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </Panel>

      <TextWorkState working={!result && !error} error={error} />
      {result && input ? (
        <>
          <Alert tone="warning" title="Read the text before you send it.">
            This finds patterns, not everything. Names you did not add, addresses, ID numbers and what a sentence gives away are still in it.
          </Alert>

          <MarkedText text={hidden.text} marks={marks} label="Text to send" noun="placeholder" empty="No pattern was found. Add names and other words above." />
          <div className="flex flex-wrap items-center gap-2">
            <span onClickCapture={remember}>
              <CopyButton text={hidden.text} label="Copy text to send" variant="primary" />
            </span>
            <span onClickCapture={remember}>
              <DownloadButton data={hidden.text} filename="text-to-send.txt" mime="text/plain" />
            </span>
            <p data-testid="hidden-count" className="text-sm text-muted-foreground">
              {pluralize(hidden.marks.length, "place")} hidden
            </p>
          </div>

          {list.length ? (
            <Panel title="What each placeholder stands for">
              <ul aria-label="Placeholders" className="border-t border-border">
                {list.slice(0, MAX_ROWS).map(([value, { kind, count }]) => (
                  <li key={value} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border py-2.5 text-sm">
                    <Toggle
                      className="min-w-0 flex-1 basis-60"
                      label={<span className="break-all">{value.length > 80 ? `${value.slice(0, 80)}…` : value}</span>}
                      hint={`${PRIVATE_KINDS[kind].name}, ${pluralize(count, "time")}`}
                      checked={!keep.has(value)}
                      onCheckedChange={(on) => {
                        const next = new Set(keep);
                        if (on) next.delete(value);
                        else next.add(value);
                        setKeep(next);
                      }}
                    />
                    {keep.has(value) ? <Badge>stays</Badge> : <code className="font-mono text-[13px]">{pairs.get(value)}</code>}
                  </li>
                ))}
              </ul>
              {list.length > MAX_ROWS ? <p className="text-sm text-muted-foreground">The first {MAX_ROWS} of {pluralize(list.length, "value")} are listed. All of them are hidden.</p> : null}
              <p className="text-sm text-muted-foreground">This list is only in the memory of this page. It is gone when you reload or close the tab, and then an answer can no longer be restored here.</p>
            </Panel>
          ) : null}
        </>
      ) : null}

      <TextSource label="Answer with placeholders" value={answer} onChange={setAnswer} rows={7} placeholder="Paste the AI's answer here to put the real values back…" />
      {reply ? (
        <Panel title="Restored answer" actions={<CopyButton text={restored.text} label="Copy restored answer" />}>
          <LongTextView aria-label="Restored answer" note="Copy uses all of it." mono={false} rows={8} value={restored.text} className="min-h-32 bg-muted/40" />
          <p data-testid="restored-count" className="text-sm text-muted-foreground">
            {pluralize(restored.restored, "placeholder")} replaced by the real value.
          </p>
          {restored.unknown.length ? (
            <Alert tone="warning" title="These could not be matched">
              <p className="break-words font-mono text-[13px]">{restored.unknown.slice(0, 50).join("  ")}</p>
              <p>They stand for nothing in the list above, so they were left as they are. The AI may have made them up or changed the number.</p>
            </Alert>
          ) : null}
          {restored.missing.length && restored.restored ? (
            <p className="break-words text-sm text-muted-foreground">
              Not used in this answer: <span className="font-mono text-[13px]">{restored.missing.slice(0, 50).join("  ")}</span>
            </p>
          ) : null}
        </Panel>
      ) : null}

      {input || answer || words.length || sent.size ? (
        <div>
          <Button variant="outline" size="sm" onClick={forget}>
            <Trash2 /> Forget everything
          </Button>
        </div>
      ) : null}
    </div>
  );
}
