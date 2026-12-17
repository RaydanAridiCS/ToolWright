"use client";

import { TransformTool } from "@toolwright/ui";
import {
  INDENT_OPTIONS,
  PRINT_WIDTH_OPTIONS,
  computeByteDelta,
  type CodeAction,
  type CodeIndent,
} from "@toolwright/core/code-format";
import { runCodeFormat } from "../../shared/code-format-client";
import { formatInt } from "../../shared/format";
import { useTextHandoff } from "../../shared/use-text-handoff";

const SAMPLE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Toolwright</title></head><body><!-- Navigation --><header class="site-header"><nav><a href="/">Home</a><a href="/tools">Tools</a></nav></header><main><h1>Local web tools</h1><p>Everything runs in your browser.</p><pre>  keep   spacing  </pre></main></body></html>`;

export default function Tool() {
  const carried = useTextHandoff("html-formatter");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".html,.htm,.txt,text/html"
      inputLabel="HTML"
      outputLabel="Result"
      outputFilename="formatted.html"
      outputMime="text/html"
      sample={SAMPLE}
      rows={16}
      shareable={false}
      options={[
        {
          type: "select",
          key: "action",
          label: "Action",
          default: "format",
          options: [
            { value: "format", label: "Format (pretty print)" },
            { value: "minify", label: "Minify" },
          ],
        },
        {
          type: "select",
          key: "indent",
          label: "Indentation",
          default: "2",
          options: [...INDENT_OPTIONS],
        },
        {
          type: "select",
          key: "printWidth",
          label: "Line width",
          default: "80",
          options: [...PRINT_WIDTH_OPTIONS],
        },
      ]}
      transform={(input, o) =>
        runCodeFormat("html", input, {
          action: o.action as CodeAction,
          indent: o.indent as CodeIndent,
          printWidth: Number(o.printWidth),
        })
      }
      renderExtra={({ input, output, options }) => {
        if (!input || !output) return null;
        const { inputBytes, outputBytes, savedBytes, savedPercent } = computeByteDelta(input, output);
        const detail =
          options.action === "minify" && savedBytes > 0
            ? ` · saved ${formatInt(savedBytes)} bytes (−${savedPercent}%)`
            : "";
        return (
          <p className="text-sm text-muted-foreground" data-testid="code-size-summary">
            {formatInt(inputBytes)} bytes in → {formatInt(outputBytes)} bytes out{detail}. Rendered as plain text only; HTML is never executed.
          </p>
        );
      }}
    />
  );
}
