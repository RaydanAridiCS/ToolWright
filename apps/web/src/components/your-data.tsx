"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Alert, Button, downloadBlob, FileDropzone, formatFileSize, Toggle } from "@toolwright/ui";
import { OCR_LANGUAGES } from "@toolwright/core/ocr";
import { deleteEverything, deleteLanguages, deleteOffline, deleteValue, readLanguages, readOffline, readValues, writeValues, type LanguageFiles, type OfflineFiles, type StoredValues, type Undo } from "../lib/browser-data";
import { buildDataFile, combine, FILES_ITEMS, MAX_FILE_MB, readDataFile, VALUE_ITEMS, type FilesId, type ValueId, type Values } from "../lib/stored-data";

type ItemId = ValueId | FilesId;
type ToolNames = Readonly<Record<string, string>>;

interface Stored extends StoredValues {
  offline: OfflineFiles | null;
  languages: LanguageFiles | null;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const THEMES = { light: "Light", dark: "Dark", system: "Same as your system" } as const;
const languageName = (code: string) => OCR_LANGUAGES.find((l) => l.value === code)?.label ?? code;
const link = "font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground";
const ITEMS = [...VALUE_ITEMS, ...FILES_ITEMS];
const nameOf = (id: ItemId) => ITEMS.find((item) => item.id === id)!.name;

/** "4 tools", "Dark", "1 draft". */
function amountOf(id: ValueId, values: Values): string {
  const value = values[id];
  if (value === undefined) return "Stored, but this page cannot read it";
  if (id === "theme") return THEMES[value as keyof typeof THEMES];
  if (id === "currency") return String(value);
  if (id === "boardCode") return "1 code";
  if (id === "invoiceDraft" || id === "cvDraft") return "1 draft";
  return count((value as readonly string[]).length, "tool");
}

function amountStored(id: ItemId, stored: Stored): string | null {
  if (id === "offline") {
    if (!stored.offline) return null;
    const { pages, files, bytes } = stored.offline;
    return [count(pages.length, "page"), count(files, "file"), ...(bytes === null ? [] : [formatFileSize(bytes)])].join(", ");
  }
  if (id === "languages") return stored.languages ? `${count(stored.languages.codes.length, "file")}, ${formatFileSize(stored.languages.bytes)}` : null;
  return stored.raw[id] === null ? null : amountOf(id, stored.values);
}

function Content({ id, values, raw, stored, toolNames }: { id: ItemId; values: Values; raw?: string | null; stored?: Stored; toolNames: ToolNames }) {
  const box = "max-h-72 overflow-auto border border-border bg-muted p-3 text-sm";
  const paths = id === "offline" ? (stored?.offline?.pages ?? []) : null;
  if (paths) {
    if (paths.length === 0) return <p className={box}>No pages yet, only the site&rsquo;s own files.</p>;
    return (
      <ul className={box} tabIndex={0} aria-label={nameOf(id)}>
        {paths.map((path) => (
          <li key={path} className="break-all font-mono text-[13px]">
            {path}
          </li>
        ))}
      </ul>
    );
  }
  if (id === "languages") return <p className={box}>{stored?.languages?.codes.map(languageName).join(", ")}</p>;
  if (id === "favorites" || id === "recents") {
    const slugs = values[id];
    if (slugs)
      return (
        <ul className={box} tabIndex={0} aria-label={nameOf(id)}>
          {slugs.length === 0 ? <li>An empty list.</li> : null}
          {slugs.map((slug) => (
            <li key={slug}>{toolNames[slug] ?? slug}</li>
          ))}
        </ul>
      );
  }
  if (id === "theme" && values.theme) return <p className={box}>{THEMES[values.theme]}</p>;
  const value = values[id as ValueId];
  return (
    <pre className={`${box} whitespace-pre-wrap break-words font-mono text-[13px]`} tabIndex={0} role="region" aria-label={nameOf(id)}>
      {value === undefined ? raw : typeof value === "string" ? value : JSON.stringify(value, null, 2)}
    </pre>
  );
}

function Row({ number, name, children, buttons, below }: { number?: number; name: string; children: ReactNode; buttons?: ReactNode; below?: ReactNode }) {
  return (
    <li className="border-b border-border py-5">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-3">
        {number === undefined ? null : (
          <span aria-hidden className="label-plate w-6 shrink-0">
            {String(number).padStart(2, "0")}
          </span>
        )}
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="font-display text-xl font-bold tracking-tight">{name}</h3>
          {children}
        </div>
        {buttons ? <div className="flex flex-wrap items-center gap-2">{buttons}</div> : null}
      </div>
      {below ? <div className="mt-4">{below}</div> : null}
    </li>
  );
}

/** The list of what is stored, "Delete everything", and the two halves of "Move to another device". */
export function YourData({ toolNames }: { toolNames: ToolNames }) {
  const [stored, setStored] = useState<Stored | null>(null);
  const [open, setOpen] = useState<ReadonlySet<ItemId>>(new Set());
  const [undos, setUndos] = useState<Partial<Record<ItemId, Undo>>>({});
  const [busy, setBusy] = useState<ItemId | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const focusNext = useRef<string | null>(null);
  const base = useId();

  const refresh = useCallback(async () => {
    const [offline, languages] = await Promise.all([readOffline().catch(() => null), readLanguages().catch(() => null)]);
    setStored({ ...readValues(), offline, languages });
  }, []);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener("storage", onChange); // another tab, or this page itself
    window.addEventListener("focus", onChange); // saved pages and language files change without an event
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener("focus", onChange);
    };
  }, [refresh]);

  // A button that is pressed can disappear with its row's content, so focus goes to the one that takes its place.
  useEffect(() => {
    if (!focusNext.current) return;
    const target = document.getElementById(focusNext.current) as HTMLButtonElement | null;
    if (!target || target.disabled) return; // it can take the focus once the work is done
    focusNext.current = null;
    target.focus();
  });

  if (!stored) return <p role="status">Reading what is stored.</p>;

  const domId = (id: ItemId, part: string) => `${base}-${id}-${part}`;
  const nothing = ITEMS.every(({ id }) => amountStored(id, stored) === null);

  const remove = async (id: ItemId) => {
    setProblem(null);
    setBusy(id);
    try {
      const undo = id === "offline" ? await deleteOffline() : id === "languages" ? await deleteLanguages() : deleteValue(id);
      setUndos((current) => ({ ...current, [id]: undo }));
      setOpen((current) => new Set([...current].filter((x) => x !== id)));
      focusNext.current = domId(id, "undo");
    } catch {
      setProblem(`The browser did not let this page delete “${nameOf(id)}”. You can clear it in the browser’s own settings.`);
    }
    await refresh();
    setBusy(null);
  };

  const putBack = async (id: ItemId) => {
    setProblem(null);
    setBusy(id);
    try {
      await undos[id]?.();
      focusNext.current = domId(id, "delete");
    } catch {
      setProblem(`The browser did not let this page put “${nameOf(id)}” back.`);
    }
    setUndos(({ [id]: _used, ...rest }) => rest);
    await refresh();
    setBusy(null);
  };

  const toggle = (id: ItemId) => setOpen((current) => (current.has(id) ? new Set([...current].filter((x) => x !== id)) : new Set([...current, id])));

  return (
    <div className="flex max-w-4xl flex-col gap-16">
      <section aria-labelledby={`${base}-list`}>
        <h2 id={`${base}-list`} className="font-display text-3xl font-extrabold tracking-tight">
          What is stored
        </h2>
        {stored.blocked ? (
          <Alert tone="warning" className="mt-5" title="This browser blocks storage for this site">
            Your theme, favorites and other choices last only until you close the page, and nothing can be moved here from a file.
          </Alert>
        ) : null}
        {problem ? (
          <Alert tone="error" className="mt-5">
            {problem}
          </Alert>
        ) : null}
        {nothing ? <p className="mt-5 font-semibold">Nothing is stored in this browser.</p> : null}
        <ol className="mt-6 border-t border-foreground">
          {ITEMS.map(({ id, name, purpose, onDelete }, i) => {
            const amount = amountStored(id, stored);
            const undo = undos[id];
            const isOpen = open.has(id) && amount !== null;
            return (
              <Row
                key={id}
                number={i + 1}
                name={name}
                buttons={
                  <>
                    {undo ? (
                      <Button id={domId(id, "undo")} size="sm" variant="outline" disabled={busy !== null} aria-label={`Undo: put “${name}” back`} onClick={() => void putBack(id)}>
                        Undo
                      </Button>
                    ) : null}
                    {amount !== null ? (
                      <>
                        <Button size="sm" variant="outline" aria-expanded={isOpen} aria-controls={domId(id, "content")} aria-label={`View ${name}`} onClick={() => toggle(id)}>
                          View
                        </Button>
                        <Button id={domId(id, "delete")} size="sm" variant="outline" disabled={busy !== null} aria-label={`Delete ${name}`} onClick={() => void remove(id)}>
                          Delete
                        </Button>
                      </>
                    ) : null}
                  </>
                }
                below={
                  isOpen ? (
                    <div id={domId(id, "content")}>
                      <Content id={id} values={stored.values} raw={id === "offline" || id === "languages" ? null : stored.raw[id]} stored={stored} toolNames={toolNames} />
                    </div>
                  ) : null
                }
              >
                <p className="mt-1 text-sm font-semibold" role="status">
                  {undo && amount === null ? "Deleted" : (amount ?? "Nothing stored")}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {purpose}
                  {onDelete ? ` ${onDelete}` : null}
                </p>
              </Row>
            );
          })}
        </ol>
      </section>

      <DeleteEverything
        disabled={nothing || busy !== null}
        onDone={async () => {
          setUndos({});
          setOpen(new Set());
          setProblem(null);
          await refresh();
        }}
      />

      <section aria-labelledby={`${base}-move`}>
        <h2 id={`${base}-move`} className="font-display text-3xl font-extrabold tracking-tight">
          Move to another device
        </h2>
        <p className="mt-3 max-w-[62ch] leading-relaxed">Save a small file here, take it to the other device yourself, and open it on this same page there. Saved pages and language files are not part of it. The other device loads its own.</p>
        <div className="mt-6 grid gap-10 md:grid-cols-2">
          <SaveToFile stored={stored} />
          <OpenFile stored={stored} toolNames={toolNames} onDone={refresh} />
        </div>
      </section>
    </div>
  );
}

function DeleteEverything({ disabled, onDone }: { disabled: boolean; onDone: () => Promise<void> }) {
  const [step, setStep] = useState<"start" | "ask" | "working" | "done">("start");
  const [failed, setFailed] = useState<string[]>([]);
  const keep = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const id = useId();

  useEffect(() => {
    if (!moved.current) return;
    (step === "ask" ? keep : step === "done" ? result : start).current?.focus();
  }, [step]);

  const go = (next: typeof step) => {
    moved.current = true;
    setStep(next);
  };

  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="font-display text-3xl font-extrabold tracking-tight">
        Delete everything
      </h2>
      <p className="mt-3 max-w-[62ch] leading-relaxed">Deletes all that is on the list above. Files you downloaded and links you shared are not on it, so they stay as they are.</p>
      {step === "ask" || step === "working" ? (
        <div className="mt-5 max-w-2xl border border-l-4 border-border border-l-danger bg-card p-4" role="group" aria-label="Confirm">
          <p className="font-semibold">Delete everything this site stored in this browser?</p>
          <p className="mt-1 text-sm text-muted-foreground">This cannot be undone. Without the request board code you can no longer take back votes you gave earlier.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button
              variant="danger"
              disabled={step === "working"}
              onClick={async () => {
                go("working");
                const left = await deleteEverything();
                await onDone();
                setFailed(left);
                go("done");
              }}
            >
              Yes, delete it all
            </Button>
            <Button ref={keep} variant="outline" disabled={step === "working"} onClick={() => go("start")}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <Button ref={start} variant="outline" className="mt-5" disabled={disabled} onClick={() => go("ask")}>
          Delete everything
        </Button>
      )}
      {step === "done" ? (
        <p ref={result} tabIndex={-1} role="status" className="mt-5 max-w-[62ch] font-semibold">
          {failed.length > 0
            ? `The browser did not let this page delete: ${failed.join(", ")}. You can clear it in the browser’s own settings.`
            : "Everything on the list was deleted. When you open another page, the site may save pages for offline use again."}
        </p>
      ) : null}
    </section>
  );
}

function SaveToFile({ stored }: { stored: Stored }) {
  const items = VALUE_ITEMS.filter(({ id }) => stored.values[id] !== undefined);
  const [choice, setChoice] = useState<Partial<Record<ValueId, boolean>>>({});
  const isChosen = (id: ValueId) => choice[id] ?? !VALUE_ITEMS.find((item) => item.id === id)?.inFile;
  const chosen = items.filter(({ id }) => isChosen(id));

  const save = () => {
    const values: Values = {};
    for (const { id } of chosen) Object.assign(values, { [id]: stored.values[id] });
    downloadBlob(buildDataFile(values), "toolwright-data.json", "application/json");
  };

  return (
    <div>
      <h3 className="font-display text-xl font-bold tracking-tight">Save to a file</h3>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">There is nothing here to put in a file.</p>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-4" role="group" aria-label="What goes into the file">
            {items.map(({ id, name, inFile }) => (
              <Toggle key={id} label={`${name} (${amountOf(id, stored.values)})`} hint={inFile} checked={isChosen(id)} onCheckedChange={(checked) => setChoice((current) => ({ ...current, [id]: checked }))} />
            ))}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            The file is not encrypted, so anyone who opens it can read it. To lock it with a password, use{" "}
            <Link href="/tools/encrypt-file" className={link}>
              Encrypt File
            </Link>
            .
          </p>
          <Button variant="primary" className="mt-5" disabled={chosen.length === 0} onClick={save}>
            Save to a file
          </Button>
        </>
      )}
    </div>
  );
}

function OpenFile({ stored, toolNames, onDone }: { stored: Stored; toolNames: ToolNames; onDone: () => Promise<void> }) {
  const [file, setFile] = useState<{ values: Values; unknownTools: number } | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (file) heading.current?.focus();
  }, [file]);

  const read = async ([picked]: File[]) => {
    setFile(null);
    setMessage(null);
    if (!picked) return;
    const result = readDataFile(await picked.text().catch(() => ""), new Set(Object.keys(toolNames)));
    if (result.ok) setFile(result);
    else setMessage({ tone: "error", text: `${result.message} Nothing was changed.` });
  };

  const apply = async (mode: "add" | "replace") => {
    if (!file) return;
    const changes = combine(readValues().values, file.values, mode);
    const names = VALUE_ITEMS.filter(({ id }) => changes[id] !== undefined).map(({ name }) => name);
    if (names.length === 0) setMessage({ tone: "success", text: "Everything in the file that can be added is already here, so nothing was changed." });
    else if (writeValues(changes)) setMessage({ tone: "success", text: `${mode === "add" ? "Added from the file" : "Replaced with the file"}: ${names.join(", ")}.` });
    else setMessage({ tone: "error", text: "The browser did not accept the data, because its storage is full or blocked. Nothing was changed." });
    setFile(null);
    await onDone();
  };

  const inFile = file ? VALUE_ITEMS.filter(({ id }) => file.values[id] !== undefined) : [];
  const overwritten = inFile.filter(({ id }) => stored.raw[id] !== null);

  return (
    <div>
      <h3 className="font-display text-xl font-bold tracking-tight">Open a file</h3>
      <FileDropzone
        className="mt-4"
        accept=".json,application/json"
        label="Open a file saved on this page"
        hint="You see what is inside before anything changes."
        maxSizeMB={MAX_FILE_MB}
        onFiles={(files) => void read(files)}
        onReject={(text) => {
          setFile(null);
          setMessage({ tone: "error", text: `${text} Nothing was changed.` });
        }}
      />
      {message ? (
        <Alert tone={message.tone} className="mt-4">
          {message.text}
        </Alert>
      ) : null}
      {file ? (
        <div className="mt-5 border border-foreground bg-card p-4">
          <p ref={heading} tabIndex={-1} className="font-semibold">
            In this file
          </p>
          <ul className="mt-3 flex flex-col gap-3">
            {inFile.map(({ id, name }) => (
              <li key={id}>
                <details>
                  <summary className="tap-tall cursor-pointer text-sm">
                    {name}: <strong>{amountOf(id, file.values)}</strong>
                  </summary>
                  <div className="mt-2">
                    <Content id={id} values={file.values} toolNames={toolNames} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
          {file.unknownTools > 0 ? <p className="mt-3 text-sm text-muted-foreground">{count(file.unknownTools, "entry", "entries")} in the lists of tools did not match a tool on this site and will be left out.</p> : null}
          <p className="mt-4 text-sm text-muted-foreground">
            &ldquo;Add&rdquo; joins the lists of tools, and uses the rest only where this browser has nothing. &ldquo;Replace&rdquo; uses all of the file
            {overwritten.length > 0 ? ` and overwrites what is here: ${overwritten.map(({ name }) => name).join(", ")}.` : "."}
            {overwritten.some(({ id }) => id === "boardCode") ? " Votes given with the code that is here now can then no longer be taken back." : null}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button variant="primary" onClick={() => void apply("add")}>
              Add
            </Button>
            <Button variant="outline" onClick={() => void apply("replace")}>
              Replace
            </Button>
            <Button variant="ghost" onClick={() => setFile(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
