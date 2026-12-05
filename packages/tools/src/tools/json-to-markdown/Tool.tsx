"use client";

import { Alert, TransformTool } from "@toolwright/ui";
import { jsonToMarkdownTable, minifyJson } from "@toolwright/core/json-to-markdown";
import { TokenSavings } from "../../shared/token-savings";
import { pluralize } from "../../shared/format";

const SAMPLE = `[
  { "id": 1, "name": "Ada Lovelace", "role": "Engineer", "team": { "name": "Core", "city": "London" }, "commits": 412 },
  { "id": 2, "name": "Linus Torvalds", "role": "Maintainer", "team": { "name": "Kernel", "city": "Portland" }, "commits": 1290 },
  { "id": 3, "name": "Grace Hopper", "role": "Architect", "team": { "name": "Compilers", "city": "Arlington" }, "commits": 87 }
]`;

const options = (o: Record<string, unknown>) => ({ flatten: Boolean(o.flatten), alignNumbers: Boolean(o.alignNumbers) });

function Summary({ input, flatten, alignNumbers }: { input: string; flatten: boolean; alignNumbers: boolean }) {
  let table;
  try {
    table = jsonToMarkdownTable(input, { flatten, alignNumbers });
  } catch {
    return null;
  }
  if (!table.rows) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {pluralize(table.rows, "row")} and {pluralize(table.columns, "column")}
      {table.path ? `, read from the "${table.path}" list` : ""}.
    </p>
  );
}

export default function Tool() {
  return (
    <TransformTool
      acceptFile=".json,.txt"
      inputLabel="JSON"
      outputLabel="Markdown table"
      outputFilename="table.md"
      outputMime="text/markdown"
      sample={SAMPLE}
      rows={14}
      options={[
        { type: "toggle", key: "flatten", label: "Flatten nested objects into columns", default: true },
        { type: "toggle", key: "alignNumbers", label: "Right-align number columns", default: true },
      ]}
      transform={(input, o) => jsonToMarkdownTable(input, options(o)).markdown}
      renderExtra={({ input, output, options: o }) => {
        const minified = minifyJson(input);
        if (!output || minified === null) return null;
        return (
          <div className="flex flex-col gap-3">
            <Summary input={input} {...options(o)} />
            <TokenSavings before={minified} after={output} beforeLabel="JSON (minified)" afterLabel="Markdown" />
            {output.length > minified.length * 1.5 ? (
              <Alert tone="info">This table is longer than the JSON, usually because many rows leave columns empty. JSON may be the better format to paste here.</Alert>
            ) : null}
          </div>
        );
      }}
    />
  );
}
