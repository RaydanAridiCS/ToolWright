"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, GripVertical, Trash2 } from "lucide-react";
import { Alert, Button, Field, FileDropzone, Input, Panel, SegmentedControl, Toggle, cn, formatFileSize } from "@toolwright/ui";
import { COMBINE_LIMITS, findOverlap, fits, planCombined, planWithin, type Align, type CombineOptions, type CombinePlan, type Layout, type Overlap, type Part } from "@toolwright/core/combine-images";
import { moveInList, useDragReorder } from "../../shared/drag-reorder";
import { errorMessage } from "../../shared/format";
import { blobToBytes, FORMAT_EXTENSIONS } from "../../shared/image";
import { CanvasTooLargeError, drawPreview, drawSeam, openPicture, readRows, renderCombined, type OpenedPicture } from "../../shared/image-combine-render";
import { ContinueWithImage, ImageHandoffBanner, useImageHandoff } from "../../shared/image-handoff-ui";
import { JobError, ResultCard, RunButton, useJob } from "../../shared/job-ui";
import { NumberField, num } from "../../shared/number-field";

type Format = "image/png" | "image/jpeg" | "image/webp";

interface Picture extends OpenedPicture {
  id: number;
  file: File;
}

/** What was found between two neighbours. A text says why there is nothing to remove. */
type Found = Overlap | string;

const ALIGN_LABELS: Record<Layout, Record<Align, string>> = {
  row: { start: "Top", center: "Middle", end: "Bottom" },
  column: { start: "Left", center: "Middle", end: "Right" },
  grid: { start: "Top left", center: "Middle", end: "Bottom right" },
};
const QUALITY = 0.92;
const px = (width: number, height: number) => `${width.toLocaleString("en-US")} × ${height.toLocaleString("en-US")} px`;
const pairKey = (a: Picture, b: Picture) => `${a.id}-${b.id}`;

export default function Tool() {
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [layout, setLayout] = useState<Layout>("row");
  const [columns, setColumns] = useState("2");
  const [match, setMatch] = useState(true);
  const [enlarge, setEnlarge] = useState(false);
  const [gap, setGap] = useState("0");
  const [align, setAlign] = useState<Align>("center");
  const [colour, setColour] = useState("#ffffff");
  const [clear, setClear] = useState(false);
  const [format, setFormat] = useState<Format>("image/png");
  const [smaller, setSmaller] = useState(false);
  const [maxPixels, setMaxPixels] = useState<number>(COMBINE_LIMITS.maxPixels);
  const [found, setFound] = useState<Record<string, Found>>({});
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const nextId = useRef(1);
  const job = useJob<{ data: Uint8Array; blob: Blob; name: string; note: string }>();
  const { reset } = job;
  const handoff = useImageHandoff((files) => void add(files));

  const options: CombineOptions = useMemo(() => {
    const [c, g] = [num(columns), num(gap)];
    return { layout, columns: Number.isFinite(c) ? c : 2, match, enlarge, gap: Number.isFinite(g) ? g : 0, align };
  }, [layout, columns, match, enlarge, gap, align]);

  /** The pictures without the parts that are removed between neighbours, which only makes sense one below the other. */
  const parts: Part[] = useMemo(
    () =>
      pictures.map((p, i) => {
        const cut = (a?: Picture, b?: Picture) => {
          const key = a && b && layout === "column" ? pairKey(a, b) : "";
          const overlap = removed.has(key) ? found[key] : undefined;
          return typeof overlap === "object" ? overlap : undefined;
        };
        return { width: p.width, height: p.height, cutTop: cut(pictures[i - 1], p)?.cutTop, cutBottom: cut(p, pictures[i + 1])?.cutBottom };
      }),
    [pictures, layout, removed, found],
  );

  const limits = useMemo(() => ({ maxSide: format === "image/webp" ? COMBINE_LIMITS.maxSideWebp : COMBINE_LIMITS.maxSide, maxPixels }), [format, maxPixels]);
  const full = useMemo(() => planCombined(parts, options), [parts, options]);
  const tooLarge = pictures.length > 0 && !fits(full, limits);
  const [plan, planError] = useMemo((): [CombinePlan | null, string | null] => {
    try {
      return [planWithin(parts, options, limits), null];
    } catch (err) {
      return [null, errorMessage(err)];
    }
  }, [parts, options, limits]);

  const background = clear && format !== "image/jpeg" ? null : colour;
  // A result belongs to exactly these pictures and settings.
  useEffect(() => reset(), [parts, options, background, format, reset]);

  async function add(files: File[]) {
    setProblem(null);
    setOpening(true);
    const room = COMBINE_LIMITS.maxFiles - pictures.length;
    const problems = files.length > room ? [`Up to ${COMBINE_LIMITS.maxFiles} pictures can be combined, so ${files.length - room} were left out.`] : [];
    const opened: Picture[] = [];
    for (const file of files.slice(0, room)) {
      try {
        opened.push({ id: nextId.current++, file, ...(await openPicture(file)) });
      } catch (err) {
        problems.push(`${file.name}: ${errorMessage(err, "this picture could not be opened.")}`);
      }
    }
    if (pictures.length === 0 && opened.length > 0) setFormat(opened.every((p) => p.file.type === "image/jpeg") ? "image/jpeg" : "image/png");
    setPictures((current) => [...current, ...opened]);
    if (problems.length > 0) setProblem(problems.join(" "));
    setOpening(false);
  }

  const searchable = layout === "column" && pictures.length > 1;
  async function search() {
    setSearching(true);
    setProblem(null);
    const next: Record<string, Found> = {};
    try {
      let above = await readRows(pictures[0]!.file);
      for (let i = 1; i < pictures.length; i++) {
        const [a, b] = [pictures[i - 1]!, pictures[i]!];
        const below = await readRows(b.file);
        next[pairKey(a, b)] = a.width !== b.width ? "They have different widths, so they were not compared." : (findOverlap(above, below) ?? "No common part was found.");
        above = below;
        await new Promise((resolve) => setTimeout(resolve)); // lets the page answer between two pictures
      }
      setFound((current) => ({ ...current, ...next }));
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setSearching(false);
    }
  }

  const save = () =>
    job.run(async () => {
      try {
        const blob = await renderCombined(pictures.map((p) => p.file), plan!, background, format, QUALITY);
        return { blob, data: await blobToBytes(blob), name: `combined.${FORMAT_EXTENSIONS[format]}`, note: px(plan!.width, plan!.height) };
      } catch (err) {
        // The sizes above are what most browsers can draw. This one cannot, so offer half as many pixels.
        if (err instanceof CanvasTooLargeError) {
          setMaxPixels(Math.floor((plan!.width * plan!.height) / 2));
          setSmaller(false);
        }
        throw err;
      }
    });

  const drop = (
    <FileDropzone
      accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif"
      multiple
      label={opening ? "Opening…" : pictures.length ? "Add more pictures" : "Drop pictures here, or click to browse"}
      hint="JPG, PNG, WebP, GIF, BMP or AVIF. Your pictures are processed in this tab and never uploaded."
      disabled={opening}
      onReject={setProblem}
      onFiles={(files) => (handoff.dismiss(), void add(files))}
    />
  );
  const messages = (
    <>
      <ImageHandoffBanner state={handoff} />
      {problem ? <Alert tone="error">{problem}</Alert> : null}
    </>
  );

  if (pictures.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {messages}
        {drop}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {messages}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-3">
          <Preview plan={plan} pictures={pictures} background={background} />
          <p className="text-sm" role="status">
            {plan ? (
              <>
                Final size: <strong className="font-mono tabular-nums">{px(plan.width, plan.height)}</strong>
              </>
            ) : (
              planError
            )}
          </p>
          {tooLarge && plan ? (
            <Alert tone="warning">
              <div className="flex flex-col items-start gap-2">
                <p>
                  At full size the result would be {px(full.width, full.height)}.{" "}
                  {maxPixels < COMBINE_LIMITS.maxPixels
                    ? "This device cannot draw a picture that large."
                    : `Some browsers cannot draw that, so this tool stops at ${limits.maxSide.toLocaleString("en-US")} px a side and ${maxPixels / 1_000_000} million pixels in all.`}
                </p>
                {smaller ? (
                  <p>Everything is made smaller by the same amount.</p>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => setSmaller(true)}>
                    Make it {px(plan.width, plan.height)} instead
                  </Button>
                )}
              </div>
            </Alert>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <SegmentedControl<Layout>
            label="Layout"
            value={layout}
            onValueChange={setLayout}
            options={[
              { value: "row", label: "Side by side" },
              { value: "column", label: "One below the other" },
              { value: "grid", label: "Grid" },
            ]}
          />
          {layout === "grid" ? <NumberField label="Pictures per row" value={columns} min={1} max={COMBINE_LIMITS.maxColumns} step={1} onChange={setColumns} /> : null}
          <Toggle label={layout === "row" ? "Give all the same height" : "Give all the same width"} checked={match} onCheckedChange={setMatch} />
          {match ? <Toggle label="Enlarge small pictures" hint="Off: all are made as small as the smallest one. On: all are made as large as the largest one, which can look soft." checked={enlarge} onCheckedChange={setEnlarge} /> : null}
          <NumberField label="Space between" suffix="px" value={gap} min={0} max={COMBINE_LIMITS.maxGap} step={1} onChange={setGap} />
          {!match || layout === "grid" ? (
            <SegmentedControl<Align> label="Line up" value={align} onValueChange={setAlign} options={(["start", "center", "end"] as const).map((value) => ({ value, label: ALIGN_LABELS[layout][value] }))} />
          ) : null}
          {background !== null ? <Field label="Background color">{(id) => <Input id={id} type="color" value={colour} onChange={(e) => setColour(e.target.value)} className="h-9 w-20 p-1" />}</Field> : null}
          {format !== "image/jpeg" ? <Toggle label="Transparent background" checked={clear} onCheckedChange={setClear} /> : null}
        </div>
      </div>

      <Panel title="Pictures, in order">
        <Order
          pictures={pictures}
          onMove={(from, to) => setPictures(moveInList(pictures, from, to))}
          onRemove={(id) => {
            handoff.dismiss();
            setPictures(pictures.filter((p) => p.id !== id));
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={pictures.length < 2} onClick={() => setPictures([...pictures].sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true, sensitivity: "base" })))}>
            <ArrowUpDown aria-hidden /> Sort by name
          </Button>
          <Button variant="outline" size="sm" onClick={() => (setPictures([]), setProblem(null), handoff.dismiss())}>
            Remove all
          </Button>
        </div>
        {drop}
      </Panel>

      {searchable ? (
        <Panel title="Screenshots of one long page">
          <p className="text-sm text-muted-foreground">Finds what two neighbors both show, so that a chat or a page you scrolled through becomes one picture. Bars that stay at the top or bottom of the screen are left out between the pictures.</p>
          <Button variant="outline" size="md" className="self-start" disabled={searching} onClick={() => void search()}>
            {searching ? "Comparing…" : "Find repeated parts"}
          </Button>
          <ul className="flex flex-col gap-4" aria-label="Repeated parts">
            {pictures.slice(1).map((below, i) => {
              const above = pictures[i]!;
              const key = pairKey(above, below);
              const result = found[key];
              if (result === undefined) return null;
              const title = `Pictures ${i + 1} and ${i + 2}`;
              if (typeof result === "string")
                return (
                  <li key={key} className="text-sm">
                    {title}: {result}
                  </li>
                );
              return (
                <li key={key} className="flex flex-col gap-2 border border-border bg-card p-3">
                  <Toggle
                    label={`${title}: remove ${result.shared.toLocaleString("en-US")} repeated rows of pixels`}
                    checked={removed.has(key)}
                    onCheckedChange={(on) => {
                      const next = new Set(removed);
                      if (on) next.add(key);
                      else next.delete(key);
                      setRemoved(next);
                    }}
                  />
                  <Seam above={above} below={below} overlap={result} title={title} />
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}

      <Panel title="Save">
        <SegmentedControl<Format>
          label="Format"
          value={format}
          onValueChange={setFormat}
          options={[
            { value: "image/png", label: "PNG" },
            { value: "image/jpeg", label: "JPEG" },
            { value: "image/webp", label: "WebP" },
          ]}
        />
        <p className="text-sm text-muted-foreground">{format === "image/png" ? "PNG keeps every pixel, which suits screenshots and text." : "Saved at 92% quality, which suits photos."} Camera, place and time data of the originals are left out.</p>
        {pictures.length < 2 ? <p className="text-sm">Add at least one more picture.</p> : null}
        {tooLarge && !smaller && plan ? <p className="text-sm">The result is too large at full size. Choose the smaller size above first.</p> : null}
        <RunButton busy={job.busy} disabled={pictures.length < 2 || !plan || opening || (tooLarge && !smaller)} onClick={() => void save()}>
          Combine {pictures.length} pictures
        </RunButton>
        <JobError error={job.error} />
        {job.result ? (
          <>
            <ResultCard data={job.result.data} filename={job.result.name} mime={format} note={job.result.note} />
            <ContinueWithImage items={[{ name: job.result.name, mime: format, blob: job.result.blob }]} />
          </>
        ) : null}
      </Panel>
    </div>
  );
}

function Preview({ plan, pictures, background }: { plan: CombinePlan | null; pictures: Picture[]; background: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (plan && canvas.current) drawPreview(canvas.current, plan, pictures, background);
  }, [plan, pictures, background]);
  return (
    <div className="max-h-[70vh] overflow-auto border border-border bg-muted p-3" role="group" aria-label="Preview" tabIndex={0}>
      <canvas ref={canvas} role="img" aria-label={`Preview of ${pictures.length} pictures combined`} className="mx-auto block h-auto max-w-full border border-border" />
    </div>
  );
}

function Seam({ above, below, overlap, title }: { above: Picture; below: Picture; overlap: Overlap; title: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) drawSeam(canvas.current, above, overlap.cutBottom, below, overlap.cutTop, Math.round(Math.min(above.width * 0.3, 400)));
  }, [above, below, overlap]);
  return (
    <figure className="flex flex-col gap-1">
      <canvas ref={canvas} role="img" aria-label={`${title}: how they join`} className="block h-auto w-full max-w-md border border-border" />
      <figcaption className="text-xs text-muted-foreground">How they join. The cut is halfway down.</figcaption>
    </figure>
  );
}

function Order({ pictures, onMove, onRemove }: { pictures: Picture[]; onMove: (from: number, to: number) => void; onRemove: (id: number) => void }) {
  const drag = useDragReorder(onMove);
  return (
    <ol aria-label="Pictures to combine" className="flex flex-col gap-2">
      {pictures.map((p, i) => (
        <li key={p.id} {...drag.itemProps(i)} className={cn("flex items-center gap-2 border border-border bg-card p-2", drag.dragging === i && "opacity-60", drag.over === i && drag.dragging !== i && "border-foreground")}>
          <GripVertical aria-hidden className="size-4 shrink-0 cursor-grab text-muted-foreground" />
          <span className="w-6 shrink-0 text-right font-mono text-sm tabular-nums">{i + 1}</span>
          <Mini thumb={p.thumb} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{p.file.name}</p>
            <p className="text-xs text-muted-foreground">
              {px(p.width, p.height)} · {formatFileSize(p.file.size)}
            </p>
          </div>
          <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${p.file.name} earlier`} disabled={i === 0} onClick={() => onMove(i, i - 1)}>
            <ArrowUp />
          </Button>
          <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${p.file.name} later`} disabled={i === pictures.length - 1} onClick={() => onMove(i, i + 1)}>
            <ArrowDown />
          </Button>
          <Button variant="ghost" size="icon" className="size-8" aria-label={`Remove ${p.file.name}`} onClick={() => onRemove(p.id)}>
            <Trash2 />
          </Button>
        </li>
      ))}
    </ol>
  );
}

function Mini({ thumb }: { thumb: HTMLCanvasElement }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const scale = Math.min(el.width / thumb.width, el.height / thumb.height);
    const [w, h] = [thumb.width * scale, thumb.height * scale];
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.drawImage(thumb, (el.width - w) / 2, (el.height - h) / 2, w, h);
  }, [thumb]);
  return <canvas ref={canvas} aria-hidden width={96} height={96} className="size-12 shrink-0 border border-border bg-muted max-[420px]:hidden" />;
}
