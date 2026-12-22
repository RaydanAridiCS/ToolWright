"use client";

import { Plus, X } from "lucide-react";
import { Button, Select } from "@toolwright/ui";

export interface ColumnPickerProps {
  label: string;
  chosen: readonly string[];
  columns: readonly string[];
  /** Shown while no column is chosen. */
  none: string;
  onChange: (next: string[]) => void;
}

/** Picks some of many columns, one select for each. */
export function ColumnPicker({ label, chosen, columns, none, onChange }: ColumnPickerProps) {
  const free = columns.filter((name) => !chosen.includes(name));
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold">{label}</span>
      {chosen.length === 0 ? <p className="text-sm text-muted-foreground">{none}</p> : null}
      {chosen.map((name, i) => (
        <div key={name} className="flex gap-2">
          <Select aria-label={`${label}, column ${i + 1}`} value={name} onChange={(e) => onChange(chosen.map((c) => (c === name ? e.target.value : c)))}>
            {columns.filter((c) => c === name || free.includes(c)).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Button variant="ghost" size="icon" className="size-10" aria-label={`Remove ${name}`} onClick={() => onChange(chosen.filter((c) => c !== name))}>
            <X />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" className="self-start" disabled={!free.length} onClick={() => onChange([...chosen, free[0] as string])}>
        <Plus /> Add a column
      </Button>
    </div>
  );
}
