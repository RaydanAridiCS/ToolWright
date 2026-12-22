"use client";

import { useCallback, useState } from "react";
import { BigFileWarning } from "@toolwright/ui";
import { checkOpenSize, type DeviceHint, type OpenKind } from "@toolwright/core/file-limits";

/** Read when a file arrives and used only to place the warning. It is not stored or sent. */
function deviceHint(): DeviceHint {
  const memory = (navigator as { deviceMemory?: unknown }).deviceMemory;
  return {
    memoryGB: typeof memory === "number" ? memory : undefined,
    coarsePointer: typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches,
  };
}

export interface BigFileGate {
  /** The question on screen, if there is one. Render it with `BigFileQuestion`. */
  question: { message: string; proceed: () => void; cancel: () => void } | null;
  /**
   * Calls `open` with the files at once, or after "Continue anyway". Files that are too big are left out; the returned
   * messages say which. `openBytes` is the size of the files the tool already holds.
   */
  admit: (files: readonly File[], open: (files: File[]) => void, openBytes?: number) => string[];
  /** Takes the question away, for example when the tool is cleared. */
  dismiss: () => void;
}

/** Every way a PDF can enter a tool goes through this: a drop, "Continue with…" from another tool, and the home page box. */
export function useBigFileGate(kind: OpenKind = "pdf"): BigFileGate {
  const [question, setQuestion] = useState<BigFileGate["question"]>(null);
  const dismiss = useCallback(() => setQuestion(null), []);

  const admit = useCallback<BigFileGate["admit"]>((files, open, openBytes = 0) => {
    const device = deviceHint();
    const refused: string[] = [];
    const fitting = files.filter((file) => {
      const { refuse } = checkOpenSize(kind, [file.size], device);
      if (refuse) refused.push(`${file.name}: ${refuse}`);
      return !refuse;
    });
    setQuestion(null);
    if (fitting.length === 0) return refused;
    const { refuse, warn } = checkOpenSize(kind, fitting.map((file) => file.size), device, openBytes);
    if (refuse) return [...refused, refuse];
    if (!warn) open(fitting);
    else {
      setQuestion({
        message: warn,
        proceed: () => {
          setQuestion(null);
          open(fitting);
        },
        cancel: () => setQuestion(null),
      });
    }
    return refused;
  }, [kind]);

  return { question, admit, dismiss };
}

export function BigFileQuestion({ gate }: { gate: Pick<BigFileGate, "question"> }) {
  return gate.question ? <BigFileWarning message={gate.question.message} onContinue={gate.question.proceed} onCancel={gate.question.cancel} /> : null;
}
