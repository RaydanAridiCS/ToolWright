"use client";

import { useMemo } from "react";
import { cleanLinks } from "@toolwright/core/link-cleaner";
import { Panel, Toggle, TransformTool, type OptionDef, type OptionValues, type TransformContext } from "@toolwright/ui";
import { formatInt, pluralize } from "../../shared/format";
import { useTextHandoff } from "../../shared/use-text-handoff";

/** The switches stand next to what was found, so these two are not drawn with the options. */
const OPTIONS: OptionDef[] = [
  { key: "keep", type: "text", label: "Parameters to keep", default: "", hidden: true },
  { key: "remove", type: "text", label: "Parameters to remove as well", default: "", hidden: true },
];

const idsOf = (value: unknown) => String(value ?? "").split(" ").filter(Boolean);
const clean = (input: string, options: OptionValues) => cleanLinks(input, { keep: idsOf(options.keep), remove: idsOf(options.remove) });

const SAMPLE = `Two places to start in Lisbon:

- [São Jorge Castle](https://example.com/castle?utm_source=chatgpt.com), open every day
- The tram (see https://example.org/wiki/Tram_(Lisbon)?line=28&utm_source=chatgpt.com).

Tickets: https://shop.example.com/tickets?day=2&utm_medium=email&fbclid=IwAR0abc`;

function Found({ input, options, setOption }: TransformContext) {
  const result = useMemo(() => clean(input, options), [input, options]);
  if (result.links === 0) return <p className="text-sm text-muted-foreground">No links found. A link starts with https://, http:// or www.</p>;
  if (result.parameters.length === 0) {
    return <p className="text-sm text-muted-foreground">{pluralize(result.links, "link", "links")} found, without a parameter from the list.</p>;
  }
  const flip = (key: "keep" | "remove", id: string, on: boolean) => {
    const ids = idsOf(options[key]).filter((other) => other !== id);
    setOption(key, (on ? [...ids, id] : ids).join(" "));
  };
  return (
    <Panel title="Parameters found">
      <p className="text-sm text-muted-foreground">
        {formatInt(result.changed)} of {pluralize(result.links, "link", "links")} changed. Switch a parameter off to keep it in every link.
      </p>
      <ul aria-label="Parameters found" className="divide-y divide-border border border-border bg-card">
        {result.parameters.map((p) => (
          <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3">
            <Toggle
              label={p.site ? `${p.name} on ${p.site}` : p.name}
              hint={p.from}
              checked={p.removed}
              onCheckedChange={(on) => (p.unsure ? flip("remove", p.id, on) : flip("keep", p.id, !on))}
              className="min-w-0 flex-1 basis-56 break-words"
            />
            <p className="ml-12 font-mono text-xs text-muted-foreground sm:ml-0">
              <span className="sr-only">{p.name}: </span>
              {formatInt(p.count)} {p.removed ? "removed" : "kept"}
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export default function Tool() {
  const carried = useTextHandoff("url-cleaner");
  return (
    <TransformTool
      initialInput={carried?.text}
      options={OPTIONS}
      inputLabel="Links, or a text with links"
      outputLabel="Result"
      sample={SAMPLE}
      transform={(input, options) => clean(input, options).text}
      renderExtra={(context) => (context.input ? <Found {...context} /> : null)}
    />
  );
}
