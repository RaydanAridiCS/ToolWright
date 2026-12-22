"use client";

import { useId } from "react";
import { Textarea, type TextareaProps } from "./form";
import { isLongText, startOfText, type LongText } from "./long-text";

export interface LongTextViewProps extends Omit<TextareaProps, "value" | "readOnly" | "onChange"> {
  value: string | LongText;
  /** One sentence for a long text: what still uses all of it. */
  note?: string;
}

/** A read-only text box that stays quick at any length: of a very long text it shows the start and says so. */
export function LongTextView({ value, note = "Copy and Download use all of it.", ...props }: LongTextViewProps) {
  const id = useId();
  const long = typeof value !== "string" || isLongText(value);
  if (!long) return <Textarea {...props} readOnly value={value} />;
  const start = typeof value === "string" ? startOfText(value) : value.start;
  return (
    <>
      <Textarea {...props} readOnly value={start} aria-describedby={id} />
      <p id={id} className="text-sm text-muted-foreground">
        The first {start.length.toLocaleString("en-US")} of {value.length.toLocaleString("en-US")} characters are shown. {note}
      </p>
    </>
  );
}
