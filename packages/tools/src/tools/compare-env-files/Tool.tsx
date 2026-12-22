"use client";

import { useMemo, useRef, useState } from "react";
import { Plus, Sparkles } from "lucide-react";
import { Alert, Button, CopyButton, DownloadButton, Field, FileDropzone, FileListItem, LiveRegion, Panel, SegmentedControl, Select, Textarea, Toggle } from "@toolwright/ui";
import { ENV_LIMITS, compareEnv, envExample, envToCompose, envToJson, envValues, isExampleName, parseEnv, type EnvFile, type EnvProblem, type EnvRow } from "@toolwright/core/env-compare";
import { DataTable, oneLine } from "../../shared/data-table";
import { errorMessage, formatInt, pluralize } from "../../shared/format";

interface Given {
  id: number;
  name: string;
  size: number;
  file: EnvFile;
}
type Show = "all" | EnvRow["status"];
type Form = "json" | "compose";

const STATUS: Record<EnvRow["status"], string> = { missing: "Missing", empty: "Empty", different: "Different", same: "Same" };
const SHOW: { value: Show; label: string }[] = [
  { value: "all", label: "All names" },
  { value: "missing", label: "Missing in a file" },
  { value: "empty", label: "Empty in a file" },
  { value: "different", label: "Different values" },
  { value: "same", label: "Same everywhere" },
];

const SAMPLE_LOCAL = `# Database
DATABASE_URL=postgres://app:garden-door@localhost:5432/shop
DATABASE_POOL=10

# Mail
MAIL_HOST=mail.example.com
MAIL_PASSWORD=blue#lantern
MAIL_FROM=Sample Shop <shop@example.com>

SESSION_SECRET=changeme
DEBUG = true
DATABASE_POOL=20
`;
const SAMPLE_EXAMPLE = `# Database
DATABASE_URL=
DATABASE_POOL=10

# Mail
MAIL_HOST=
MAIL_PASSWORD=
MAIL_FROM=

SESSION_SECRET=
PAYMENT_KEY=
`;

const linesOf = ({ line, lastLine }: EnvProblem) => (lastLine > line ? `Lines ${formatInt(line)} to ${formatInt(lastLine)}` : `Line ${formatInt(line)}`);
/** Names the line and the name, and never the value. */
function describeProblem(problem: EnvProblem): string {
  const { kind, name, line, lastLine } = problem;
  switch (kind) {
    case "repeated":
      return `${name} was there before. The last one counts.`;
    case "spaces":
      return `${name} has a space beside the equals sign. A shell does not take that line as a setting.`;
    case "quotes":
      return lastLine > line ? `${name} goes on over several lines without quotes. Only its first line is read.` : `${name} has a space in its value and no quotes. A shell ends the value at that space.`;
    case "cut":
      return `${name} has a # in its value and no quotes. What follows the # is read as a comment. Put the value in quotes.`;
    case "open":
      return `${name} starts with a quote that never ends.`;
    case "placeholder":
      return `${name} still looks like a placeholder.`;
    case "unread":
      return `${lastLine > line ? "These lines have" : "This line has"} no name with an equals sign, and ${lastLine > line ? "are" : "is"} not read.`;
  }
}

/** Letters for the different values of a row: A, B, C. */
const letter = (group: number) => String.fromCharCode(65 + group);

export default function Tool() {
  // React state only: nothing goes into the address, into storage or into the title of the page.
  const [files, setFiles] = useState<Given[]>([]);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const [show, setShow] = useState<Show>("all");
  const [base, setBase] = useState<number | null>(null);
  const [addOthers, setAddOthers] = useState(true);
  const [form, setForm] = useState<Form>("json");
  const [converted, setConverted] = useState(false);
  const nextId = useRef(1);

  const add = (given: { name: string; size: number; text: string }[]) => {
    setError(null);
    const room = ENV_LIMITS.files - files.length;
    if (given.length > room) setError(`You can compare up to ${ENV_LIMITS.files} files. ${room > 0 ? `Only the first ${room} were opened.` : "Remove one first."}`);
    const next: Given[] = [];
    for (const { name, size, text } of given.slice(0, room)) {
      try {
        next.push({ id: nextId.current++, name, size, file: parseEnv(text, { example: isExampleName(name) }) });
      } catch (err) {
        setError(`${name}: ${errorMessage(err, "This file could not be read.")}`);
      }
    }
    setFiles((old) => [...old, ...next]);
    setConverted(false);
  };
  async function open(list: File[]) {
    const fitting = list.filter((file) => file.size <= ENV_LIMITS.fileBytes);
    const read = await Promise.all(fitting.map(async (file) => ({ name: file.name, size: file.size, text: await file.text() })));
    add(read);
    if (fitting.length < list.length) setError("A file over 1 MB was left out. Files of this kind are much smaller.");
  }
  const addText = (text: string) => {
    if (!text.trim()) return;
    const pasted = files.filter(({ name }) => name.startsWith("Pasted text")).length;
    add([{ name: `Pasted text ${pasted + 1}`, size: new Blob([text]).size, text }]);
    setTyped("");
  };
  const remove = (id: number) => {
    setFiles((old) => old.filter((file) => file.id !== id));
    setError(null);
    setConverted(false);
  };

  const rows = useMemo(() => compareEnv(files.map(({ file }) => file)), [files]);
  const values = useMemo(() => files.map(({ file }) => envValues(file)), [files]);
  const shown = useMemo(() => (show === "all" ? rows : rows.filter(({ status }) => status === show)), [rows, show]);
  const chosen = files.find(({ id }) => id === base) ?? files[0];
  const example = useMemo(() => (chosen ? envExample(chosen.file, addOthers ? rows.map(({ name }) => name) : []) : null), [chosen, rows, addOthers]);
  const others = chosen ? rows.length - envValues(chosen.file).size : 0;
  const many = files.length > 1;
  const count = (status: Show) => (status === "all" ? rows.length : rows.filter((row) => row.status === status).length);
  const output = converted && chosen ? (form === "json" ? envToJson(chosen.file) : envToCompose(chosen.file)) : "";

  return (
    <div className="flex flex-col gap-6">
      <Panel title="Files">
        {files.length ? (
          <ul className="flex flex-col gap-2">
            {files.map(({ id, name, size, file }) => (
              <FileListItem key={id} name={name} size={size} detail={pluralize(envValues(file).size, "name")} onRemove={() => remove(id)} />
            ))}
          </ul>
        ) : null}
        {files.length < ENV_LIMITS.files ? (
          <>
            <FileDropzone multiple label={files.length ? "Drop another file, or click to browse" : "Drop your .env files, or click to browse"} className="min-h-28 py-6" onFiles={(list) => void open(list)} />
            <div className="flex flex-col items-start gap-2">
              <Textarea
                aria-label="Paste a file"
                rows={2}
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text/plain");
                  if (typed || !text.trim()) return;
                  // Straight into the list, so that the values never stand on the screen.
                  e.preventDefault();
                  addText(text);
                }}
                placeholder="Or paste one here. It is added at once, and its values stay hidden."
              />
              {typed ? (
                <Button size="sm" variant="outline" onClick={() => addText(typed)}>
                  <Plus /> Add this text
                </Button>
              ) : null}
            </div>
          </>
        ) : null}
        {files.length ? null : (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() =>
              add([
                { name: ".env", size: SAMPLE_LOCAL.length, text: SAMPLE_LOCAL },
                { name: ".env.example", size: SAMPLE_EXAMPLE.length, text: SAMPLE_EXAMPLE },
              ])
            }
          >
            <Sparkles /> Try two sample files
          </Button>
        )}
        {error ? <Alert tone="error">{error}</Alert> : null}
      </Panel>

      {files.length ? (
        <Panel title="Names">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            {many ? (
              <Field label="Show" className="w-60">
                {(id) => (
                  <Select id={id} value={show} onChange={(e) => setShow(e.target.value as Show)}>
                    {SHOW.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label} ({formatInt(count(value))})
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : (
              <p className="text-sm text-muted-foreground">Add a second file to compare it with this one.</p>
            )}
            <Toggle label="Show the values" hint="Off to begin with. Turn it on only when nobody else sees your screen." checked={reveal} onCheckedChange={setReveal} />
          </div>
          {many ? (
            <LiveRegion as="p" className="text-sm font-semibold" data-testid="env-summary">
              {count("missing") + count("empty") + count("different") === 0
                ? `All ${pluralize(rows.length, "name")} are in every file, with the same values.`
                : `${formatInt(count("missing"))} missing in a file, ${formatInt(count("empty"))} empty in a file, ${formatInt(count("different"))} with different values, ${formatInt(count("same"))} the same.`}
            </LiveRegion>
          ) : null}
          {shown.length ? (
            <DataTable<EnvRow>
              label="Names"
              rowsKey={`${files.map(({ id }) => id).join(",")} ${show}`}
              cellsKey={String(reveal)}
              rowCount={shown.length}
              columns={[{ key: "name", header: "Name", width: 230 }, ...(many ? [{ key: "status", header: "Result", width: 100 }] : []), ...files.map(({ id, name }) => ({ key: `f${id}`, header: <span className="block overflow-hidden text-ellipsis whitespace-pre">{name}</span>, width: reveal ? 260 : 150 }))]}
              load={(from, to) => Promise.resolve(shown.slice(from, to))}
              cells={(row) => [
                <span key="name" className="font-mono text-xs">
                  {row.name}
                </span>,
                ...(many ? [STATUS[row.status]] : []),
                ...row.cells.map((cell, i) => {
                  if (cell.state === "missing") return <strong key={i}>Missing</strong>;
                  if (cell.state === "empty") return "Empty";
                  if (reveal) return <span key={i} className="font-mono text-xs">{oneLine(values[i]?.get(row.name) ?? "")}</span>;
                  const several = row.cells.some(({ group }) => (group ?? 0) > 0);
                  return several ? `Value ${letter(cell.group ?? 0)}` : "Has a value";
                }),
              ]}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{rows.length ? "No name fits this choice." : "No names were found."}</p>
          )}
          {many && !reveal && count("different") ? <p className="text-sm text-muted-foreground">Files with the same letter in a row have the same value.</p> : null}
        </Panel>
      ) : null}

      {files.some(({ file }) => file.problems.length) ? (
        <Panel title="Worth a look">
          <div className="flex flex-col gap-4" data-testid="env-problems">
            {files
              .filter(({ file }) => file.problems.length)
              .map(({ id, name, file }) => (
                <section key={id} aria-label={`Worth a look in ${name}`} className="flex flex-col gap-1">
                  <h4 className="font-mono text-xs font-semibold break-all">{name}</h4>
                  <ol className="border-t border-border text-sm">
                    {file.problems.slice(0, 100).map((problem, i) => (
                      <li key={i} className="flex flex-wrap gap-x-4 border-b border-border py-2">
                        <span className="w-28 shrink-0 font-mono text-xs leading-5 text-muted-foreground">{linesOf(problem)}</span>
                        <span className="min-w-0 flex-1 basis-56 break-words">{describeProblem(problem)}</span>
                      </li>
                    ))}
                  </ol>
                  {file.problems.length > 100 ? <p className="text-sm text-muted-foreground">And {formatInt(file.problems.length - 100)} more.</p> : null}
                </section>
              ))}
          </div>
        </Panel>
      ) : null}

      {chosen && example ? (
        <Panel title="Save in another form">
          {many ? (
            <Field label="From" className="max-w-xs">
              {(id) => (
                <Select
                  id={id}
                  value={chosen.id}
                  onChange={(e) => {
                    setBase(Number(e.target.value));
                    setConverted(false);
                  }}
                >
                  {files.map(({ id: value, name }) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          <div className="flex flex-col gap-3 border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-sm font-semibold">Names and comments, no values</h4>
              <div className="flex gap-2">
                <CopyButton text={example.text} />
                <DownloadButton data={example.text} filename=".env.example" mime="text/plain" />
              </div>
            </div>
            {others > 0 ? <Toggle label={`Add ${pluralize(others, "name")} that only other files have`} checked={addOthers} onCheckedChange={setAddOthers} /> : null}
            <Textarea aria-label="File without values" readOnly rows={Math.min(14, example.text.split("\n").length)} value={example.text} />
            <p className="text-sm text-muted-foreground">
              {example.leftOut.length ? `Left out, because ${example.leftOut.length === 1 ? "it seems" : "they seem"} to hold a value: the comment${example.leftOut.length === 1 ? "" : "s"} in line ${example.leftOut.slice(0, 10).map(formatInt).join(", ")}${example.leftOut.length > 10 ? " and more" : ""}. ` : ""}
              Read the comments before you share the file.
            </p>
          </div>
          <div className="flex flex-col gap-3 border border-border bg-card p-4">
            <h4 className="text-sm font-semibold">With the values</h4>
            <SegmentedControl<Form> label="Form" value={form} onValueChange={setForm} options={[{ value: "json", label: "JSON" }, { value: "compose", label: "Docker Compose" }]} />
            {converted ? (
              <>
                <Alert tone="warning">The values are on the screen now. Do not share this text.</Alert>
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={output} />
                  <DownloadButton data={output} filename={form === "json" ? "env.json" : "environment.yml"} mime={form === "json" ? "application/json" : "text/yaml"} />
                  <Button size="sm" variant="outline" onClick={() => setConverted(false)}>
                    Hide it
                  </Button>
                </div>
                <Textarea aria-label="File with the values" readOnly rows={Math.min(14, output.split("\n").length)} value={output} />
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">This writes every value onto the screen.</p>
                <Button size="sm" variant="outline" className="self-start" onClick={() => setConverted(true)}>
                  Convert and show the values
                </Button>
              </>
            )}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
