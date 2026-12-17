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

const SAMPLE = `/* Primary button */ .btn{display:inline-flex;align-items:center;padding-top:8px;padding-right:16px;padding-bottom:8px;padding-left:16px;color:#ffffff;background-color:#1b1a15;border:1px solid #1b1a15;} .btn:hover{background-color:#2e2c24;}`;

export default function Tool() {
  const carried = useTextHandoff("css-formatter");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".css,.txt,text/css"
      inputLabel="CSS"
      outputLabel="Result"
      outputFilename="styles.css"
      outputMime="text/css"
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
        runCodeFormat("css", input, {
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
            {formatInt(inputBytes)} bytes in → {formatInt(outputBytes)} bytes out{detail}. Processed as text only; styles are never applied to the page.
          </p>
        );
      }}
    />
  );
}
