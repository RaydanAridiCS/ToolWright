"use client";

import { TransformTool } from "@toolwright/ui";
import { inBackground } from "../../shared/text-work-client";
import { useTextHandoff } from "../../shared/use-text-handoff";
import { transform } from "./work";

export default function Tool() {
  const carried = useTextHandoff("base64-encoder");
  return (
    <TransformTool
      initialInput={carried?.text}
      initialOptions={carried?.kind === "base64" || carried?.kind === "data-url" ? { direction: "decode" } : undefined}
      acceptFile=".txt"
      sample="Hello, Toolwright! héllo 世界 🚀"
      options={[
        { type: "select", key: "direction", label: "Direction", default: "encode", options: [{ value: "encode", label: "Encode to Base64" }, { value: "decode", label: "Decode from Base64" }] },
        { type: "toggle", key: "urlSafe", label: "URL-safe alphabet (- and _)", default: false },
        { type: "toggle", key: "padding", label: "Keep = padding", default: true },
      ]}
      transform={transform}
      background={inBackground("base64-encoder", { transform })}
    />
  );
}
