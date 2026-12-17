"use client";

import { useEffect, useState } from "react";
import { Button } from "@toolwright/ui";
import { canHandOff } from "./file-handoff";
import { TEXT_TARGETS, handOffText } from "./text-handoff";

/** "Continue with…" row for a text result. Looks and works like the ones for PDFs and images. */
export function ContinueWithText({ from, text, kind, label = "Continue with this result:" }: { from: string; text: string; kind?: string; label?: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(canHandOff()), []);
  const targets = TEXT_TARGETS[from] ?? [];
  if (!ready || text.trim() === "" || targets.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      {targets.map((t) => (
        <Button key={t.slug} variant="outline" size="sm" onClick={() => handOffText(t.slug, text, kind ?? null)}>
          {t.label}
        </Button>
      ))}
    </div>
  );
}
