"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import { ArrowDownUp, ClipboardPaste, Eraser, FileUp, Link2, RefreshCw, Sparkles } from "lucide-react";
import { CopyButton, DownloadButton } from "./actions";
import { Button } from "./button";
import { Alert } from "./display";
import { Field, Input, Select, Textarea, Toggle } from "./form";
import { Panel } from "./display";
import { useDebounced } from "./hooks/use-debounced";
import { useShareableState } from "./hooks/use-shareable-state";
import { cn } from "./cn";
import { readFileText } from "./files";
import { LiveRegion } from "./live-region";
import { holdText, isLongText, type LongText } from "./long-text";
import { LongTextView } from "./long-text-view";

export type OptionValue = string | number | boolean;
export type OptionValues = Record<string, OptionValue>;

interface OptionBase {
  key: string;
  label: string;
  hint?: string;
  /** Not drawn with the other options. For a choice that stands next to the result: set it with `setOption` in `renderExtra`. */
  hidden?: boolean;
}

export type OptionDef =
  | (OptionBase & { type: "select"; options: { value: string; label: string }[]; default: string })
  | (OptionBase & { type: "toggle"; default: boolean })
  | (OptionBase & { type: "number"; default: number; min?: number; max?: number; step?: number })
  | (OptionBase & { type: "text"; default: string; placeholder?: string });

export interface BackgroundResult {
  output: string | LongText;
  /** What the tool shows next to the result, worked out from all of the text. */
  details?: unknown;
}

export type BackgroundTransform = (input: Blob, options: OptionValues, signal: AbortSignal) => Promise<BackgroundResult>;

export interface TransformContext {
  input: string;
  output: string;
  /** Set for a text that was worked on in the background. `input` and `output` are empty then. */
  long: ({ input: LongText } & BackgroundResult) | null;
  options: OptionValues;
  /** Changes an option, as its control would. The transform runs again and the share link follows. */
  setOption: (key: string, value: OptionValue) => void;
}

export interface TransformToolProps {
  /** Pure function (sync or async). Throw an Error to show its message to the user. */
  transform: (input: string, options: OptionValues) => string | Promise<string>;
  options?: OptionDef[];
  inputLabel?: string;
  outputLabel?: string;
  inputPlaceholder?: string;
  sample?: string;
  /** Run the transform even when the input is empty (for generators). */
  runOnEmpty?: boolean;
  outputFilename?: string;
  outputMime?: string;
  /** Visible rows for the text areas. */
  rows?: number;
  /** Mirror input and options into the URL hash so they can be shared. Default true. */
  shareable?: boolean;
  /** Accept a text file as input, e.g. ".json,.txt". */
  acceptFile?: string;
  /**
   * The same work outside the page, for a text over `LONG_TEXT` characters: the box then shows its start and cannot be
   * edited. Files may then have 50 MB.
   */
  background?: BackgroundTransform;
  /** Largest file it opens, in megabytes. Default 50 with `background` and 20 without. */
  maxFileMB?: number;
  /** Hide the input panel (for generators that only need options). */
  hideInput?: boolean;
  inputMono?: boolean;
  outputMono?: boolean;
  /** Extra UI under the editors, e.g. statistics. */
  renderExtra?: (context: TransformContext) => ReactNode;
  /** Show a "Regenerate" button that re-runs the transform (for random generators). */
  regenerate?: boolean;
  /** Text handed over in memory from another page. It is never mirrored into the URL, even when the tool is shareable. */
  initialInput?: string;
  /** Options to set together with `initialInput`, e.g. the direction of a converter. */
  initialOptions?: OptionValues;
  className?: string;
}

export function defaultOptionValues(options: OptionDef[] = []): OptionValues {
  return Object.fromEntries(options.map((o) => [o.key, o.default]));
}

interface ToolState extends Record<string, unknown> {
  input: string;
  options: OptionValues;
}

export function TransformTool({
  transform,
  options = [],
  inputLabel = "Input",
  outputLabel = "Output",
  inputPlaceholder = "Type or paste here…",
  sample,
  runOnEmpty = false,
  outputFilename = "output.txt",
  outputMime = "text/plain",
  rows = 12,
  shareable = true,
  acceptFile,
  background,
  maxFileMB = background ? 50 : 20,
  hideInput = false,
  inputMono = true,
  outputMono = true,
  renderExtra,
  regenerate = false,
  initialInput,
  initialOptions,
  className,
}: TransformToolProps) {
  // `options` is usually an inline array, so key everything on its serialized defaults to keep identities stable.
  const shown = options.filter((o) => !o.hidden);
  const defaultsKey = JSON.stringify(options.map((o) => [o.key, o.default]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const defaults = useMemo(() => defaultOptionValues(options), [defaultsKey]);
  const { state, setState, shareUrl } = useShareableState<ToolState>({ input: initialInput ?? "", options: defaults }, { enabled: shareable && initialInput === undefined });
  const [long, setLong] = useState<LongText | null>(null);
  const inBackground = background !== undefined;
  /** Puts a text into the box, or keeps it beside the page when it is too long for one. */
  const setInput = useCallback(
    (given: string | LongText) => {
      const text = typeof given === "string" && inBackground ? holdText(given) : given;
      setLong(typeof text === "string" ? null : text);
      setState((s) => ({ ...s, input: typeof text === "string" ? text : "" }));
    },
    [inBackground, setState],
  );
  const initialOptionsRef = useRef(initialOptions);
  initialOptionsRef.current = initialOptions;
  useEffect(() => {
    if (initialInput !== undefined) {
      setInput(initialInput);
      setState((s) => ({ ...s, options: { ...s.options, ...initialOptionsRef.current } }));
    }
  }, [initialInput, setInput, setState]);
  const debounced = useDebounced(state, 120);
  const [output, setOutput] = useState<string | LongText>("");
  const [details, setDetails] = useState<unknown>(undefined);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const transformRef = useRef(transform);
  transformRef.current = transform;
  const backgroundRef = useRef(background);
  backgroundRef.current = background;

  // Options restored from a shared link may be missing keys added later.
  const values = useMemo(() => ({ ...defaults, ...state.options }), [defaults, state.options]);
  const debouncedValues = useMemo(() => ({ ...defaults, ...debounced.options }), [defaults, debounced.options]);
  const valuesRef = useRef(debouncedValues);
  valuesRef.current = debouncedValues;
  const valuesKey = JSON.stringify(debouncedValues);

  const input = long ? "" : debounced.input;
  useEffect(() => {
    const show = (result: BackgroundResult, problem: string | null) => {
      setOutput(result.output);
      setDetails(result.details);
      setError(problem);
      setWorking(false);
    };
    if (!long && input === "" && !runOnEmpty) {
      show({ output: "" }, null);
      return;
    }
    const stop = new AbortController();
    const run = async (): Promise<BackgroundResult> =>
      long && backgroundRef.current ? backgroundRef.current(long.blob, valuesRef.current, stop.signal) : { output: await transformRef.current(input, valuesRef.current) };
    if (long) {
      show({ output: "" }, null);
      setWorking(true);
    }
    run().then(
      (result) => !stop.signal.aborted && show(result, null),
      (err: unknown) => !stop.signal.aborted && show({ output: "" }, err instanceof Error ? err.message : String(err)),
    );
    return () => stop.abort();
  }, [long, input, valuesKey, runOnEmpty, nonce]);

  const setOption = (key: string, value: OptionValue) => setState((s) => ({ ...s, options: { ...s.options, [key]: value } }));

  const paste = async () => {
    try {
      setInput(await navigator.clipboard.readText());
    } catch {
      setFileError("Your browser blocked clipboard access. Paste with Ctrl+V instead.");
    }
  };

  /** A long text goes in without passing through the box, which would take seconds to lay it out. */
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!inBackground) return;
    const { value, selectionStart, selectionEnd } = e.currentTarget;
    const text = value.slice(0, selectionStart) + e.clipboardData.getData("text/plain") + value.slice(selectionEnd);
    if (!isLongText(text)) return;
    e.preventDefault();
    setInput(text);
  };

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    if (file.size > maxFileMB * 1024 * 1024) {
      setFileError(`That file is larger than ${maxFileMB} MB, which is too big to open here.`);
      return;
    }
    setInput(await readFileText(file));
  };

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      {shown.length > 0 ? (
        <div className="grid gap-x-5 gap-y-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label="Options">
          {shown.map((o) => {
            const value = values[o.key];
            if (o.type === "toggle") {
              return <Toggle key={o.key} label={o.label} hint={o.hint} checked={Boolean(value)} onCheckedChange={(v) => setOption(o.key, v)} />;
            }
            return (
              <Field key={o.key} label={o.label} hint={o.hint}>
                {(id) =>
                  o.type === "select" ? (
                    <Select id={id} value={String(value)} onChange={(e) => setOption(o.key, e.target.value)}>
                      {o.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  ) : o.type === "number" ? (
                    <Input
                      id={id}
                      type="number"
                      inputMode="numeric"
                      value={String(value)}
                      min={o.min}
                      max={o.max}
                      step={o.step}
                      onChange={(e) => setOption(o.key, e.target.value === "" ? o.default : Number(e.target.value))}
                    />
                  ) : (
                    <Input id={id} value={String(value)} placeholder={o.placeholder} onChange={(e) => setOption(o.key, e.target.value)} />
                  )
                }
              </Field>
            );
          })}
        </div>
      ) : null}

      <div className={cn("grid gap-5", !hideInput && "lg:grid-cols-2")}>
        {hideInput ? null : (
          <Panel
            title={inputLabel}
            actions={
              <>
                {sample ? (
                  <Button size="sm" variant="ghost" onClick={() => setInput(sample)}>
                    <Sparkles /> Sample
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={paste}>
                  <ClipboardPaste /> Paste
                </Button>
                {acceptFile ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
                      <FileUp /> Open file
                    </Button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept={acceptFile}
                      className="sr-only"
                      aria-label="Open a file"
                      tabIndex={-1}
                      onChange={(e) => {
                        void loadFile(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </>
                ) : null}
                <Button size="sm" variant="ghost" disabled={!state.input && !long} onClick={() => setInput("")}>
                  <Eraser /> Clear
                </Button>
              </>
            }
          >
            {long ? (
              <LongTextView aria-label={inputLabel} value={long} note="It is too long to edit here. The result is made from all of it." rows={rows} mono={inputMono} className="min-h-40" />
            ) : (
              <Textarea
                aria-label={inputLabel}
                value={state.input}
                onChange={(e) => setState((s) => ({ ...s, input: e.target.value }))}
                onPaste={onPaste}
                placeholder={inputPlaceholder}
                rows={rows}
                mono={inputMono}
                className="min-h-40"
              />
            )}
          </Panel>
        )}

        <Panel
          title={outputLabel}
          actions={
            <>
              {!hideInput ? (
                <Button size="sm" variant="ghost" disabled={!output} onClick={() => setInput(output)} title="Replace the input with this output">
                  <ArrowDownUp /> Use as input
                </Button>
              ) : null}
              {regenerate ? (
                <Button size="sm" variant="ghost" onClick={() => setNonce((n) => n + 1)}>
                  <RefreshCw /> Regenerate
                </Button>
              ) : null}
              <CopyButton text={typeof output === "string" ? output : output.blob} />
              <DownloadButton data={typeof output === "string" ? output : output.blob} filename={outputFilename} mime={outputMime} />
            </>
          }
        >
          <LongTextView aria-label={outputLabel} value={output} rows={rows} mono={outputMono} placeholder={working ? "Working on the whole text…" : "Result appears here"} className="min-h-40 bg-muted/40" />
        </Panel>
      </div>

      {inBackground ? <LiveRegion className="sr-only">{working ? "Working on the whole text." : long && output ? "The result is ready." : ""}</LiveRegion> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {fileError ? <Alert tone="warning">{fileError}</Alert> : null}

      {long && output === "" ? null : renderExtra?.({ input, output: typeof output === "string" ? output : "", long: long ? { input: long, output, details } : null, options: debouncedValues, setOption })}

      {shareable && shareUrl && !long ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Link2 aria-hidden className="size-3.5" />
          <span>Your input is saved in this page&rsquo;s link (after the #), which is never sent to a server.</span>
          <CopyButton text={shareUrl} label="Copy share link" copiedLabel="Link copied" variant="ghost" />
        </div>
      ) : null}
    </div>
  );
}
