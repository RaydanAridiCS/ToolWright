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

const SAMPLE = `// Calculate order total with tax\nexport function calculateTotal(items,taxRate=0.08){const subtotal=items.reduce((sum,item)=>sum+item.price*item.qty,0);return Number((subtotal*(1+taxRate)).toFixed(2));}`;

export default function Tool() {
  const carried = useTextHandoff("javascript-formatter");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".js,.mjs,.cjs,.jsx,.txt,text/javascript"
      inputLabel="JavaScript"
      outputLabel="Result"
      outputFilename="script.js"
      outputMime="text/javascript"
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
        {
          type: "select",
          key: "quotes",
          label: "Quotes",
          default: "double",
          options: [
            { value: "double", label: 'Double (")' },
            { value: "single", label: "Single (')" },
          ],
        },
        {
          type: "toggle",
          key: "mangle",
          label: "Mangle local variable names (minify only)",
          default: false,
        },
      ]}
      transform={(input, o) =>
        runCodeFormat("javascript", input, {
          action: o.action as CodeAction,
          indent: o.indent as CodeIndent,
          printWidth: Number(o.printWidth),
          singleQuote: o.quotes === "single",
          mangle: Boolean(o.mangle),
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
            {formatInt(inputBytes)} bytes in → {formatInt(outputBytes)} bytes out{detail}. Parsed as text in a worker; your code is never executed.
          </p>
        );
      }}
    />
  );
}
