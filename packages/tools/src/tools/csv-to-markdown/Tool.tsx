"use client";

import { TransformTool } from "@toolwright/ui";
import { csvToMarkdownTable } from "@toolwright/core/convert";
import { useTextHandoff } from "../../shared/use-text-handoff";

export default function Tool() {
  const carried = useTextHandoff("csv-to-markdown");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".csv,.tsv,.txt"
      inputLabel="CSV / TSV"
      outputLabel="Markdown table"
      outputFilename="table.md"
      sample={"Tool,Category,Private\nJSON Formatter,Developer,Yes\nPDF Merge,PDF,Yes"}
      transform={(input) => csvToMarkdownTable(input)}
    />
  );
}
