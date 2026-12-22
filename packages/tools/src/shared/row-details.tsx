"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button, Panel } from "@toolwright/ui";

/** One row of a DataTable in full, with a line for each column. Values keep their line breaks. */
export function RowDetails({ title, fields, onClose }: { title: string; fields: readonly { name: string; value: ReactNode }[]; onClose: () => void }) {
  return (
    <Panel
      title={title}
      actions={
        <Button size="sm" variant="ghost" onClick={onClose}>
          <X /> Close
        </Button>
      }
    >
      <dl data-testid="whole-row" className="border-x border-t border-border bg-card text-sm">
        {fields.map(({ name, value }) => (
          <div key={name} className="flex flex-wrap gap-x-6 gap-y-1 border-b border-border px-4 py-2">
            <dt className="w-40 shrink-0 font-semibold break-words">{name}</dt>
            <dd dir="auto" className="min-w-0 flex-1 basis-48 break-words whitespace-pre-wrap">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

/** A value with all its line breaks, whichever way the file writes them. */
export const wholeText = (text: string) => text.replace(/\r\n?/g, "\n");
