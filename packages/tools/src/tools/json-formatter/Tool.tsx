"use client";

import { useMemo } from "react";
import { Alert, Panel, ScrollArea, TransformTool } from "@toolwright/ui";
import { formatJson, minifyJson } from "@toolwright/core/json";
import { repairJsonText, type JsonRepair } from "@toolwright/core/json-repair";
import { ContinueWithText } from "../../shared/continue-with-text";
import { formatInt, pluralize } from "../../shared/format";
import { useTextHandoff } from "../../shared/use-text-handoff";

const SAMPLE = '{"name":"Toolwright","tags":["json","tools"],"nested":{"b":2,"a":1},"private":true}';

/** Lines named for one kind of change before the rest is only counted. */
const MAX_LINES = 40;

function RepairReport({ input }: { input: string }) {
  const repair = useMemo<JsonRepair | null>(() => {
    try {
      return repairJsonText(input);
    } catch {
      return null; // the message is shown in place of the result
    }
  }, [input]);
  if (!repair) return null;
  const kinds = new Map<string, number[]>();
  for (const { line, message } of repair.changes) {
    const lines = kinds.get(message);
    if (lines) lines.push(line);
    else kinds.set(message, [line]);
  }
  return (
    <>
      {repair.cutOff ? (
        <Alert tone="warning" title="The text stops before the end.">
          What came after is missing and was not recovered. Only what was still open is closed.
        </Alert>
      ) : null}
      <Panel title="What was changed">
        {kinds.size === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing. This was valid JSON already.</p>
        ) : (
          <ScrollArea label="What was changed" className="max-h-72 border border-border bg-card">
            <ul className="divide-y divide-border text-sm">
              {[...kinds].map(([message, all]) => {
                const lines = [...new Set(all)];
                return (
                  <li key={message} className="px-4 py-2">
                    <span className="font-semibold">{message}</span>
                    {all.length > 1 ? ` (${formatInt(all.length)} times)` : ""}
                    <span className="text-muted-foreground">
                      {" · "}
                      {lines.length === 1 ? "line" : "lines"} {lines.slice(0, MAX_LINES).map(formatInt).join(", ")}
                      {lines.length > MAX_LINES ? ` and ${pluralize(lines.length - MAX_LINES, "more line", "more lines")}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        )}
      </Panel>
    </>
  );
}

export default function Tool() {
  const carried = useTextHandoff("json-formatter");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".json,.txt,application/json"
      inputLabel="JSON"
      outputLabel="Result"
      outputFilename="formatted.json"
      outputMime="application/json"
      sample={SAMPLE}
      rows={16}
      options={[
        {
          type: "select",
          key: "mode",
          label: "Action",
          default: "format",
          options: [
            { value: "format", label: "Format (pretty print)" },
            { value: "minify", label: "Minify" },
            { value: "repair", label: "Repair, then format" },
          ],
        },
        {
          type: "select",
          key: "indent",
          label: "Indentation",
          default: "2",
          options: [
            { value: "2", label: "2 spaces" },
            { value: "4", label: "4 spaces" },
            { value: "tab", label: "Tab" },
          ],
        },
        { type: "toggle", key: "sortKeys", label: "Sort keys alphabetically", default: false },
      ]}
      transform={(input, o) => {
        const indent = o.indent === "tab" ? "tab" : Number(o.indent);
        const sortKeys = Boolean(o.sortKeys);
        if (o.mode === "minify") return sortKeys ? minifyJson(formatJson(input, { sortKeys: true })) : minifyJson(input);
        if (o.mode === "repair") return formatJson(repairJsonText(input).json, { indent, sortKeys });
        return formatJson(input, { indent, sortKeys });
      }}
      renderExtra={({ input, output, options }) =>
        input && output ? (
          <>
            {options.mode === "repair" ? <RepairReport input={input} /> : null}
            <p className="text-sm text-muted-foreground">
              Valid JSON. {formatInt(new TextEncoder().encode(input).length)} bytes in, {formatInt(new TextEncoder().encode(output).length)} bytes out.
            </p>
            <ContinueWithText from="json-formatter" text={output} kind="json" />
          </>
        ) : null
      }
    />
  );
}
