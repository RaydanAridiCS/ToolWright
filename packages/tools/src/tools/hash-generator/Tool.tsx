"use client";

import { useEffect, useState } from "react";
import { Alert, Field, FileDropzone, FileListItem, Input, Panel, SegmentedControl, Textarea, useDebounced } from "@toolwright/ui";
import { HASH_MAX_BYTES } from "@toolwright/core/file-limits";
import { hashAll, hmac, SHA_ALGORITHMS, toHex, type HashResult } from "@toolwright/core/hash";
import { utf8ToBytes } from "@toolwright/core/encoding";
import { ResultRow } from "../../shared/result-row";
import { BigFileQuestion, useBigFileGate } from "../../shared/big-file";
import { errorMessage } from "../../shared/format";
import { hashInWorker } from "../../shared/hash-client";
import { RunProgress } from "../../shared/job-ui";
import { useTextHandoff } from "../../shared/use-text-handoff";

type Mode = "text" | "file";

export default function Tool() {
  const [mode, setMode] = useState<Mode>("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [key, setKey] = useState("");
  const [compare, setCompare] = useState("");
  const [results, setResults] = useState<HashResult[]>([]);
  const [macs, setMacs] = useState<{ algorithm: string; hex: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const gate = useBigFileGate("hash");
  const dText = useDebounced(text, 150);
  const carried = useTextHandoff("hash-generator");
  useEffect(() => {
    if (!carried) return;
    if (carried.kind === "hash") {
      // Somebody who has a checksum wants to know whether a file fits it, so it goes into the box to compare with.
      setMode("file");
      setCompare(carried.text);
    } else setText(carried.text);
  }, [carried]);

  useEffect(() => {
    if (mode !== "file") return;
    setResults([]);
    setMacs([]);
    if (!file) return;
    const stop = new AbortController();
    setBusy(true);
    setProgress(0);
    hashInWorker(file, stop.signal, setProgress)
      .then(setResults, (err: unknown) => setError(errorMessage(err)))
      .finally(() => setBusy(false));
    return () => stop.abort();
  }, [mode, file]);

  useEffect(() => {
    if (mode !== "text") return;
    let cancelled = false;
    if (!dText) {
      setResults([]);
      setMacs([]);
      return;
    }
    const bytes = utf8ToBytes(dText);
    setBusy(true);
    (async () => {
      try {
        const hashes = await hashAll(bytes);
        const mac = key ? await Promise.all(SHA_ALGORITHMS.map(async (a) => ({ algorithm: `HMAC-${a}`, hex: toHex(await hmac(a, key, dText)) }))) : [];
        if (!cancelled) {
          setResults(hashes);
          setMacs(mac);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, dText, key]);

  const needle = compare.trim().toLowerCase().replace(/\s+/g, "");
  const match = needle ? [...results, ...macs].find((r) => r.hex.toLowerCase() === needle) : undefined;
  const compareField = (
    <Field label="Compare with a known hash" hint="Paste an expected checksum to see whether it matches.">
      {(id) => <Input id={id} mono value={compare} onChange={(e) => setCompare(e.target.value)} placeholder="e.g. e3b0c44298fc1c14…" />}
    </Field>
  );

  return (
    <div className="flex flex-col gap-5">
      <SegmentedControl
        label="Input type"
        value={mode}
        onValueChange={setMode}
        options={[
          { value: "text", label: "Text" },
          { value: "file", label: "File" },
        ]}
      />

      {mode === "text" ? (
        <Panel title="Text to hash">
          <Textarea aria-label="Text to hash" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type or paste text…" />
        </Panel>
      ) : file ? (
        <ul>
          <FileListItem name={file.name} size={file.size} onRemove={() => setFile(null)} />
        </ul>
      ) : (
        <>
          <FileDropzone
            label="Drop a file to hash, or click to browse"
            hint={`Any type, up to ${HASH_MAX_BYTES / (1024 * 1024)} MB. It is read in this tab and never uploaded.`}
            maxSizeMB={HASH_MAX_BYTES / (1024 * 1024)}
            onReject={setError}
            onFiles={(files) => {
              setError(null);
              gate.admit(files, ([picked]) => setFile(picked!));
            }}
          />
          <BigFileQuestion gate={gate} />
        </>
      )}

      {mode === "text" ? (
        <Field label="HMAC key (optional)" hint="Enter a secret key to also compute HMAC-SHA digests of the text above.">
          {(id) => <Input id={id} mono type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />}
        </Field>
      ) : null}

      {error ? <Alert tone="error">{error}</Alert> : null}

      {mode === "file" && file && busy ? <RunProgress label="Hashing" done={progress} total={1} /> : null}

      {results.length > 0 ? (
        <Panel title={busy ? "Hashes (calculating…)" : "Hashes"}>
          <div className="grid gap-3">
            {results.map((r) => (
              <ResultRow key={r.algorithm} label={r.algorithm} value={r.hex} hint={r.base64 ? `Base64: ${r.base64}` : undefined} />
            ))}
            {macs.map((m) => (
              <ResultRow key={m.algorithm} label={m.algorithm} value={m.hex} />
            ))}
          </div>
          {compareField}
          {needle ? match ? <Alert tone="success" title={`Match: ${match.algorithm}`} /> : <Alert tone="warning" title="No hash matches the value you entered." /> : null}
        </Panel>
      ) : carried?.kind === "hash" ? (
        compareField
      ) : null}
    </div>
  );
}
