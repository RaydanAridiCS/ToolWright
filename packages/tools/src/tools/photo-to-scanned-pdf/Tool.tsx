"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowDown, ArrowUp, RotateCcw, RotateCw, ScanText, Trash2 } from "lucide-react";
import { Alert, Button, FileDropzone, Panel, SegmentedControl, Toggle, cn } from "@toolwright/ui";
import { MAX_SCAN_PIXELS, moveCorner, scanSize, startCorners, turnPage, type Look, type Paper, type Point, type Quad } from "@toolwright/core/page-scan";
import { moveInList } from "../../shared/drag-reorder";
import { errorMessage } from "../../shared/format";
import { loadImage, type LoadedImage } from "../../shared/image";
import { ImageHandoffBanner, useImageHandoff } from "../../shared/image-handoff-ui";
import { JobError, ResultCard, RunButton, RunProgress, useJob } from "../../shared/job-ui";
import { PageScanner } from "../../shared/page-scan-client";
import { drawMagnified, fullPart, openPhoto, pageToJpeg, previewPart, showPage, suggestionPicture, type OpenedPhoto } from "../../shared/page-scan-render";
import { canHandOff, handOffPdf } from "../../shared/pdf-handoff";

interface Photo extends OpenedPhoto {
  id: number;
  file: File;
  quad: Quad;
  /** How the corners got where they are. */
  corners: "suggested" | "none-found" | "moved";
  /** Null until the visitor decides: a sheet with nearly the shape of the paper fills the page. */
  fill: boolean | null;
}

const MAX_PHOTOS = 50;
const PREVIEW_PIXELS = 700_000;
const CORNERS = ["Top left", "Top right", "Bottom right", "Bottom left"] as const;
const pct = (n: number, of: number) => `${(n / of) * 100}%`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default function Tool() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [look, setLook] = useState<Look>("color");
  const [even, setEven] = useState(true);
  const [paper, setPaper] = useState<Paper>("a4");
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [done, setDone] = useState(0);
  const nextId = useRef(1);
  const scanner = useRef<PageScanner | null>(null);
  const job = useJob<{ data: Uint8Array; pages: number }>();
  const { reset } = job;
  const handoff = useImageHandoff((files) => void add(files));

  useEffect(() => {
    const own = (scanner.current = new PageScanner());
    return () => {
      own.stop();
      scanner.current = null;
    };
  }, []);
  // A result belongs to exactly these pages and settings.
  useEffect(() => reset(), [photos, look, even, paper, reset]);

  const current = photos.find((p) => p.id === currentId) ?? photos[0];
  const change = (id: number, part: Partial<Photo>) => setPhotos((list) => list.map((p) => (p.id === id ? { ...p, ...part } : p)));

  async function suggest(photo: OpenedPhoto): Promise<Pick<Photo, "quad" | "corners">> {
    const { picture, scale } = suggestionPicture(photo);
    const found = await scanner.current?.suggest(picture).catch(() => null);
    if (!found) return { quad: startCorners(photo), corners: "none-found" };
    return { quad: found.map((p) => ({ x: p.x * scale.x, y: p.y * scale.y })) as unknown as Quad, corners: "suggested" };
  }

  async function add(files: File[]) {
    setProblem(null);
    setOpening(true);
    const room = MAX_PHOTOS - photos.length;
    const problems = files.length > room ? [`One PDF can have up to ${MAX_PHOTOS} photos, so ${files.length - room} were left out.`] : [];
    for (const file of files.slice(0, room)) {
      try {
        const opened = await openPhoto(file);
        const photo: Photo = { ...opened, ...(await suggest(opened)), id: nextId.current++, file, fill: null };
        setPhotos((list) => [...list, photo]);
      } catch (err) {
        problems.push(`${file.name}: ${errorMessage(err, "this photo could not be opened.")}`);
      }
    }
    if (problems.length > 0) setProblem(problems.join(" "));
    setOpening(false);
  }

  const build = () =>
    job.run(async () => {
      setDone(0);
      const pages = [];
      for (const photo of photos) {
        const { fills, ...size } = scanSize(photo.quad, photo, paper, photo.fill);
        const { picture, quad } = await fullPart(photo.file, photo.quad);
        const settings = { quad, size, look, even };
        const data = look === "bw" ? await scanner.current!.bits(picture, settings) : await pageToJpeg(await scanner.current!.page(picture, settings));
        pages.push({ ...size, fills, kind: look === "bw" ? ("bits" as const) : ("jpeg" as const), data });
        setDone(pages.length);
      }
      const { scansToPdf } = await import("@toolwright/core/scan-to-pdf");
      return { data: await scansToPdf(pages, paper), pages: pages.length };
    });

  const drop = (
    <FileDropzone
      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
      multiple
      label={opening ? "Opening…" : photos.length ? "Add more photos" : "Drop photos of your pages here, or click to browse"}
      hint="JPG, PNG or WebP, one page in each photo. Your photos stay in this tab and are never uploaded."
      disabled={opening}
      onReject={setProblem}
      onFiles={(files) => (handoff.dismiss(), void add(files))}
    />
  );
  const remove = (id: number) => setPhotos((list) => list.filter((p) => p.id !== id));

  return (
    <div className="flex flex-col gap-6">
      <ImageHandoffBanner state={handoff} />
      {problem ? <Alert tone="error">{problem}</Alert> : null}
      {photos.length === 0 ? drop : null}
      {current ? (
        <>
          <Editor
            key={current.id}
            photo={current}
            number={photos.indexOf(current) + 1}
            look={look}
            even={even}
            paper={paper}
            scanner={scanner}
            onChange={(part) => change(current.id, part)}
            onSuggest={async () => change(current.id, await suggest(current))}
          />

          <Panel title="Look and paper">
            <SegmentedControl<Look>
              label="Look"
              value={look}
              onValueChange={setLook}
              options={[
                { value: "color", label: "Color" },
                { value: "gray", label: "Gray" },
                { value: "bw", label: "Black and white" },
              ]}
            />
            {look === "bw" ? (
              <p className="text-sm text-muted-foreground">Uneven light is always evened out. Good for text. Pictures and faint pencil can disappear.</p>
            ) : (
              <Toggle label="Even out the light" hint="Removes shadows and makes the paper white. Turn it off to keep the color of the paper." checked={even} onCheckedChange={setEven} />
            )}
            <SegmentedControl<Paper>
              label="Paper"
              value={paper}
              onValueChange={setPaper}
              options={[
                { value: "a4", label: "A4" },
                { value: "letter", label: "Letter" },
              ]}
            />
          </Panel>

          <Panel title="Pages, in order">
            <ol className="flex flex-col border border-border bg-card">
              {photos.map((photo, i) => (
                <li key={photo.id} className={cn("flex flex-wrap items-center gap-3 border-b border-border p-2 last:border-b-0", photo === current && "bg-muted")}>
                  <Thumb photo={photo} />
                  <div className="min-w-0 flex-1 basis-32">
                    <p className="truncate text-sm font-medium" title={photo.file.name}>
                      {i + 1}. {photo.file.name}
                    </p>
                    <p className="text-xs text-muted-foreground">{photo.corners === "none-found" ? "Corners not set yet" : photo.corners === "suggested" ? "Corners suggested" : "Corners set by you"}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="sm" aria-pressed={photo === current} aria-label={`Edit the corners of page ${i + 1}`} onClick={() => setCurrentId(photo.id)}>
                      Corners
                    </Button>
                    <Button variant="ghost" size="icon" className="size-8" aria-label={`Move page ${i + 1} up`} disabled={i === 0} onClick={() => setPhotos((list) => moveInList(list, i, i - 1))}>
                      <ArrowUp />
                    </Button>
                    <Button variant="ghost" size="icon" className="size-8" aria-label={`Move page ${i + 1} down`} disabled={i === photos.length - 1} onClick={() => setPhotos((list) => moveInList(list, i, i + 1))}>
                      <ArrowDown />
                    </Button>
                    <Button variant="ghost" size="icon" className="size-8" aria-label={`Remove page ${i + 1}`} onClick={() => remove(photo.id)}>
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
            {drop}
            {photos.some((p) => p.corners === "none-found") ? <Alert tone="warning">On some photos no clear edges were found. Set their corners before you make the PDF.</Alert> : null}
            <RunButton busy={job.busy} disabled={opening} onClick={() => void build()}>
              Make a PDF of {count(photos.length, "page")}
            </RunButton>
            {job.busy ? <RunProgress label={`Page ${Math.min(done + 1, photos.length)} of ${photos.length}`} done={done} total={photos.length} /> : null}
            <p className="text-sm text-muted-foreground">Each page is saved with the detail of the photo, up to {MAX_SCAN_PIXELS / 1_000_000} million pixels.</p>
            <JobError error={job.error} />
            {job.result ? (
              <ResultCard data={job.result.data} filename="scan.pdf" mime="application/pdf" note={`${count(job.result.pages, "page")}, ${paper === "a4" ? "A4" : "Letter"}`}>
                {canHandOff() ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-3">
                    <span className="text-sm text-muted-foreground">The PDF holds pictures of the pages. To search and copy the words:</span>
                    <Button variant="outline" size="sm" onClick={() => handOffPdf("ocr-pdf", "scan.pdf", job.result!.data)}>
                      <ScanText aria-hidden /> Make it searchable
                    </Button>
                  </div>
                ) : null}
              </ResultCard>
            ) : null}
          </Panel>
        </>
      ) : null}
    </div>
  );
}

function Thumb({ photo }: { photo: Photo }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const k = 112 / Math.max(photo.width, photo.height);
    el.width = Math.max(1, Math.round(photo.width * k));
    el.height = Math.max(1, Math.round(photo.height * k));
    el.getContext("2d")?.drawImage(photo.view, 0, 0, el.width, el.height);
  }, [photo]);
  return <canvas ref={canvas} aria-hidden className="max-h-14 max-w-14 shrink-0 border border-border" />;
}

/* ----------------------------------------------------------------------------------------------- */
/* One photo: its corners, and the page that comes out                                              */
/* ----------------------------------------------------------------------------------------------- */

interface EditorProps {
  photo: Photo;
  number: number;
  look: Look;
  even: boolean;
  paper: Paper;
  scanner: { current: PageScanner | null };
  onChange: (part: Partial<Photo>) => void;
  onSuggest: () => Promise<void>;
}

function Editor({ photo, number, look, even, paper, scanner, onChange, onSuggest }: EditorProps) {
  const { quad, fill } = photo;
  const output = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const size = useMemo(() => scanSize(quad, photo, paper, fill), [quad, photo, paper, fill]);

  // The preview is made from the small copy by the same code as the PDF.
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const part = previewPart(photo, quad);
        const k = Math.min(1, Math.sqrt(PREVIEW_PIXELS / (size.width * size.height)));
        const small = { width: Math.max(1, Math.round(size.width * k)), height: Math.max(1, Math.round(size.height * k)) };
        const page = await scanner.current?.page(part.picture, { quad: part.quad, size: small, look, even });
        if (stale || !page) return;
        if (output.current) showPage(output.current, page);
        setFailed(null);
      } catch (err) {
        if (!stale) setFailed(errorMessage(err));
      }
    }, 120);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [photo, quad, size, look, even, scanner]);

  return (
    <section aria-label={`Page ${number}`} className="grid gap-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">
        <p className="label-plate">Page {number}: the photo</p>
        <Corners photo={photo} onMove={(next) => onChange({ quad: next, corners: "moved" })} />
        <p className="text-sm" role="status">
          {photo.corners === "suggested"
            ? "The corners are a suggestion. Check them, and drag any that are off."
            : photo.corners === "none-found"
              ? "No clear edges were found. Drag the four corners onto the page."
              : "Drag the four corners onto the page."}
        </p>
        <p id="corner-help" className="text-xs text-muted-foreground">
          With the keyboard, focus a corner and use the arrow keys (10 pixels, Alt for 1, Ctrl for 50).
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <p className="label-plate">The straightened page</p>
        <canvas ref={output} role="img" aria-label={`Page ${number}, straightened`} className="max-h-[70vh] max-w-full self-start border border-border bg-background" />
        {failed ? <Alert tone="error">{failed}</Alert> : null}
        <p className="text-sm">
          <span className="font-mono tabular-nums">
            {size.width.toLocaleString("en-US")} × {size.height.toLocaleString("en-US")} px
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => onChange({ quad: turnPage(turnPage(turnPage(quad))) })}>
            <RotateCcw aria-hidden /> Turn left
          </Button>
          <Button variant="outline" size="sm" onClick={() => onChange({ quad: turnPage(quad) })}>
            <RotateCw aria-hidden /> Turn right
          </Button>
          <Button variant="outline" size="sm" onClick={() => void onSuggest()}>
            Suggest corners
          </Button>
        </div>
        <Toggle
          label="Fill the whole page"
          hint="For a full sheet. Off: the page keeps its own shape and gets a margin, for a receipt or a card."
          checked={size.fills}
          onCheckedChange={(next) => onChange({ fill: next })}
        />
      </div>
    </section>
  );
}

const LOUPE = 144;

function Corners({ photo, onMove }: { photo: Photo; onMove: (quad: Quad) => void }) {
  const { quad } = photo;
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ corner: number; from: Point; at: Point } | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [sharp, setSharp] = useState<LoadedImage | null>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    el.width = photo.view.width;
    el.height = photo.view.height;
    el.getContext("2d")?.drawImage(photo.view, 0, 0);
  }, [photo.view]);

  // The magnified view shows the photo itself, not the small copy. It is opened when a corner is first touched.
  const wanted = active !== null;
  const opened = useRef(false);
  useEffect(() => {
    if (!wanted || opened.current) return;
    opened.current = true;
    loadImage(photo.file).then(
      (image) => (surface.current ? setSharp(image) : image.dispose()),
      () => undefined, // the small copy is shown instead
    );
  }, [wanted, photo.file]);
  useEffect(() => () => sharp?.dispose(), [sharp]);

  useEffect(() => {
    const el = loupe.current;
    const box = surface.current?.getBoundingClientRect();
    if (active === null || !el || !box || box.width === 0) return;
    const style = getComputedStyle(el);
    const [source, size] = sharp ? [sharp.source, sharp] : [photo.view, photo.view];
    drawMagnified(el, source, size, photo, quad, active, photo.width / box.width / 4, LOUPE, { line: style.color, outline: style.borderTopColor, empty: style.backgroundColor });
  }, [active, quad, sharp, photo]);

  const begin = (corner: number) => (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    surface.current!.setPointerCapture(e.pointerId);
    drag.current = { corner, from: { x: e.clientX, y: e.clientY }, at: quad[corner]! };
    setActive(corner);
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const k = photo.width / surface.current!.getBoundingClientRect().width;
    onMove(moveCorner(quad, d.corner, { x: d.at.x + (e.clientX - d.from.x) * k, y: d.at.y + (e.clientY - d.from.y) * k }, photo));
  };
  const end = () => {
    if (drag.current) setActive(null);
    drag.current = null;
  };
  const key = (corner: number) => (e: KeyboardEvent) => {
    const step = e.altKey ? 1 : e.ctrlKey || e.metaKey ? 50 : 10;
    const by = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if (!by) return;
    e.preventDefault();
    setActive(corner);
    onMove(moveCorner(quad, corner, { x: quad[corner]!.x + by[0], y: quad[corner]!.y + by[1] }, photo));
  };

  const outline = quad.map((p) => `${p.x},${p.y}`).join(" ");
  const place = active === null ? null : quad[active]!;
  return (
    <div
      ref={surface}
      data-testid="scan-surface"
      className="relative w-full touch-none select-none self-start border border-foreground bg-muted"
      style={{ aspectRatio: `${photo.width} / ${photo.height}`, maxWidth: `calc(70vh * ${photo.width / photo.height})` }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <canvas ref={canvas} role="img" aria-label="Your photo" className="pointer-events-none absolute inset-0 size-full" />
      <svg aria-hidden viewBox={`0 0 ${photo.width} ${photo.height}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
        <path d={`M0 0H${photo.width}V${photo.height}H0ZM${outline.replaceAll(" ", "L")}Z`} fillRule="evenodd" className="fill-foreground/45" />
        <polygon points={outline} fill="none" className="stroke-foreground" strokeWidth={4} vectorEffect="non-scaling-stroke" />
        <polygon points={outline} fill="none" className="stroke-marker" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      {quad.map((p, i) => (
        <button
          key={CORNERS[i]}
          type="button"
          aria-label={`${CORNERS[i]} corner of the page, ${Math.round(p.x)} pixels across, ${Math.round(p.y)} down`}
          aria-describedby="corner-help"
          onPointerDown={begin(i)}
          onKeyDown={key(i)}
          onBlur={() => setActive(null)}
          className="absolute grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none place-items-center focus-visible:outline-3 focus-visible:outline-ring"
          style={{ left: pct(p.x, photo.width), top: pct(p.y, photo.height) }}
        >
          <span aria-hidden className="size-5 border-2 border-foreground bg-marker/60" />
        </button>
      ))}
      {place ? (
        // On the other side of the photo at the same height: never under the finger, and never scrolled out of view.
        <div
          className={cn("pointer-events-none absolute z-10 border border-foreground", place.x < photo.width / 2 ? "right-0" : "left-0")}
          style={{ top: `clamp(0px, calc(${pct(place.y, photo.height)} - ${LOUPE / 2}px), calc(100% - ${LOUPE}px))` }}
          data-testid="scan-loupe"
        >
          <canvas ref={loupe} aria-hidden className="block border-foreground bg-muted text-marker" style={{ width: LOUPE, height: LOUPE }} />
        </div>
      ) : null}
    </div>
  );
}
