"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Alert, Badge, Button, DownloadButton, Field, FileDropzone, Panel, Select, Toggle, cn, formatFileSize, useDebounced } from "@toolwright/ui";
import { checkOpenMemory, checkPhoneCanvas, FILE_LIMITS } from "@toolwright/core/file-limits";
import { searchImageUnderTarget } from "@toolwright/core/image-target-size";
import { BigFileQuestion, deviceHint, useBigFileGate } from "./big-file";
import { NumberField, num } from "./number-field";
import { fitWithin, loadImage, outputName, readPictureSize, renderImage, type LoadedImage, type OutputFormat } from "./image";
import { useResultsZip } from "./use-results-zip";
import { errorMessage } from "./format";
import { ContinueWithImage, ImageHandoffBanner, useImageHandoff } from "./image-handoff-ui";

export type WorkbenchMode = "compress" | "convert" | "resize" | "target";

type FormatChoice = "same" | OutputFormat;
type ResizeMode = "none" | "fit" | "percent" | "exact";

interface Settings {
  format: FormatChoice;
  quality: number;
  resize: ResizeMode;
  maxWidth: string;
  maxHeight: string;
  percent: string;
  width: string;
  height: string;
  lockAspect: boolean;
  background: string;
  fillTransparent: boolean;
  targetKB: string;
  allowDownscale: boolean;
}

const PRESETS: Record<WorkbenchMode, Partial<Settings>> = {
  compress: { format: "same", quality: 75, resize: "none" },
  convert: { format: "image/webp", quality: 90, resize: "none" },
  resize: { format: "same", quality: 90, resize: "fit", maxWidth: "1280", maxHeight: "" },
  target: { format: "image/webp", quality: 90, resize: "none", targetKB: "100", allowDownscale: true },
};

const DEFAULTS: Settings = {
  format: "same",
  quality: 80,
  resize: "none",
  maxWidth: "1920",
  maxHeight: "",
  percent: "50",
  width: "800",
  height: "",
  lockAspect: true,
  background: "#ffffff",
  fillTransparent: false,
  targetKB: "100",
  allowDownscale: true,
};

interface Result {
  id: string;
  name: string;
  originalName: string;
  originalSize: number;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  fellBack: boolean;
  /** Target mode: the original already fit, so it was handed back untouched. */
  keptOriginal?: boolean;
  /** Target mode: no encoding could reach the size target. */
  missedTarget?: boolean;
  /** Target mode: the quality the search settled on, 0–100. */
  searchQuality?: number;
  error?: undefined;
}

interface Failure {
  id: string;
  originalName: string;
  error: string;
}

/** Decoded, and drawn for saving, a picture is in memory twice, with four bytes for each pixel. */
const BYTES_PER_PIXEL = 8;

function resolveFormat(choice: FormatChoice, file: File): OutputFormat {
  if (choice !== "same") return choice;
  if (file.type === "image/jpeg" || file.type === "image/webp" || file.type === "image/png" || file.type === "image/avif") return file.type;
  return "image/png";
}

const FORMAT_LABELS: { value: FormatChoice; label: string }[] = [
  { value: "same", label: "Keep original format" },
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/png", label: "PNG" },
  { value: "image/webp", label: "WebP" },
  { value: "image/avif", label: "AVIF (if supported)" },
];

export interface ImageWorkbenchProps {
  mode: WorkbenchMode;
  /** Preselect an output format (used by /convert/[pair] pages). */
  initialFormat?: OutputFormat;
  /** File accept attribute for the dropzone. Defaults to "image/*". */
  accept?: string;
  /** Custom dropzone prompt. */
  dropLabel?: string;
  /** Custom dropzone hint. */
  dropHint?: string;
}

export function ImageWorkbench({ mode, initialFormat, accept, dropLabel, dropHint }: ImageWorkbenchProps) {
  const [settings, setSettings] = useState<Settings>({
    ...DEFAULTS,
    ...PRESETS[mode],
    ...(initialFormat ? { format: initialFormat } : {}),
  });
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<(Result | Failure)[]>([]);
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);
  const [phoneNote, setPhoneNote] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  const gate = useBigFileGate();
  /** Changes when all files are taken away, so that the ones still being looked at do not come back. */
  const round = useRef(0);
  /** Every way in goes through this. Looks at the start of each file, and asks before a very large picture is opened. */
  const offerFiles = async (incoming: File[], open: () => void) => {
    const { current } = round;
    gate.dismiss();
    setRejected(null);
    let pixels = 0;
    for (const file of incoming) {
      const size = await readPictureSize(file).catch(() => null);
      if (size) pixels = Math.max(pixels, size.width * size.height);
    }
    if (current !== round.current) return;
    const device = deviceHint();
    setPhoneNote((note) => checkPhoneCanvas(pixels, device).warn ?? note);
    const { warn } = mode === "target" || pixels > FILE_LIMITS.bigImage.maxPixels ? {} : checkOpenMemory(pixels * BYTES_PER_PIXEL, FILE_LIMITS.bigImage.warnPixels * BYTES_PER_PIXEL, device, "Opened and saved again, the largest picture");
    if (warn) gate.ask(warn, open);
    else open();
  };
  const clear = () => {
    round.current++;
    gate.dismiss();
    setPhoneNote(null);
    setFiles([]);
  };
  const handoff = useImageHandoff((incoming) => void offerFiles(incoming, () => setFiles(incoming)));
  const set = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  const debounced = useDebounced(settings, 350);

  useEffect(
    () => () => {
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    if (files.length === 0) {
      setResults([]);
      return;
    }
    setBusy(true);
    (async () => {
      const out: (Result | Failure)[] = [];
      for (const [index, file] of files.entries()) {
        const id = `${index}-${file.name}-${file.size}`;
        try {
          const image = await loadImage(file, mode === "target" ? "image" : "bigImage");
          try {
            const s = debounced;
            if (mode === "target") {
              const outcome = await processToTarget(image, file, s, out, id, urls.current);
              if (outcome) out.push(outcome);
            } else {
              out.push(await encodeOnce(image, file, s, id, mode, urls.current));
            }
          } finally {
            image.dispose();
          }
        } catch (err) {
          out.push({ id, originalName: file.name, error: errorMessage(err, "This image could not be processed.") });
        }
        if (cancelled) {
          // Nobody will see these, so their memory can go.
          const unused = new Set(out.flatMap((r) => ("url" in r ? [r.url] : [])));
          unused.forEach((u) => URL.revokeObjectURL(u));
          urls.current = urls.current.filter((u) => !unused.has(u));
          return;
        }
      }
      if (!cancelled) {
        setResults((previous) => {
          previous.forEach((r) => "url" in r && (URL.revokeObjectURL(r.url), (urls.current = urls.current.filter((u) => u !== r.url))));
          return out;
        });
        setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [files, debounced, mode]);

  const good = useMemo(() => results.filter((r): r is Result => "blob" in r), [results]);
  const totalBefore = good.reduce((n, r) => n + r.originalSize, 0);
  const totalAfter = good.reduce((n, r) => n + r.blob.size, 0);
  const lossy = settings.format === "same" || settings.format === "image/jpeg" || settings.format === "image/webp" || settings.format === "image/avif";
  const showPngNote = settings.format === "image/png" || (settings.format === "same" && files.some((f) => f.type === "image/png"));

  const { zip, problem: zipProblem } = useResultsZip(good);

  return (
    <div className="flex flex-col gap-5">
      <ImageHandoffBanner state={handoff} onClear={clear} />
      <FileDropzone
        accept={accept ?? "image/*"}
        multiple
        label={dropLabel ?? "Drop images here, or click to browse"}
        hint={dropHint ?? "JPG, PNG, WebP, GIF, BMP, AVIF and more. Images are processed on your device and never uploaded."}
        onReject={setRejected}
        onFiles={(added) => {
          handoff.dismiss();
          void offerFiles(added, () => setFiles((current) => [...current, ...added]));
        }}
      />
      <BigFileQuestion gate={gate} />
      {rejected ? <Alert tone="warning">{rejected}</Alert> : null}
      {phoneNote && files.length > 0 ? <Alert tone="warning">{phoneNote}</Alert> : null}
      {zipProblem ? <Alert tone="warning">{zipProblem}</Alert> : null}

      <div className="grid gap-5 rounded-xl border border-border bg-card p-4 md:grid-cols-2 lg:grid-cols-3">
        <Field label="Output format">
          {(id) => (
            <Select id={id} value={settings.format} onChange={(e) => set({ format: e.target.value as FormatChoice })}>
              {FORMAT_LABELS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {mode === "target" ? (
          <>
            <NumberField label="Target size" suffix="kB" value={settings.targetKB} onChange={(targetKB) => set({ targetKB })} min={1} />
            <Toggle label="Shrink the picture if needed" checked={settings.allowDownscale} onCheckedChange={(allowDownscale) => set({ allowDownscale })} hint="When no quality setting can reach the target, the picture is also made smaller." className="items-start" />
          </>
        ) : (
          <>
            <Field label={`Quality: ${settings.quality}%`} hint={lossy ? "Lower values make smaller files." : "PNG is lossless, so quality does not apply."}>
              {(id) => <input id={id} type="range" min={10} max={100} step={1} value={settings.quality} disabled={!lossy} onChange={(e) => set({ quality: Number(e.target.value) })} className="accent-primary disabled:opacity-40" />}
            </Field>

            <Field label="Resize">
              {(id) => (
                <Select id={id} value={settings.resize} onChange={(e) => set({ resize: e.target.value as ResizeMode })}>
                  <option value="none">Keep original size</option>
                  <option value="fit">Fit within a maximum size</option>
                  <option value="percent">Scale by percentage</option>
                  <option value="exact">Exact dimensions</option>
                </Select>
              )}
            </Field>
          </>
        )}

        {settings.resize === "fit" ? (
          <>
            <NumberField label="Max width" suffix="px" value={settings.maxWidth} onChange={(maxWidth) => set({ maxWidth })} min={1} />
            <NumberField label="Max height" suffix="px" value={settings.maxHeight} onChange={(maxHeight) => set({ maxHeight })} min={1} placeholder="No limit" />
          </>
        ) : null}
        {settings.resize === "percent" ? <NumberField label="Scale" suffix="%" value={settings.percent} onChange={(percent) => set({ percent })} min={1} max={500} /> : null}
        {settings.resize === "exact" ? (
          <>
            <NumberField label="Width" suffix="px" value={settings.width} onChange={(width) => set({ width })} min={1} />
            <NumberField label="Height" suffix="px" value={settings.height} onChange={(height) => set({ height })} min={1} placeholder={settings.lockAspect ? "Auto" : ""} />
            <Toggle label="Keep aspect ratio" checked={settings.lockAspect} onCheckedChange={(lockAspect) => set({ lockAspect })} />
          </>
        ) : null}

        <div className="flex items-center gap-3">
          <Toggle label="Fill transparency with color" checked={settings.fillTransparent} onCheckedChange={(fillTransparent) => set({ fillTransparent })} />
          <input type="color" aria-label="Background color" value={settings.background} onChange={(e) => set({ background: e.target.value })} className="size-10 shrink-0 cursor-pointer rounded border border-border bg-card p-0.5" />
        </div>
      </div>

      {showPngNote && (mode === "compress" || mode === "target") ? (
        <Alert tone="info">PNG files are lossless, so only resizing makes them smaller. To shrink them a lot, choose WebP or JPEG above.</Alert>
      ) : null}

      {files.length > 0 ? (
        <Panel
          title={busy ? "Processing…" : `${results.length} image${results.length === 1 ? "" : "s"}`}
          actions={
            <>
              {good.length > 1 && zip ? <DownloadButton data={zip} filename="images.zip" mime="application/zip" label="Download all (ZIP)" variant="primary" size="sm" /> : null}
              <Button size="sm" variant="ghost" onClick={() => (handoff.dismiss(), clear())}>
                Clear
              </Button>
            </>
          }
        >
          {busy ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Working on {files.length} image{files.length === 1 ? "" : "s"}…
            </p>
          ) : null}
          {good.length > 1 && !busy ? (
            <p className="text-sm text-muted-foreground">
              Total: {formatFileSize(totalBefore)} → <strong className="text-foreground">{formatFileSize(totalAfter)}</strong> ({totalBefore ? Math.round((1 - totalAfter / totalBefore) * 100) : 0}% {totalAfter <= totalBefore ? "smaller" : "larger"})
            </p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {results.map((r) =>
              "error" in r && r.error ? (
                <li key={r.id} className="border border-l-4 border-border border-l-danger bg-card px-3.5 py-2.5 text-sm">
                  <strong>{r.originalName}</strong>: {r.error}
                </li>
              ) : (
                <ResultItem key={r.id} r={r as Result} />
              ),
            )}
          </ul>
          {!busy && good.length > 0 ? (
            <ContinueWithImage items={good.map((r) => ({ name: r.name, blob: r.blob, mime: r.blob.type }))} />
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}

function ResultItem({ r }: { r: Result }) {
  const saved = r.originalSize ? Math.round((1 - r.blob.size / r.originalSize) * 100) : 0;
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={r.url} alt={`Preview of ${r.name}`} className="checker size-16 shrink-0 border border-border object-contain" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={r.name}>
          {r.name}
        </p>
        <p className="text-xs text-muted-foreground">
          {r.originalWidth}×{r.originalHeight}
          {r.width !== r.originalWidth || r.height !== r.originalHeight ? ` → ${r.width}×${r.height}` : ""} · {formatFileSize(r.originalSize)} → <span className="text-foreground">{formatFileSize(r.blob.size)}</span>
          {r.searchQuality !== undefined ? ` · quality ${r.searchQuality}%` : ""}
        </p>
        {r.keptOriginal ? <p className="text-xs text-muted-foreground">{r.missedTarget ? "Nothing could be encoded under the target, so the original was kept." : "Already under the target, so the original was kept and is not re-encoded."}</p> : null}
        {!r.keptOriginal && r.missedTarget ? <p className="text-xs text-warning">This is the smallest this tool could encode; a smaller format such as WebP may reach the target.</p> : null}
        {r.fellBack ? <p className="text-xs text-warning">Your browser cannot encode this format, so a PNG was saved instead.</p> : null}
      </div>
      <Badge tone={saved > 0 ? "success" : saved < 0 ? "danger" : "neutral"} className={cn("tabular-nums")}>
        {saved > 0 ? `−${saved}%` : saved < 0 ? `+${-saved}%` : "same"}
      </Badge>
      <DownloadButton data={r.blob} filename={r.name} mime={r.blob.type} label="Download" variant="outline" size="sm" />
    </li>
  );
}

/** The old single-pass encode used by the compress, convert and resize modes. */
async function encodeOnce(image: LoadedImage, file: File, s: Settings, id: string, mode: WorkbenchMode, urls: string[]): Promise<Result> {
  let target = { width: image.width, height: image.height };
  if (s.resize === "fit") target = fitWithin(image.width, image.height, { maxWidth: num(s.maxWidth) || undefined, maxHeight: num(s.maxHeight) || undefined, noUpscale: true });
  else if (s.resize === "percent") {
    const p = Math.max(1, Math.min(500, num(s.percent) || 100)) / 100;
    target = { width: image.width * p, height: image.height * p };
  } else if (s.resize === "exact") {
    const w = num(s.width);
    const h = num(s.height);
    const ratio = image.width / image.height;
    if (s.lockAspect) target = Number.isFinite(w) && w > 0 ? { width: w, height: w / ratio } : Number.isFinite(h) && h > 0 ? { width: h * ratio, height: h } : target;
    else target = { width: Number.isFinite(w) && w > 0 ? w : image.width, height: Number.isFinite(h) && h > 0 ? h : image.height };
  }
  const type = resolveFormat(s.format, file);
  const rendered = await renderImage(image, {
    width: target.width,
    height: target.height,
    type,
    quality: s.quality / 100,
    background: type === "image/jpeg" || s.fillTransparent ? s.background : null,
  });
  const url = URL.createObjectURL(rendered.blob);
  urls.push(url);
  return {
    id,
    name: outputName(file.name, rendered.blob.type || type, mode === "resize" ? `-${rendered.width}x${rendered.height}` : mode === "compress" ? "-compressed" : ""),
    originalName: file.name,
    originalSize: file.size,
    blob: rendered.blob,
    url,
    width: rendered.width,
    height: rendered.height,
    originalWidth: image.width,
    originalHeight: image.height,
    fellBack: rendered.fellBack,
  };
}

/**
 * The target-size encode: the original already fit it is handed back as it is, otherwise the search in
 * core finds the size and quality to use and one final encode produces the file.
 */
async function processToTarget(image: LoadedImage, file: File, s: Settings, out: (Result | Failure)[], id: string, urls: string[]): Promise<Result | null> {
  const bytes = Math.round((num(s.targetKB) || 0) * 1000);
  if (bytes <= 0) {
    out.push({ id, originalName: file.name, error: "Choose a target size of at least 1 kB." });
    return null;
  }
  if (file.size <= bytes) {
    // Small enough as it is: keep the original file untouched instead of re-encoding it for nothing.
    const url = URL.createObjectURL(file);
    urls.push(url);
    return {
      id,
      name: file.name,
      originalName: file.name,
      originalSize: file.size,
      blob: file,
      url,
      width: image.width,
      height: image.height,
      originalWidth: image.width,
      originalHeight: image.height,
      fellBack: false,
      keptOriginal: true,
    };
  }
  const type = resolveFormat(s.format, file);
  const background = type === "image/jpeg" || s.fillTransparent ? s.background : null;
  const search = await searchImageUnderTarget(
    bytes,
    { width: image.width, height: image.height },
    (width, height, quality) => renderImage(image, { width, height, type, quality, background }).then((r) => ({ size: r.blob.size })),
    { maxRounds: s.allowDownscale ? 4 : 0 },
  );
  const best = search.best;
  if (!best) throw new Error("The image could not be encoded in this browser.");
  const keepOriginal = (): Result => {
    // Never offer a bigger file: when every attempt came out larger than the original, hand the original back.
    const url = URL.createObjectURL(file);
    urls.push(url);
    return {
      id,
      name: file.name,
      originalName: file.name,
      originalSize: file.size,
      blob: file,
      url,
      width: image.width,
      height: image.height,
      originalWidth: image.width,
      originalHeight: image.height,
      fellBack: false,
      keptOriginal: true,
      missedTarget: true,
    };
  };
  if (!search.hit) {
    if (best.size >= file.size) return keepOriginal();
    const kept = await renderImage(image, { width: best.width, height: best.height, type, quality: best.quality, background });
    const smallestUrl = URL.createObjectURL(kept.blob);
    urls.push(smallestUrl);
    return {
      id,
      name: outputName(file.name, kept.blob.type || type, "-smallest"),
      originalName: file.name,
      originalSize: file.size,
      blob: kept.blob,
      url: smallestUrl,
      width: kept.width,
      height: kept.height,
      originalWidth: image.width,
      originalHeight: image.height,
      fellBack: kept.fellBack,
      searchQuality: Math.round(best.quality * 100),
      missedTarget: true,
    };
  }
  const rendered = await renderImage(image, { width: best.width, height: best.height, type, quality: best.quality, background });
  const url = URL.createObjectURL(rendered.blob);
  urls.push(url);
  return {
    id,
    name: outputName(file.name, rendered.blob.type || type, "-under-limit"),
    originalName: file.name,
    originalSize: file.size,
    blob: rendered.blob,
    url,
    width: rendered.width,
    height: rendered.height,
    originalWidth: image.width,
    originalHeight: image.height,
    fellBack: rendered.fellBack,
    searchQuality: Math.round(best.quality * 100),
  };
}

