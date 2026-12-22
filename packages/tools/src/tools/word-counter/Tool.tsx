"use client";

import { useState } from "react";
import { Alert, CopyButton, Field, Panel, Select, Stat, StatGrid } from "@toolwright/ui";
import { compareToLimit, countText, type LimitUnit } from "@toolwright/core/text";
import { formatInt, formatMinutes, pluralize } from "../../shared/format";
import { NumberField } from "../../shared/number-field";
import { TextSource } from "../../shared/text-source";
import { useTextWork } from "../../shared/text-work-client";
import { useTextState } from "../../shared/use-text-handoff";
import { details } from "./work";

const SAMPLE = `The ferry leaves at seven. Will it be on time? Nobody at the harbour could say.

We waited with coffee and two warm rolls, and at ten past seven it came around the lighthouse.`;

/** Stands in while a long text is counted. */
const NOTHING = countText("");

export default function Tool() {
  const { state, setState } = useTextState("word-counter", { text: "" }, ({ text }) => ({ text }));
  const [limit, setLimit] = useState("");
  const [unit, setUnit] = useState<LimitUnit>("words");
  const { result, error } = useTextWork("word-counter", details, state.text, null);
  const stats = result ?? NOTHING;

  // The page and the copied lines come from the same list, so they cannot differ.
  const counts: [label: string, value: string][] = [
    ["Words", formatInt(stats.words)],
    ["Characters", formatInt(stats.characters)],
    ["Characters (no spaces)", formatInt(stats.charactersNoSpaces)],
    ["Sentences", formatInt(stats.sentences)],
    ["Paragraphs", formatInt(stats.paragraphs)],
    ["Lines", formatInt(stats.lines)],
    ["Size (UTF-8)", `${formatInt(stats.bytes)} B`],
    ["Reading time", formatMinutes(stats.readingMinutes)],
    ["Speaking time", formatMinutes(stats.speakingMinutes)],
  ];
  const compared = compareToLimit(stats[unit], limit);
  const name = unit === "words" ? "word" : "character";

  return (
    <div className="flex flex-col gap-5">
      <TextSource
        label="Your text"
        value={state.text}
        onChange={(text) => setState({ text })}
        sample={SAMPLE}
        accept=".txt,.md,.markdown,text/plain,text/markdown"
        rows={12}
        placeholder="Start typing or paste your text here…"
      />
      <Panel title="Counts" actions={<CopyButton text={counts.map(([label, value]) => `${label}: ${value}`).join("\n")} label="Copy counts" disabled={!state.text || !result} />}>
        <StatGrid>
          {counts.map(([label, value]) => (
            <Stat key={label} label={label} value={result ? value : "…"} />
          ))}
        </StatGrid>
        {error ? <Alert tone="error">{error}</Alert> : null}
      </Panel>
      <Panel title="Limit">
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField label="Limit (optional)" value={limit} onChange={setLimit} min={1} step={1} placeholder="e.g. 500" />
          <Field label="Count in">
            {(id) => (
              <Select id={id} value={unit} onChange={(e) => setUnit(e.target.value as LimitUnit)}>
                <option value="words">words</option>
                <option value="characters">characters, with spaces</option>
              </Select>
            )}
          </Field>
        </div>
        {compared === "invalid" ? (
          <Alert tone="warning">Type a whole number of 1 or more.</Alert>
        ) : compared && result ? (
          <Alert tone={compared.left < 0 ? "warning" : "success"} title={compared.left < 0 ? `${pluralize(-compared.left, name)} over` : `${pluralize(compared.left, name)} left`}>
            {formatInt(stats[unit])} of {pluralize(compared.limit, name)} used.
          </Alert>
        ) : null}
      </Panel>
    </div>
  );
}
