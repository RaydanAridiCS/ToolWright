"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@toolwright/ui";
import { COLUMN_TYPES, DATES, TEST_DATA_LIMITS, type ColumnType, type DataColumn } from "@toolwright/core/test-data";

const HAS_LONGEST: readonly ColumnType[] = ["name", "email", "address", "text"];

/** One column: its name, its type, and only the settings that its type has. */
export function ColumnRow({
  column,
  index,
  count,
  problems,
  onChange,
  onMove,
  onRemove,
}: {
  column: DataColumn;
  index: number;
  count: number;
  problems: string[];
  onChange: (next: DataColumn) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const parts = COLUMN_TYPES.find(({ value }) => value === column.type)?.parts;
  const set = (patch: Partial<DataColumn>) => onChange({ ...column, ...patch });
  const title = column.name.trim() || `column ${index + 1}`;
  const count0 = (text: string, most: number) => (text.trim() === "" ? undefined : Math.min(most, Math.max(0, Math.round(Number(text)) || 0)));

  return (
    <li className="flex flex-col gap-3 border-b border-border py-4">
      <div className="flex flex-wrap items-end gap-3">
        <span aria-hidden className="w-6 shrink-0 self-end pb-2.5 font-mono text-xs text-muted-foreground">
          {index + 1}
        </span>
        <Field label="Name" className="flex-1 basis-40">
          {(id) => <Input id={id} mono value={column.name} maxLength={TEST_DATA_LIMITS.nameLength} spellCheck={false} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />}
        </Field>
        <Field label="Type" className="flex-1 basis-40">
          {(id) => (
            <Select id={id} value={column.type} onChange={(e) => onChange({ name: column.name, type: e.target.value as ColumnType, ...(column.empty ? { empty: column.empty } : {}), ...(e.target.value === "choice" ? { choices: ["one", "two", "three"] } : {}) })}>
              {COLUMN_TYPES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Empty, %" className="w-24">
          {(id) => <Input id={id} type="number" min={0} max={100} value={column.empty ?? 0} onChange={(e) => set({ empty: count0(e.target.value, 100) })} />}
        </Field>
        <div className="flex shrink-0 items-center">
          <Button variant="ghost" size="icon" aria-label={`Move ${title} up`} disabled={index === 0} onClick={() => onMove(index - 1)}>
            <ArrowUp />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Move ${title} down`} disabled={index === count - 1} onClick={() => onMove(index + 1)}>
            <ArrowDown />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Remove ${title}`} onClick={onRemove}>
            <Trash2 />
          </Button>
        </div>
      </div>

      {parts || HAS_LONGEST.includes(column.type) || ["number", "date", "choice"].includes(column.type) ? (
        <div className="flex flex-wrap gap-3 sm:pl-9">
          {parts ? (
            <Field label="Kind" className="w-44">
              {(id) => (
                <Select id={id} value={column.part ?? parts[0]?.value} onChange={(e) => set({ part: e.target.value })}>
                  {parts.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          {column.type === "number" ? (
            <>
              <Field label="From" className="w-32">
                {(id) => <Input id={id} inputMode="decimal" value={column.from ?? "0"} onChange={(e) => set({ from: e.target.value })} />}
              </Field>
              <Field label="To" className="w-32">
                {(id) => <Input id={id} inputMode="decimal" value={column.to ?? "1000"} onChange={(e) => set({ to: e.target.value })} />}
              </Field>
              <Field label="Decimals" className="w-24">
                {(id) => <Input id={id} type="number" min={0} max={TEST_DATA_LIMITS.decimals} value={column.decimals ?? 0} onChange={(e) => set({ decimals: count0(e.target.value, TEST_DATA_LIMITS.decimals) })} />}
              </Field>
            </>
          ) : null}
          {column.type === "date" ? (
            <>
              <Field label="From" className="w-44">
                {(id) => <Input id={id} type="date" value={column.from ?? DATES.from} onChange={(e) => set({ from: e.target.value })} />}
              </Field>
              <Field label="To" className="w-44">
                {(id) => <Input id={id} type="date" value={column.to ?? DATES.to} onChange={(e) => set({ to: e.target.value })} />}
              </Field>
            </>
          ) : null}
          {column.type === "choice" ? (
            <Field label="List, one on each line" className="min-w-0 flex-1 basis-60">
              {(id) => <Textarea id={id} rows={3} className="min-h-20" value={(column.choices ?? []).join("\n")} onChange={(e) => set({ choices: e.target.value.split("\n").slice(0, TEST_DATA_LIMITS.choices).map((choice) => choice.slice(0, TEST_DATA_LIMITS.choiceLength)) })} />}
            </Field>
          ) : null}
          {column.type === "text" ? (
            <Field label="Most words" className="w-28">
              {(id) => <Input id={id} type="number" min={1} max={TEST_DATA_LIMITS.words} value={column.words ?? 12} onChange={(e) => set({ words: Math.max(1, count0(e.target.value, TEST_DATA_LIMITS.words) ?? 1) })} />}
            </Field>
          ) : null}
          {HAS_LONGEST.includes(column.type) ? (
            <Field label="Most characters" className="w-36">
              {(id) => <Input id={id} type="number" min={1} max={10_000} placeholder="No limit" value={column.longest ?? ""} onChange={(e) => set({ longest: count0(e.target.value, 10_000) || undefined })} />}
            </Field>
          ) : null}
        </div>
      ) : null}
      {problems.map((text) => (
        <p key={text} role="alert" className="text-sm font-semibold text-destructive sm:pl-9">
          {text}
        </p>
      ))}
    </li>
  );
}
