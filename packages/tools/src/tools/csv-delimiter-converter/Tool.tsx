"use client";

import { TransformTool } from "@toolwright/ui";
import { inBackground } from "../../shared/text-work-client";
import { useTextHandoff } from "../../shared/use-text-handoff";
import { transform } from "./work";

const TARGETS = [
  { value: ",", label: "Comma ( , )" },
  { value: "\t", label: "Tab" },
  { value: ";", label: "Semicolon ( ; )" },
  { value: "|", label: "Pipe ( | )" },
];

export default function Tool() {
  const carried = useTextHandoff("csv-delimiter-converter");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".csv,.tsv,.txt"
      sample={'name;city\nAda;"London; UK"\nLinus;Portland'}
      outputFilename="converted.csv"
      options={[
        { type: "select", key: "from", label: "Input delimiter", default: "auto", options: [{ value: "auto", label: "Detect automatically" }, ...TARGETS] },
        { type: "select", key: "to", label: "Output delimiter", default: ",", options: TARGETS },
      ]}
      transform={transform}
      background={inBackground("csv-delimiter-converter", { transform })}
    />
  );
}
