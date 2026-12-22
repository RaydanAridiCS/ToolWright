"use client";

import { useEffect, useState } from "react";
import { Stat, StatGrid, useDebounced } from "@toolwright/ui";
import { tokenChange } from "@toolwright/core/ai-tokens";
import { countTokens } from "./tokenizer";
import { errorMessage, formatInt } from "./format";

export const TOKENIZER_NOTE = "Counted on your device with the o200k tokenizer used by GPT-4o and newer OpenAI models. Claude and Gemini use their own tokenizers, so their counts will differ somewhat.";

/** Token counts for each text, recounted a moment after the texts stop changing. `null` while counting. */
export function useTokenCounts(texts: string[], delayMs = 300): { counts: number[] | null; error: string | null } {
  const key = useDebounced(texts.join("\u0000"), delayMs);
  const [result, setResult] = useState<{ key: string; counts: number[] | null; error: string | null }>({ key: "", counts: null, error: null });
  useEffect(() => {
    let live = true;
    countTokens(key.split("\u0000")).then(
      (counts) => { if (live) setResult({ key, counts, error: null }); },
      (err) => { if (live) setResult({ key, counts: null, error: errorMessage(err, "The tokens could not be counted.") }); },
    );
    return () => { live = false; };
  }, [key]);
  return result.key === key ? { counts: result.counts, error: result.error } : { counts: null, error: null };
}

/** In place of the counts for a text that was worked on in the background. */
export function NoTokenCount() {
  return <p className="text-sm text-muted-foreground">Tokens are not counted for a text this long.</p>;
}

/**
 * Before and after token counts for a conversion, measured on the user's own text. When the result is larger,
 * it says so: the saving is shown, never assumed.
 */
export function TokenSavings({ before, after, beforeLabel, afterLabel }: { before: string; after: string; beforeLabel: string; afterLabel: string }) {
  const { counts, error } = useTokenCounts([before, after]);
  if (!before.trim() || !after.trim()) return null;
  const [beforeTokens, afterTokens] = counts ?? [];
  const ready = beforeTokens !== undefined && afterTokens !== undefined;
  const change = ready ? tokenChange(beforeTokens, afterTokens) : null;
  return (
    <section aria-label="AI tokens" className="flex flex-col gap-2">
      <StatGrid className="sm:grid-cols-3 lg:grid-cols-3">
        <Stat label={`Tokens: ${beforeLabel}`} value={ready ? formatInt(beforeTokens) : "…"} />
        <Stat label={`Tokens: ${afterLabel}`} value={ready ? formatInt(afterTokens) : "…"} />
        <Stat
          label={change && change.saved < 0 ? "Larger by" : "Saved"}
          value={change ? `${formatInt(Math.abs(change.saved))} (${Math.abs(change.percent)}%)` : "…"}
        />
      </StatGrid>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {error ?? TOKENIZER_NOTE}
      </p>
    </section>
  );
}
