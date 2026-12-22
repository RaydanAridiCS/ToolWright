"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Plus, ScanText, Trash2, Undo2 } from "lucide-react";
import { Alert, Button, Field, FileDropzone, FileListItem, Input, LiveRegion, Panel, SegmentedControl, Select, Toggle, baseName, cn } from "@toolwright/ui";
import { coverPixels, coverShare, drawnBox, HIDE_LIMITS, linesToCover, otherSizes, type Cover, type CoverStyle, type TextLine } from "@toolwright/core/hide-part-of-image";
import { moveRect, resizeRect, type Handle, type Rect, type Size } from "@toolwright/core/image-crop";
import { OCR_LANGUAGES, OCR_LIMITS, type OcrLanguage } from "@toolwright/core/ocr";
import { errorMessage } from "../../shared/format";
import { blobToBytes, loadImage, renderImage, type LoadedImage } from "../../shared/image";
import { drawCovered, renderCovered } from "../../shared/image-cover-render";
import { ContinueWithImage, ImageHandoffBanner, useImageHandoff } from "../../shared/image-handoff-ui";
import { JobError, ResultCard, RunButton, RunProgress, useJob } from "../../shared/job-ui";
import { NumberField, num } from "../../shared/number-field";
import type { OcrProgress } from "../../shared/ocr-client";
import { createZip } from "../../shared/zip";

type Format = "image/png" | "image/jpeg";

interface Picture extends Size {
  id: number;
  file: File;
}

interface UiCover extends Cover {
  id: number;
  /** Set when the cover came from a line of text that was found. */
  line?: number;
}

type Drag =
  | { kind: "draw"; from: Point; to: Point }
  | { kind: "move" | Handle; id: number; from: Point; box: Rect; before: UiCover[] };

interface Point {
  x: number;
  y: number;
}

interface Output {
  data: Uint8Array;
  name: string;
  mime: string;
  note: string;
  pictures: { name: string; blob: Blob }[];
}

const CORNERS: { id: Handle; className: string; cursor: string }[] = [
  { id: "nw", className: "left-0 top-0", cursor: "nwse-resize" },
  { id: "ne", className: "left-full top-0", cursor: "nesw-resize" },
  { id: "se", className: "left-full top-full", cursor: "nwse-resize" },
  { id: "sw", className: "left-0 top-full", cursor: "nesw-resize" },
];
const PREVIEW_SIDE = 1400;
const pct = (n: number, of: number) => `${(n / of) * 100}%`;

export default function Tool() {
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [shown, setShown] = useState(0);
  const [covers, setCovers] = useState<UiCover[]>([]);
  const [past, setPast] = useState<UiCover[][]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [style, setStyle] = useState<CoverStyle>("solid");
  const [colour, setColour] = useState("#000000");
  const [format, setFormat] = useState<Format>("image/png");
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const nextId = useRef(1);
  const job = useJob<Output>();
  const { reset } = job;
  const handoff = useImageHandoff((files) => void add(files));

  const picture = pictures[Math.min(shown, pictures.length - 1)];
  const size: Size = picture ?? { width: 1, height: 1 };

  // A result belongs to exactly these covers and pictures.
  useEffect(() => reset(), [covers, colour, format, pictures, reset]);

  // Only the picture on screen is kept decoded, because a decoded photo takes far more memory than its file.
  const file = picture?.file;
  useEffect(() => {
    if (!file) return setImage(null);
    let gone = false;
    let loaded: LoadedImage | null = null;
    loadImage(file).then(
      (next) => {
        if (gone) return next.dispose();
        loaded = next;
        setImage(next);
      },
      (err) => !gone && setProblem(errorMessage(err)),
    );
    return () => {
      gone = true;
      setImage(null);
      loaded?.dispose();
    };
  }, [file]);

  async function add(files: File[]) {
    setProblem(null);
    setOpening(true);
    const room = HIDE_LIMITS.maxFiles - pictures.length;
    const problems = files.length > room ? [`Up to ${HIDE_LIMITS.maxFiles} pictures can be open at once, so ${files.length - room} were left out.`] : [];
    const opened: Picture[] = [];
    for (const next of files.slice(0, room)) {
      try {
        const loaded = await loadImage(next);
        opened.push({ id: nextId.current++, file: next, width: loaded.width, height: loaded.height });
        loaded.dispose();
      } catch (err) {
        problems.push(`${next.name}: ${errorMessage(err, "this picture could not be opened.")}`);
      }
    }
    if (pictures.length === 0 && opened[0]) setFormat(opened[0].file.type === "image/jpeg" ? "image/jpeg" : "image/png");
    setPictures((current) => [...current, ...opened]);
    if (problems.length > 0) setProblem(problems.join(" "));
    setOpening(false);
  }

  function remove(id: number) {
    handoff.dismiss();
    const left = pictures.filter((p) => p.id !== id);
    setPictures(left);
    setShown((current) => Math.max(0, Math.min(current, left.length - 1)));
    if (left.length === 0) {
      setCovers([]);
      setPast([]);
      setSelected(null);
      setProblem(null);
    }
  }

  /* ---------------------------------- changing covers, with undo ---------------------------------- */

  const remember = useCallback((before: UiCover[]) => setPast((steps) => [...steps.slice(-99), before]), []);
  const change = (next: UiCover[]) => {
    remember(covers);
    setCovers(next);
  };
  const undo = () => {
    const before = past.at(-1);
    if (!before) return;
    setPast(past.slice(0, -1));
    setCovers(before);
    if (!before.some((c) => c.id === selected)) setSelected(null);
  };
  const addCover = (box: Rect) => {
    if (covers.length >= HIDE_LIMITS.maxCovers) return setProblem(`At most ${HIDE_LIMITS.maxCovers} covers fit on a picture. Use fewer, larger ones.`);
    const id = nextId.current++;
    change([...covers, { id, style, ...coverShare(box, size) }]);
    setSelected(id);
  };
  const current = covers.find((c) => c.id === selected);
  const box = current ? coverPixels(current, size) : null;
  const place = (id: number, next: Rect) => covers.map((c) => (c.id === id ? { ...c, ...coverShare(next, size) } : c));
  const removeCover = (id: number) => {
    change(covers.filter((c) => c.id !== id));
    if (selected === id) setSelected(null);
  };
  const chooseStyle = (next: CoverStyle) => {
    setStyle(next);
    if (current) change(covers.map((c) => (c.id === current.id ? { ...c, style: next } : c)));
  };

  /* ---------------------------------- saving ---------------------------------- */

  const save = () =>
    job.run(async () => {
      const done: { name: string; blob: Blob }[] = [];
      for (const p of pictures) {
        const loaded = p === picture && image ? image : await loadImage(p.file);
        try {
          done.push({ name: `${baseName(p.file.name)}-covered.${format === "image/png" ? "png" : "jpg"}`, blob: await renderCovered(loaded, covers, colour, format) });
        } finally {
          if (loaded !== image) loaded.dispose();
        }
      }
      const note = `${covers.length} ${covers.length === 1 ? "cover" : "covers"}`;
      if (done.length === 1) return { data: await blobToBytes(done[0]!.blob), name: done[0]!.name, mime: format, note, pictures: done };
      const entries = await Promise.all(done.map(async (d) => ({ name: d.name, data: await blobToBytes(d.blob) })));
      return { data: createZip(entries), name: "covered-images.zip", mime: "application/zip", note: `${done.length} pictures, ${note} on each`, pictures: done };
    });

  const drop = (
    <FileDropzone
      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
      multiple
      label={opening ? "Opening…" : pictures.length ? "Add more pictures for the same covers" : "Drop a picture here, or click to browse"}
      hint="JPG, PNG or WebP. Your pictures are processed in this tab and never uploaded."
      disabled={opening}
      onReject={setProblem}
      onFiles={(files) => (handoff.dismiss(), void add(files))}
    />
  );

  if (!picture) {
    return (
      <div className="flex flex-col gap-4">
        <ImageHandoffBanner state={handoff} />
        {drop}
        {problem ? <Alert tone="error">{problem}</Alert> : null}
      </div>
    );
  }

  const others = otherSizes(pictures, picture);
  return (
    <div className="flex flex-col gap-6">
      <ImageHandoffBanner state={handoff} />
      {problem ? <Alert tone="error">{problem}</Alert> : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-3">
          {pictures.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" disabled={shown === 0} onClick={() => setShown(shown - 1)}>
                Previous picture
              </Button>
              <p className="text-sm" aria-live="polite">
                Picture {shown + 1} of {pictures.length}
              </p>
              <Button variant="outline" size="sm" disabled={shown >= pictures.length - 1} onClick={() => setShown(shown + 1)}>
                Next picture
              </Button>
            </div>
          ) : null}
          <Surface
            image={image}
            size={size}
            covers={covers}
            colour={colour}
            selected={selected}
            onSelect={setSelected}
            onDraw={addCover}
            onPlace={(id, next) => setCovers(place(id, next))}
            onPlaced={remember}
            onRemove={removeCover}
            onUndo={undo}
          />
          <p id="cover-help" className="text-xs text-muted-foreground">
            Drag across the picture to cover a part. Drag a cover to move it, and its corners to resize it. With a cover focused, the arrow keys move it by 10 pixels (Alt for 1, Ctrl for 50), Shift with the arrows resizes it, and Delete removes it.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => addCover({ x: size.width * 0.3, y: size.height * 0.4, width: size.width * 0.4, height: size.height * 0.2 })}>
              <Plus aria-hidden /> Add cover
            </Button>
            <Button variant="outline" size="sm" disabled={past.length === 0} onClick={undo}>
              <Undo2 aria-hidden /> Undo
            </Button>
            <Button variant="outline" size="sm" disabled={covers.length === 0} onClick={() => (change([]), setSelected(null))}>
              Remove all
            </Button>
          </div>

          <SegmentedControl<CoverStyle>
            label={current ? "Selected cover" : "New covers"}
            value={current?.style ?? style}
            onValueChange={chooseStyle}
            options={[
              { value: "solid", label: "Solid color" },
              { value: "pixelate", label: "Large pixels" },
            ]}
          />
          {(current?.style ?? style) === "pixelate" ? (
            <Alert tone="warning">Large pixels suit faces and backgrounds. For text and numbers use a solid color, because letters can sometimes be worked out from their pixels.</Alert>
          ) : (
            <Field label="Color of solid covers">{(id) => <Input id={id} type="color" value={colour} onChange={(e) => setColour(e.target.value)} className="w-20 p-1" />}</Field>
          )}

          {current && box ? (
            <div className="flex flex-col gap-2 border border-border bg-card p-3" role="group" aria-label="Position and size of the selected cover">
              <p className="label-plate">Selected cover</p>
              <div className="grid grid-cols-2 gap-2">
                {(["x", "y", "width", "height"] as const).map((key) => (
                  <PixelField
                    key={`${current.id}-${key}`}
                    label={{ x: "From left", y: "From top", width: "Width", height: "Height" }[key]}
                    value={box[key]}
                    min={key === "x" || key === "y" ? 0 : 1}
                    // A typed size never moves the cover: it ends at the edge of the picture.
                    max={{ x: size.width - box.width, y: size.height - box.height, width: size.width - box.x, height: size.height - box.y }[key]}
                    onStart={() => remember(covers)}
                    onValue={(value) => setCovers(place(current.id, { ...box, [key]: value }))}
                  />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                The picture is {size.width} × {size.height} px.
              </p>
              <Button variant="outline" size="sm" className="self-start" onClick={() => removeCover(current.id)}>
                <Trash2 aria-hidden /> Remove this cover
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{covers.length === 0 ? "Nothing is covered yet." : `${covers.length} ${covers.length === 1 ? "cover" : "covers"}. Choose one to move or resize it.`}</p>
          )}
        </div>
      </div>

      <TextFinder
        key={picture.id}
        file={picture.file}
        image={image}
        covered={covers}
        onChange={(lines, on) => {
          const without = covers.filter((c) => c.line === undefined || !lines.some((l) => l.id === c.line));
          change(on ? [...without, ...lines.slice(0, HIDE_LIMITS.maxCovers - without.length).map((l) => ({ id: nextId.current++, line: l.id, style: "solid" as const, ...l.box }))] : without);
          setSelected(null);
        }}
        newId={() => nextId.current++}
      />

      <Panel title="Pictures">
        <ul className="flex flex-col gap-2">
          {pictures.map((p) => (
            <FileListItem key={p.id} name={p.file.name} size={p.file.size} detail={`${p.width} × ${p.height} px`} onRemove={() => remove(p.id)} />
          ))}
        </ul>
        {others.length > 0 ? (
          <Alert tone="warning">
            {others.length === 1 ? `${others[0]!.file.name} has another size` : `${others.length} pictures have another size`}, so the covers are placed at the same share of the width and height there. Go through the pictures and check each one.
          </Alert>
        ) : null}
        {drop}
      </Panel>

      <Panel title="Save">
        <SegmentedControl<Format>
          label="Format"
          value={format}
          onValueChange={setFormat}
          options={[
            { value: "image/png", label: "PNG" },
            { value: "image/jpeg", label: "JPEG" },
          ]}
        />
        <p className="text-sm text-muted-foreground">The covered pixels are replaced in the saved file, and the camera, place and time data of the original are left out. Text inside the file name stays, so rename the file if it says too much.</p>
        <RunButton busy={job.busy} disabled={covers.length === 0} onClick={() => void save()}>
          {pictures.length === 1 ? "Cover and save" : `Cover and save ${pictures.length} pictures`}
        </RunButton>
        <JobError error={job.error} />
        {job.result ? (
          <>
            <ResultCard data={job.result.data} filename={job.result.name} mime={job.result.mime} note={job.result.note} />
            <ContinueWithImage items={job.result.pictures.map((p) => ({ ...p, mime: format }))} />
          </>
        ) : null}
      </Panel>
    </div>
  );
}

/** Keeps what is being typed until the field is left, so it can be emptied first. One visit to the field is one undo step. */
function PixelField({ label, value, min, max, onStart, onValue }: { label: string; value: number; min: number; max: number; onStart: () => void; onValue: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div onBlur={() => setTyped(null)}>
      <NumberField
        label={label}
        suffix="px"
        value={typed ?? String(value)}
        min={min}
        max={max}
        step={1}
        onChange={(text) => {
          if (typed === null) onStart();
          setTyped(text);
          if (Number.isFinite(num(text))) onValue(Math.min(max, Math.max(min, Math.round(num(text)))));
        }}
      />
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------- */
/* The picture with its covers                                                                      */
/* ----------------------------------------------------------------------------------------------- */

function Surface({
  image,
  size,
  covers,
  colour,
  selected,
  onSelect,
  onDraw,
  onPlace,
  onPlaced,
  onRemove,
  onUndo,
}: {
  image: LoadedImage | null;
  size: Size;
  covers: UiCover[];
  colour: string;
  selected: number | null;
  onSelect: (id: number | null) => void;
  onDraw: (box: Rect) => void;
  onPlace: (id: number, box: Rect) => void;
  /** After a move: the covers as they were before it, for undo. */
  onPlaced: (before: UiCover[]) => void;
  onRemove: (id: number) => void;
  onUndo: () => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<Rect | null>(null);

  // What is on screen is drawn by the same code as the saved file, only smaller.
  useEffect(() => {
    if (image && canvas.current) drawCovered(canvas.current, image, covers, colour, { maxSide: PREVIEW_SIDE });
  }, [image, covers, colour]);

  const point = (e: ReactPointerEvent): Point => {
    const r = surface.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * size.width, y: ((e.clientY - r.top) / r.height) * size.height };
  };
  const capture = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return false;
    e.stopPropagation();
    surface.current!.setPointerCapture(e.pointerId);
    return true;
  };
  const beginMove = (e: ReactPointerEvent, cover: UiCover, kind: "move" | Handle) => {
    if (!capture(e)) return;
    onSelect(cover.id);
    drag.current = { kind, id: cover.id, from: point(e), box: coverPixels(cover, size), before: covers };
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const to = point(e);
    if (d.kind === "draw") {
      d.to = to;
      return setDraft(drawnBox(d.from, to, size));
    }
    const [dx, dy] = [to.x - d.from.x, to.y - d.from.y];
    onPlace(d.id, d.kind === "move" ? moveRect(d.box, dx, dy, size) : resizeRect(d.box, d.kind, dx, dy, size, null, HIDE_LIMITS.minDraw));
  };
  const onEnd = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setDraft(null);
    if (!d) return;
    if (d.kind === "draw") {
      const box = e.type === "pointerup" ? drawnBox(d.from, d.to, size) : null;
      if (box) onDraw(box);
      else onSelect(null);
    } else if (covers !== d.before) onPlaced(d.before);
  };
  const onKey = (e: KeyboardEvent, cover: UiCover) => {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      surface.current?.focus();
      return onRemove(cover.id);
    }
    const step = e.altKey ? 1 : e.ctrlKey || e.metaKey ? 50 : 10;
    const by: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = by[e.key];
    if (!delta) return;
    e.preventDefault();
    const box = coverPixels(cover, size);
    onPlaced(covers);
    onPlace(cover.id, e.shiftKey ? resizeRect(box, "se", delta[0], delta[1], size, null, 1) : moveRect(box, delta[0], delta[1], size));
  };

  return (
    <div
      ref={surface}
      role="group"
      aria-label="Picture with covers"
      aria-describedby="cover-help"
      tabIndex={-1}
      data-testid="cover-surface"
      className="relative mx-auto block w-full cursor-crosshair touch-none select-none overflow-hidden border border-foreground bg-muted focus-visible:outline-3 focus-visible:outline-ring"
      // Never taller than 70% of the window, so a tall screenshot can be worked on without scrolling.
      style={{ aspectRatio: `${size.width} / ${size.height}`, maxWidth: `min(${size.width}px, calc(70vh * ${size.width / size.height}))` }}
      onPointerDown={(e) => {
        if (!image || !capture(e)) return;
        const from = point(e);
        drag.current = { kind: "draw", from, to: from };
      }}
      onPointerMove={onMove}
      onPointerUp={onEnd}
      onPointerCancel={onEnd}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
          e.preventDefault();
          onUndo();
        }
      }}
    >
      <canvas ref={canvas} role="img" aria-label="The picture as it will be saved" className={cn("pointer-events-none absolute inset-0 size-full", !image && "invisible")} />
      {!image ? <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted-foreground">Opening picture…</span> : null}
      {covers.map((c, i) => {
        const b = coverPixels(c, size);
        const on = c.id === selected;
        return (
          <button
            key={c.id}
            type="button"
            aria-label={`Cover ${i + 1}`}
            aria-pressed={on}
            onPointerDown={(e) => beginMove(e, c, "move")}
            onFocus={() => onSelect(c.id)}
            onKeyDown={(e) => onKey(e, c)}
            className={cn("absolute cursor-move bg-transparent p-0 outline outline-1 outline-card focus-visible:outline-3 focus-visible:outline-ring", on && "z-10 outline-2 outline-ring")}
            style={{ left: pct(b.x, size.width), top: pct(b.y, size.height), width: pct(b.width, size.width), height: pct(b.height, size.height) }}
          >
            {on
              ? CORNERS.map((h) => (
                  <span key={h.id} aria-hidden onPointerDown={(e) => beginMove(e, c, h.id)} className={cn("absolute grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center", h.className)} style={{ cursor: h.cursor }}>
                    <span className="size-3.5 border border-foreground bg-card" />
                  </span>
                ))
              : null}
          </button>
        );
      })}
      {draft ? (
        <div aria-hidden className="pointer-events-none absolute border border-dashed border-foreground bg-foreground/40" style={{ left: pct(draft.x, size.width), top: pct(draft.y, size.height), width: pct(draft.width, size.width), height: pct(draft.height, size.height) }} />
      ) : null}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------- */
/* Find text                                                                                        */
/* ----------------------------------------------------------------------------------------------- */

interface FoundLine extends TextLine {
  id: number;
}

function TextFinder({ file, image, covered, onChange, newId }: { file: File; image: LoadedImage | null; covered: UiCover[]; onChange: (lines: FoundLine[], on: boolean) => void; newId: () => number }) {
  const [language, setLanguage] = useState<OcrLanguage>("eng");
  const [lines, setLines] = useState<FoundLine[] | null>(null);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  async function find() {
    if (!image) return;
    const run = new AbortController();
    running.current = run;
    setError(null);
    setLines(null);
    setProgress({ label: "Starting", percent: 0 });
    try {
      // Read from an upright copy that is not too large. The places are kept as shares, so the scale does not matter.
      const scale = Math.min(1, Math.sqrt(OCR_LIMITS.maxImagePixels / 2 / (image.width * image.height)));
      const copy = await renderImage(image, { width: image.width * scale, height: image.height * scale, type: "image/png", background: "#ffffff" });
      // Loaded on request: it can also read PDFs, which needs a large library.
      const { recognizeDocument } = await import("../../shared/ocr-client");
      const result = await recognizeDocument(new File([copy.blob], file.name, { type: "image/png" }), language, false, run.signal, setProgress, { layout: true });
      setLines(linesToCover(result.layouts[0] ?? [], copy).map((line) => ({ ...line, id: newId() })));
    } catch (err) {
      if (!run.signal.aborted) setError(errorMessage(err, "The text could not be read."));
    } finally {
      if (running.current === run) setProgress(null);
    }
  }

  const isCovered = (line: FoundLine) => covered.some((c) => c.line === line.id);
  return (
    <Panel title="Find text to cover">
      <p className="text-sm text-muted-foreground">Optional. Text recognition runs on your device and lists the lines it finds. It can miss some, so look over the picture yourself too. There is no automatic search for faces.</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Language of the text">
          {(id) => (
            <Select id={id} value={language} disabled={progress !== null} onChange={(e) => setLanguage(e.target.value as OcrLanguage)}>
              {OCR_LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button variant="outline" size="md" disabled={!image || progress !== null} onClick={() => void find()}>
          <ScanText aria-hidden /> Find text
        </Button>
        {progress ? (
          <Button variant="ghost" size="md" onClick={() => running.current?.abort()}>
            Cancel
          </Button>
        ) : null}
      </div>
      {progress ? <RunProgress label={progress.label} done={progress.percent} total={100} /> : null}
      <JobError error={error} />
      {lines?.length === 0 ? <LiveRegion as="p" role="status" className="text-sm">No text was found. Draw the covers by hand.</LiveRegion> : null}
      {lines && lines.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <LiveRegion as="p" role="status" className="text-sm">
              {lines.length} {lines.length === 1 ? "line" : "lines"} found. Turn on the ones to cover.
            </LiveRegion>
            <Button variant="outline" size="sm" onClick={() => onChange(lines, true)}>
              Cover all
            </Button>
          </div>
          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto border border-border bg-card p-3" aria-label="Lines of text" tabIndex={0}>
            {lines.map((line) => (
              <li key={line.id} className="break-words">
                <Toggle label={line.text} checked={isCovered(line)} onCheckedChange={(on) => onChange([line], on)} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Panel>
  );
}
