"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { RotateCcw, RotateCw, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { Alert, Button, Field, FileDropzone, Panel, SegmentedControl, Select, Toggle, baseName, cn } from "@toolwright/ui";
import { moveRect, normalizeTurn, NO_TURN, turnedSize, type Rect, type Size, type Turn } from "@toolwright/core/image-crop";
import {
  customSize,
  formatLength,
  frameForHead,
  growFrame,
  insidePhoto,
  measure,
  mmToPixels,
  movePoint,
  PHOTO_SIZES,
  sheetLayout,
  SHEETS,
  type Marks,
  type PhotoSize,
  type Sheet,
  type SheetLayout,
} from "@toolwright/core/passport-photo";
import { errorMessage } from "../../shared/format";
import { loadImage, type LoadedImage } from "../../shared/image";
import { drawTurned } from "../../shared/image-crop-render";
import { ImageHandoffBanner, useImageHandoff } from "../../shared/image-handoff-ui";
import { JobError, ResultCard, RunButton, useJob } from "../../shared/job-ui";
import { NumberField, num } from "../../shared/number-field";
import { savePhoto, saveSheetJpeg, type PhotoFormat } from "../../shared/passport-photo-render";

type Dpi = "300" | "600";
type MarkName = keyof Marks;

interface Saved {
  data: Uint8Array;
  name: string;
  mime: string;
  note: string;
}

const MARK_LABELS: Record<MarkName, string> = { top: "Top of the head", eyes: "Eyes", chin: "Chin" };
const pct = (n: number, of: number) => `${(n / of) * 100}%`;
const readOn = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Where heads usually are in a photo of somebody's head and shoulders. The visitor moves the lines from there. */
const firstMarks = (picture: Size): Marks => ({ top: Math.round(picture.height * 0.2), eyes: Math.round(picture.height * 0.38), chin: Math.round(picture.height * 0.58) });

export default function Tool() {
  const [file, setFile] = useState<File | null>(null);
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const [sizeId, setSizeId] = useState("uk");
  const [own, setOwn] = useState<{ width: string; height: string; unit: "mm" | "in" }>({ width: "35", height: "45", unit: "mm" });
  // While a number is being typed, the last size that made sense stays in use.
  const [custom, setCustom] = useState(customSize(35, 45, "mm") as PhotoSize);
  const typed = customSize(num(own.width), num(own.height), own.unit);
  const size: PhotoSize = sizeId === "custom" ? custom : PHOTO_SIZES.find((s) => s.id === sizeId)!;

  const [turn, setTurn] = useState<Turn>(NO_TURN);
  const [marks, setMarks] = useState<Marks>({ top: 0, eyes: 1, chin: 2 });
  const [frame, setFrame] = useState<Rect>({ x: 0, y: 0, width: 1, height: 1 });
  /** Where the visitor put the middle of the frame. Taken from the frame itself, its rounding would add up while a line is dragged. */
  const [centerX, setCenterX] = useState(0);

  const [dpi, setDpi] = useState<Dpi>("300");
  const [format, setFormat] = useState<PhotoFormat>("image/jpeg");
  const [limited, setLimited] = useState(false);
  const [limit, setLimit] = useState("240");
  const [sheetId, setSheetId] = useState<Sheet["id"]>("10x15");
  const [wanted, setWanted] = useState("");
  const one = useJob<Saved>();
  const many = useJob<Saved>();
  const handoff = useImageHandoff((files) => void open(files[0]));

  const photo: Size = image ?? { width: 1, height: 1 };
  const picture = turnedSize(photo, turn);
  const ratio = size.width / size.height;
  const count = num(wanted);
  const layout = useMemo(() => sheetLayout(size, SHEETS.find((s) => s.id === sheetId)!, Number.isFinite(count) ? count : Infinity), [size, sheetId, count]);
  const dots = Number(dpi);

  const { reset: resetOne } = one;
  const { reset: resetMany } = many;
  useEffect(() => resetOne(), [image, turn, frame, size, dpi, format, limited, limit, resetOne]);
  useEffect(() => resetMany(), [image, turn, frame, size, dpi, layout, resetMany]);
  useEffect(() => () => image?.dispose(), [image]);

  async function open(next: File | undefined) {
    if (!next) return;
    setProblem(null);
    setOpening(true);
    try {
      const loaded = await loadImage(next);
      const start = firstMarks(loaded);
      setImage(loaded);
      setFile(next);
      setTurn(NO_TURN);
      setMarks(start);
      setCenterX(loaded.width / 2);
      setFrame(frameForHead(size, start, loaded.width / 2, loaded));
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setOpening(false);
    }
  }

  const fit = (next: { size?: PhotoSize; marks?: Marks; picture?: Size; centerX?: number } = {}) => setFrame(frameForHead(next.size ?? size, next.marks ?? marks, next.centerX ?? centerX, next.picture ?? picture));
  const placeFrame = (next: Rect) => {
    setFrame(next);
    if (next.width === frame.width) setCenterX(next.x + next.width / 2);
  };
  const chooseSize = (id: string) => {
    setSizeId(id);
    fit({ size: PHOTO_SIZES.find((s) => s.id === id) ?? custom });
  };
  const changeOwn = (change: Partial<typeof own>) => {
    const next = { ...own, ...change };
    setOwn(next);
    const made = customSize(num(next.width), num(next.height), next.unit);
    if (typeof made === "string") return;
    setCustom(made);
    fit({ size: made });
  };
  /** Keeps the lines on the same spot of the face when the photo is turned. */
  const changeTurn = (change: { angle?: number; by?: -1 | 1 }) => {
    const next = normalizeTurn({ ...turn, quarters: (turn.quarters + (change.by ?? 0)) as Turn["quarters"], angle: change.angle ?? turn.angle });
    const bounds = turnedSize(photo, next);
    const at = (y: number) => movePoint(photo, turn, next, { x: centerX, y });
    const upright = next.quarters === turn.quarters;
    const nextMarks = upright ? { top: at(marks.top).y, eyes: at(marks.eyes).y, chin: at(marks.chin).y } : firstMarks(bounds);
    setTurn(next);
    setMarks(nextMarks);
    const middle = upright ? at((marks.top + marks.chin) / 2).x : bounds.width / 2;
    setCenterX(middle);
    fit({ marks: nextMarks, picture: bounds, centerX: middle });
  };
  const moveMark = (name: MarkName, y: number) => {
    const least = Math.max(4, picture.height * 0.01);
    const next = { ...marks };
    if (name === "top") next.top = Math.min(Math.max(0, y), marks.chin - 2 * least);
    if (name === "chin") next.chin = Math.max(Math.min(picture.height, y), marks.top + 2 * least);
    // Without an eye line on the photo, the eyes stay halfway.
    next.eyes = size.eyes ? Math.min(next.chin - least, Math.max(next.top + least, name === "eyes" ? y : marks.eyes)) : (next.top + next.chin) / 2;
    setMarks(next);
    fit({ marks: next });
  };

  const measures = image ? measure(size, marks, frame) : [];
  const outside = image !== null && !insidePhoto(frame, photo, turn);
  const photoDpi = Math.floor(frame.height / (size.height / 25.4));
  const badSize = sizeId === "custom" && typeof typed === "string";
  const maxBytes = limited && format === "image/jpeg" ? num(limit) * 1000 : null;
  const badLimit = maxBytes !== null && !(maxBytes >= 1000);
  const name = baseName(file?.name ?? "photo");
  const blocked = !image || outside || badSize;
  const label = `${formatLength(size.width, size.inches)} × ${formatLength(size.height, size.inches)}`;

  const savePicture = () =>
    one.run(async () => {
      const saved = await savePhoto(image!, turn, frame, size, dots, format, maxBytes);
      return { data: saved.data, mime: format, name: `${name}-${size.id === "custom" ? "photo" : size.id}.${format === "image/png" ? "png" : "jpg"}`, note: `${label}, ${saved.width} × ${saved.height} px at ${dpi} dpi` };
    });
  const saveSheet = (kind: "pdf" | "jpeg") =>
    many.run(async () => {
      const note = `${layout!.photos.length} ${layout!.photos.length === 1 ? "photo" : "photos"} of ${label}`;
      if (kind === "jpeg") {
        const saved = await saveSheetJpeg(image!, turn, frame, size, layout!, dots);
        return { data: saved.data, mime: "image/jpeg", name: `${name}-sheet.jpg`, note };
      }
      const [{ sheetToPdf }, saved] = await Promise.all([import("@toolwright/core/passport-sheet-pdf"), savePhoto(image!, turn, frame, size, dots, "image/jpeg", null)]);
      return { data: await sheetToPdf(saved.data, size, layout!), mime: "application/pdf", name: `${name}-sheet.pdf`, note };
    });

  return (
    <div className="flex flex-col gap-6">
      <ImageHandoffBanner state={handoff} />
      <Alert>The office that receives the photo decides whether it is accepted. This tool only crops, turns and scales: it does not check the light, the background or the expression, and it changes nothing in the face.</Alert>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Size">
          {(id) => (
            <Select id={id} value={sizeId} onChange={(e) => chooseSize(e.target.value)}>
              {PHOTO_SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="custom">Custom size</option>
            </Select>
          )}
        </Field>
        {sizeId === "custom" ? (
          <div className="flex flex-wrap items-end gap-2">
            <NumberField className="w-24" label="Width" value={own.width} min={0} onChange={(width) => changeOwn({ width })} />
            <NumberField className="w-24" label="Height" value={own.height} min={0} onChange={(height) => changeOwn({ height })} />
            <SegmentedControl<"mm" | "in">
              label="Unit"
              value={own.unit}
              onValueChange={(unit) => changeOwn({ unit })}
              options={[
                { value: "mm", label: "mm" },
                { value: "in", label: "inches" },
              ]}
            />
          </div>
        ) : (
          <SizeFacts size={size} label={label} />
        )}
      </div>
      {badSize ? <Alert tone="warning">{typed as string}</Alert> : null}
      {problem ? <Alert tone="error">{problem}</Alert> : null}

      {!image ? (
        <FileDropzone
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          label={opening ? "Opening…" : "Drop a photo here, or click to browse"}
          hint="JPG, PNG or WebP. The photo stays in this tab and is never uploaded."
          disabled={opening}
          onReject={setProblem}
          onFiles={(files) => (handoff.dismiss(), void open(files[0]))}
        />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <div className="flex min-w-0 flex-col gap-3">
              <Surface image={image} turn={turn} picture={picture} frame={frame} marks={marks} size={size} onFrame={placeFrame} onMark={moveMark} ratio={ratio} />
              <p id="frame-help" className="text-xs text-muted-foreground">
                {size.head ? "Drag the lines to the top of the head and the chin: the frame follows. Then drag the frame to center the face. " : "Drag the frame to the part you want. "}
                With the keyboard, focus a line or the frame and use the arrow keys (10 pixels, Alt for 1, Ctrl for 50). Shift with the arrows changes the size of the frame.
              </p>
            </div>

            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => changeTurn({ by: -1 })}>
                  <RotateCcw aria-hidden /> Turn left
                </Button>
                <Button variant="outline" size="sm" onClick={() => changeTurn({ by: 1 })}>
                  <RotateCw aria-hidden /> Turn right
                </Button>
                <Button variant="outline" size="icon" className="size-8" aria-label="Make the frame smaller" onClick={() => setFrame(growFrame(frame, -frame.height * 0.04, ratio, picture))}>
                  <ZoomIn />
                </Button>
                <Button variant="outline" size="icon" className="size-8" aria-label="Make the frame larger" onClick={() => setFrame(growFrame(frame, frame.height * 0.04, ratio, picture))}>
                  <ZoomOut />
                </Button>
              </div>
              <Field label={`Straighten (${turn.angle > 0 ? "+" : ""}${turn.angle}°)`}>
                {(id) => <input id={id} type="range" min={-15} max={15} step={0.5} value={turn.angle} onChange={(e) => changeTurn({ angle: Number(e.target.value) })} className="w-full accent-primary" />}
              </Field>
              {measures.length > 0 ? (
                <section aria-label="Measurements" className="border border-border bg-card p-3">
                  <p className="label-plate">Between your lines, on the print</p>
                  <dl className="mt-2 flex flex-col gap-2">
                    {measures.map((m) => (
                      <div key={m.label} className="text-sm">
                        <dt className="text-muted-foreground">{m.label}</dt>
                        <dd>
                          <strong className="font-mono tabular-nums">{formatLength(m.value, size.inches)}</strong>, the page asks for {m.asked}
                          {m.ok === null ? "" : m.ok ? <span className="text-success"> (fits)</span> : <span className="font-medium text-destructive"> (does not fit)</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => fit()}>
                    Fit the frame to the lines
                  </Button>
                </section>
              ) : null}
              {measures.some((m) => m.ok === false) && frame.height >= Math.min(picture.height, Math.floor(picture.width / ratio)) - 1 ? (
                <Alert tone="warning">The frame is as large as the photo allows. Use a photo with more space around the head. The tool does not add background.</Alert>
              ) : null}
              {outside ? <Alert tone="warning">A corner of the frame is outside the tilted photo, so it would be empty. Make the frame smaller, move it, or straighten less.</Alert> : null}
              <p className="text-sm text-muted-foreground">
                The frame holds {frame.width} × {frame.height} pixels of your photo. That is {photoDpi} dpi at this size.
                {photoDpi < dots ? ` Saving at ${dpi} dpi enlarges it, which adds no detail. A photo taken from closer or with more pixels prints sharper.` : ""}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => {
                  handoff.dismiss();
                  setImage(null);
                  setFile(null);
                }}
              >
                <Trash2 aria-hidden /> Choose another photo
              </Button>
            </div>
          </div>

          <Panel title="Resolution">
            <SegmentedControl<Dpi>
              label="Resolution"
              value={dpi}
              onValueChange={setDpi}
              options={[
                { value: "300", label: "300 dpi" },
                { value: "600", label: "600 dpi" },
              ]}
            />
            <p className="text-sm text-muted-foreground">It is written into the file, so a print shop sees the real size.</p>
            {size.dpi && size.dpi > dots ? <Alert tone="warning">The official page asks for at least {size.dpi} dpi. Choose 600.</Alert> : null}
          </Panel>

          <Panel title="One photo">
            <p className="text-sm">
              {label}, {mmToPixels(size.width, dots)} × {mmToPixels(size.height, dots)} px
            </p>
            <SegmentedControl<PhotoFormat>
              label="Format"
              value={format}
              onValueChange={setFormat}
              options={[
                { value: "image/jpeg", label: "JPEG" },
                { value: "image/png", label: "PNG" },
              ]}
            />
            {format === "image/jpeg" ? (
              <>
                <Toggle label="Keep the file under a size" hint="For online forms with a limit. The quality goes down, the number of pixels stays." checked={limited} onCheckedChange={setLimited} />
                {limited ? <NumberField className="max-w-40" label="Largest file" suffix="kB" value={limit} min={1} onChange={setLimit} /> : null}
              </>
            ) : null}
            <RunButton busy={one.busy} disabled={blocked || badLimit} onClick={() => void savePicture()}>
              Make the photo
            </RunButton>
            <JobError error={one.error} />
            {one.result ? <ResultCard data={one.result.data} filename={one.result.name} mime={one.result.mime} note={one.result.note} /> : null}
          </Panel>

          <Panel title="Sheet to print">
            <SegmentedControl<Sheet["id"]> label="Paper" value={sheetId} onValueChange={setSheetId} options={SHEETS.map((s) => ({ value: s.id, label: s.name }))} />
            <NumberField className="max-w-40" label="Number of photos" hint="Empty: as many as fit" value={wanted} min={1} step={1} onChange={setWanted} />
            {layout ? (
              <>
                <SheetPreview layout={layout} photo={size} />
                <p className="text-sm" role="status">
                  {layout.photos.length} {layout.photos.length === 1 ? "photo" : "photos"} of {label} with cutting marks.
                </p>
              </>
            ) : (
              <Alert tone="warning">This photo is too large for the paper. Choose a larger paper.</Alert>
            )}
            <p className="text-sm text-muted-foreground">Print it at 100% or “actual size”. “Fit to page” changes the size of the photos. Measure one with a ruler before you cut.</p>
            <div className="flex flex-wrap gap-3">
              <RunButton busy={many.busy} disabled={blocked || !layout} onClick={() => void saveSheet("pdf")}>
                Make a PDF
              </RunButton>
              <Button variant="outline" size="lg" disabled={many.busy || blocked || !layout} onClick={() => void saveSheet("jpeg")}>
                Make a JPEG
              </Button>
            </div>
            <JobError error={many.error} />
            {many.result ? <ResultCard data={many.result.data} filename={many.result.name} mime={many.result.mime} note={many.result.note} /> : null}
          </Panel>
        </>
      )}
    </div>
  );
}

function SizeFacts({ size, label }: { size: PhotoSize; label: string }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p>
        <strong>{label}</strong> (width × height)
      </p>
      <p>
        <a className="font-medium text-primary underline" href={size.source} target="_blank" rel="noopener noreferrer">
          Official page
        </a>
        , read on {readOn(size.read)}. Rules change, so check it before you print.
      </p>
      {size.notes.map((note) => (
        <p key={note} className="text-muted-foreground">
          {note}
        </p>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------- */
/* The photo with the frame and the lines                                                           */
/* ----------------------------------------------------------------------------------------------- */

interface SurfaceProps {
  image: LoadedImage;
  turn: Turn;
  picture: Size;
  frame: Rect;
  marks: Marks;
  size: PhotoSize;
  ratio: number;
  onFrame: (frame: Rect) => void;
  onMark: (name: MarkName, y: number) => void;
}

function Surface({ image, turn, picture, frame, marks, size, ratio, onFrame, onMark }: SurfaceProps) {
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ what: "frame" | "corner" | MarkName; x: number; y: number; frame: Rect; mark: number } | null>(null);
  useEffect(() => {
    if (canvas.current) drawTurned(canvas.current, image, turn, 1400);
  }, [image, turn]);

  const begin = (what: "frame" | "corner" | MarkName) => (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    surface.current!.setPointerCapture(e.pointerId);
    drag.current = { what, x: e.clientX, y: e.clientY, frame, mark: what === "frame" || what === "corner" ? 0 : marks[what] };
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const perPixel = picture.width / surface.current!.getBoundingClientRect().width;
    const [dx, dy] = [(e.clientX - d.x) * perPixel, (e.clientY - d.y) * perPixel];
    if (d.what === "frame") onFrame(moveRect(d.frame, dx, dy, picture));
    else if (d.what === "corner") onFrame(growFrame(d.frame, Math.max(dy, dx / ratio) * 2, ratio, picture));
    else onMark(d.what, d.mark + dy);
  };
  const onEnd = () => {
    drag.current = null;
  };
  const step = (e: KeyboardEvent) => (e.altKey ? 1 : e.ctrlKey || e.metaKey ? 50 : 10);
  const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const onFrameKey = (e: KeyboardEvent) => {
    const way = arrows[e.key];
    if (!way) return;
    e.preventDefault();
    const by = step(e);
    onFrame(e.shiftKey ? growFrame(frame, (way[0] + way[1]) * by, ratio, picture) : moveRect(frame, way[0] * by, way[1] * by, picture));
  };

  const shown: MarkName[] = size.head ? (size.eyes ? ["top", "eyes", "chin"] : ["top", "chin"]) : [];
  const shade = "pointer-events-none absolute bg-foreground/55";
  return (
    <div
      ref={surface}
      data-testid="passport-surface"
      className="relative mx-auto block w-full touch-none select-none overflow-hidden border border-foreground bg-muted"
      style={{ aspectRatio: `${picture.width} / ${picture.height}`, maxWidth: `min(${picture.width}px, calc(70vh * ${picture.width / picture.height}))` }}
      onPointerMove={onMove}
      onPointerUp={onEnd}
      onPointerCancel={onEnd}
    >
      <canvas ref={canvas} role="img" aria-label="Your photo" className="pointer-events-none absolute inset-0 size-full" />
      <div aria-hidden className={cn(shade, "inset-x-0 top-0")} style={{ height: pct(frame.y, picture.height) }} />
      <div aria-hidden className={cn(shade, "inset-x-0 bottom-0")} style={{ height: pct(picture.height - frame.y - frame.height, picture.height) }} />
      <div aria-hidden className={cn(shade, "left-0")} style={{ top: pct(frame.y, picture.height), height: pct(frame.height, picture.height), width: pct(frame.x, picture.width) }} />
      <div aria-hidden className={cn(shade, "right-0")} style={{ top: pct(frame.y, picture.height), height: pct(frame.height, picture.height), width: pct(picture.width - frame.x - frame.width, picture.width) }} />
      <div
        role="group"
        aria-label="Frame"
        aria-describedby="frame-help"
        tabIndex={0}
        onKeyDown={onFrameKey}
        onPointerDown={begin("frame")}
        className="absolute cursor-move border-2 border-card outline outline-1 outline-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
        style={{ left: pct(frame.x, picture.width), top: pct(frame.y, picture.height), width: pct(frame.width, picture.width), height: pct(frame.height, picture.height) }}
      >
        <span aria-hidden className="absolute inset-y-0 left-1/2 border-l border-dashed border-card" />
        <span aria-hidden onPointerDown={begin("corner")} className="absolute left-full top-full grid size-10 -translate-x-3/4 -translate-y-3/4 cursor-nwse-resize place-items-center">
          <span className="size-4 border border-foreground bg-card" />
        </span>
      </div>
      {shown.map((name) => (
        <div
          key={name}
          role="slider"
          tabIndex={0}
          aria-label={MARK_LABELS[name]}
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={picture.height}
          aria-valuenow={Math.round(marks[name])}
          aria-valuetext={`${Math.round(marks[name]).toLocaleString("en-US")} pixels from the top of the photo`}
          onPointerDown={begin(name)}
          onKeyDown={(e) => {
            const way = arrows[e.key];
            if (!way || way[1] === 0) return;
            e.preventDefault();
            onMark(name, marks[name] + way[1] * step(e));
          }}
          className="group absolute inset-x-0 z-10 h-7 -translate-y-1/2 cursor-ns-resize focus-visible:outline-none"
          style={{ top: pct(marks[name], picture.height) }}
        >
          <span aria-hidden className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 border-y border-foreground bg-marker" />
          <span className="absolute left-0 top-1/2 -translate-y-1/2 border border-foreground bg-card px-1.5 py-0.5 text-xs font-medium group-focus-visible:outline-3 group-focus-visible:outline-ring">{MARK_LABELS[name]}</span>
        </div>
      ))}
    </div>
  );
}

function SheetPreview({ layout, photo }: { layout: SheetLayout; photo: Size }) {
  return (
    <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={`Sheet of ${Math.round(layout.width)} × ${Math.round(layout.height)} mm with ${layout.photos.length} photos`} className="max-h-72 w-full max-w-xs self-start border border-border bg-background" preserveAspectRatio="xMidYMid meet">
      {layout.photos.map(({ x, y }) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width={photo.width} height={photo.height} className="fill-muted" />
          <circle cx={x + photo.width / 2} cy={y + photo.height * 0.42} r={Math.min(photo.width, photo.height) * 0.24} className="fill-muted-foreground" />
          <path d={`M${x + photo.width * 0.12} ${y + photo.height}a${photo.width * 0.38} ${photo.height * 0.24} 0 0 1 ${photo.width * 0.76} 0Z`} className="fill-muted-foreground" />
        </g>
      ))}
      {layout.marks.map((m) => (
        <line key={`${m.x1}-${m.y1}-${m.x2}-${m.y2}`} {...m} className="stroke-foreground" strokeWidth={0.4} />
      ))}
    </svg>
  );
}
