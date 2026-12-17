"use client";

import { useMemo } from "react";
import { Alert, Button, CopyButton, Field, SegmentedControl, Textarea } from "@toolwright/ui";
import { jsonToToml, tomlToJson, validateToml } from "@toolwright/core/toml-validator";
import { useTextState } from "../../shared/use-text-handoff";

type Direction = "toml-to-json" | "json-to-toml";

const SAMPLE_TOML = `[package]
name = "toolwright"
version = "0.1.0"

[dependencies]
react = "^19.0.0"

[[authors]]
name = "Raydan"
role = "maintainer"`;

const SAMPLE_JSON = `{
  "package": {
    "name": "toolwright",
    "version": "0.1.0"
  },
  "dependencies": {
    "react": "^19.0.0"
  },
  "authors": [
    {
      "name": "Raydan",
      "role": "maintainer"
    }
  ]
}`;

export default function Tool() {
  const { state, setState } = useTextState<{ direction: Direction; toml: string; json: string }>(
    "toml-validator",
    { direction: "toml-to-json", toml: "", json: "" },
    ({ text, kind }) => (kind === "json" ? { direction: "json-to-toml", json: text } : { direction: "toml-to-json", toml: text }),
  );

  const tomlResult = useMemo(() => {
    if (state.direction !== "toml-to-json" || !state.toml.trim()) return null;
    return validateToml(state.toml);
  }, [state.direction, state.toml]);

  const jsonOutput = useMemo(() => {
    if (state.direction !== "toml-to-json" || !tomlResult?.valid) return "";
    try {
      return tomlToJson(state.toml, { indent: 2 });
    } catch {
      return "";
    }
  }, [state.direction, tomlResult, state.toml]);

  const jsonResult = useMemo(() => {
    if (state.direction !== "json-to-toml" || !state.json.trim()) return null;
    try {
      return { valid: true as const, toml: jsonToToml(state.json) };
    } catch (err) {
      return { valid: false as const, message: err instanceof Error ? err.message : String(err) };
    }
  }, [state.direction, state.json]);

  const outputText = state.direction === "toml-to-json" ? jsonOutput : (jsonResult?.valid ? jsonResult.toml : "");

  return (
    <div className="flex flex-col gap-5">
      <SegmentedControl
        label="Direction"
        value={state.direction}
        onValueChange={(direction) => setState((s) => ({ ...s, direction }))}
        options={[
          { value: "toml-to-json", label: "TOML → JSON" },
          { value: "json-to-toml", label: "JSON → TOML" },
        ]}
      />

      {state.direction === "toml-to-json" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Field label="TOML">
            {(id) => (
              <Textarea
                id={id}
                value={state.toml}
                onChange={(e) => setState((s) => ({ ...s, toml: e.target.value }))}
                placeholder="Paste a TOML document here."
                rows={14}
              />
            )}
          </Field>

          <Field label="JSON">
            {(id) => (
              <Textarea
                id={id}
                value={jsonOutput}
                readOnly
                placeholder={tomlResult?.valid ? "" : "Valid TOML will appear here as JSON."}
                rows={14}
              />
            )}
          </Field>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Field label="JSON">
            {(id) => (
              <Textarea
                id={id}
                value={state.json}
                onChange={(e) => setState((s) => ({ ...s, json: e.target.value }))}
                placeholder="Paste a JSON object here."
                rows={14}
              />
            )}
          </Field>

          <Field label="TOML">
            {(id) => (
              <Textarea
                id={id}
                value={jsonResult?.valid ? jsonResult.toml : ""}
                readOnly
                placeholder={jsonResult?.valid ? "" : "Valid JSON will appear here as TOML."}
                rows={14}
              />
            )}
          </Field>
        </div>
      )}

      {state.direction === "toml-to-json" && tomlResult ? (
        tomlResult.valid ? (
          <Alert tone="success">Valid TOML. The JSON conversion is shown on the right.</Alert>
        ) : (
          <Alert tone="error" title="Invalid TOML">
            {tomlResult.error?.line ? `Line ${tomlResult.error.line}${tomlResult.error.column ? `, column ${tomlResult.error.column}` : ""}: ` : null}
            {tomlResult.error?.message}
          </Alert>
        )
      ) : null}

      {state.direction === "json-to-toml" && jsonResult ? (
        jsonResult.valid ? (
          <Alert tone="success">Valid JSON. The TOML conversion is shown on the right.</Alert>
        ) : (
          <Alert tone="error" title="Cannot convert to TOML">
            {jsonResult.message}
          </Alert>
        )
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="md"
          onClick={() =>
            setState((s) =>
              s.direction === "toml-to-json" ? { ...s, toml: SAMPLE_TOML } : { ...s, json: SAMPLE_JSON },
            )
          }
        >
          Sample
        </Button>
        {outputText ? <CopyButton text={outputText} label="Copy output" /> : null}
        <Button
          variant="ghost"
          size="md"
          onClick={() =>
            setState((s) => (s.direction === "toml-to-json" ? { ...s, toml: "" } : { ...s, json: "" }))
          }
        >
          Clear
        </Button>
      </div>
    </div>
  );
}
