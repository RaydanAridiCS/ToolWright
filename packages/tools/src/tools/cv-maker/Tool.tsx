"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FolderOpen, Save, Sparkles, Undo2 } from "lucide-react";
import { Alert, Button, Field, Input, LiveRegion, Panel, ScrollArea, SegmentedControl, Select, Toggle, downloadBlob, formatFileSize } from "@toolwright/ui";
import { CV_LIMITS, buildCvPdf, clearCv, cvFileName, emptyCv, isEmptyCv, parseCv, sampleCv, serializeCv, type Cv, type CvDirection, type CvLayout, type CvPageSize, type CvSection } from "@toolwright/core/cv";
import { moveInList } from "../../shared/drag-reorder";
import { errorMessage, pluralize } from "../../shared/format";
import { loadPdfFont } from "../../shared/pdf-fonts";
import { createThumbnailer } from "../../shared/pdf-raster";
import { ContinueWith } from "../../shared/pdf-ui";
import { KIND_NAMES, SectionForm } from "./SectionForm";

const STORAGE_KEY = "tw-cv-draft";
/** How long to wait after a change before the pages are drawn again. */
const WAIT_MS = 400;
/** Height of a page picture in pixels. */
const PAGE_SIDE = 1300;

function readDraft(): Cv | null {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved ? parseCv(saved) : null;
  } catch {
    return null;
  }
}
function writeDraft(cv: Cv | null): boolean {
  try {
    if (cv) window.localStorage.setItem(STORAGE_KEY, serializeCv(cv));
    else window.localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

interface Built {
  /** What the pages were made from, to tell whether they are still up to date. */
  cv: Cv;
  data: Uint8Array;
  urls: string[];
}

/** Makes the PDF a moment after each change and draws its pages. The pages before stay until the new ones are ready. */
function usePages(cv: Cv): { built: Built | null; error: string | null } {
  const [built, setBuilt] = useState<Built | null>(null);
  const [error, setError] = useState<string | null>(null);
  const empty = isEmptyCv(cv);
  useEffect(() => {
    if (empty) return;
    let live = true;
    const draw = async () => {
      const urls: string[] = [];
      try {
        const { data, pages } = await buildCvPdf(cv, { loadFont: loadPdfFont });
        if (!live) return;
        const pictures = await createThumbnailer(new File([data as BlobPart], "cv.pdf", { type: "application/pdf" }), PAGE_SIDE);
        try {
          for (let i = 0; i < pages && live; i++) urls.push(URL.createObjectURL(await pictures.render(i)));
        } finally {
          pictures.dispose();
        }
        if (!live) return urls.forEach((url) => URL.revokeObjectURL(url));
        setBuilt({ cv, data, urls });
        setError(null);
      } catch (err) {
        urls.forEach((url) => URL.revokeObjectURL(url));
        if (!live) return;
        setBuilt(null);
        setError(errorMessage(err, "The pages could not be drawn."));
      }
    };
    const timer = setTimeout(() => void draw(), WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [cv, empty]);
  useEffect(() => () => built?.urls.forEach((url) => URL.revokeObjectURL(url)), [built]);
  return empty ? { built: null, error: null } : { built, error };
}

export default function Tool() {
  // React state only: nothing of a CV goes into the address of the page.
  const [cv, setCv] = useState<Cv>(() => readDraft() ?? emptyCv());
  const [remember, setRemember] = useState(() => readDraft() !== null);
  /** The CV before it was replaced as a whole, so that this can be taken back. */
  const [before, setBefore] = useState<{ cv: Cv; what: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [moved, setMoved] = useState("");
  const openInput = useRef<HTMLInputElement>(null);
  const focusAfterMove = useRef<string[]>([]);
  const { built, error } = usePages(cv);
  const empty = isEmptyCv(cv);

  // Only while the person has turned it on.
  useEffect(() => {
    if (remember) writeDraft(cv);
  }, [cv, remember]);

  // The draft was deleted in another tab: stop here too, or the next change would bring it back.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if ((event.key === null || event.key === STORAGE_KEY) && event.newValue === null) setRemember(false);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // A section that moves takes its buttons along, and the browser drops the focus from them.
  useEffect(() => {
    for (const id of focusAfterMove.current.splice(0)) {
      const button = document.getElementById(id) as HTMLButtonElement | null;
      if (button && !button.disabled) return button.focus();
    }
  }, [cv]);

  const update = (part: Partial<Cv>) => {
    setProblem(null);
    setBefore(null);
    setCv((old) => ({ ...old, ...part }));
  };
  const replace = (next: Cv, what: string) => {
    setProblem(null);
    setBefore(empty ? null : { cv, what });
    setCv(next);
  };
  const setSection = (section: CvSection) => update({ sections: cv.sections.map((s) => (s.kind === section.kind ? section : s)) });
  const move = (index: number, by: 1 | -1) => {
    const { kind } = cv.sections[index] as CvSection;
    const ids = [`cv-${kind}-up`, `cv-${kind}-down`];
    focusAfterMove.current = by === 1 ? ids.reverse() : ids;
    setMoved(`${KIND_NAMES[kind]} is now number ${index + by + 1} of ${cv.sections.length}.`);
    update({ sections: moveInList(cv.sections, index, index + by) });
  };

  const toggleDraft = (on: boolean) => {
    setProblem(null);
    if (writeDraft(on ? cv : null)) setRemember(on);
    else setProblem("This browser does not let the page keep a draft. Save the CV as a file instead.");
  };
  async function open(file: File | undefined) {
    if (openInput.current) openInput.current.value = "";
    if (!file) return;
    try {
      if (file.size > CV_LIMITS.fileBytes) throw new Error("This file is too large for a saved CV.");
      replace(parseCv(await file.text()), "opened another CV");
    } catch (err) {
      setProblem(errorMessage(err, "This file could not be read."));
    }
  }
  async function download() {
    try {
      // Made anew, because the pages on the screen may be a moment behind.
      const { data } = built?.cv === cv ? built : await buildCvPdf(cv, { loadFont: loadPdfFont });
      downloadBlob(new Blob([data as BlobPart], { type: "application/pdf" }), `${cvFileName(cv)}.pdf`);
    } catch (err) {
      setProblem(errorMessage(err, "The PDF could not be made."));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 border border-border bg-card p-4">
        <p className="text-sm">
          {remember ? "A draft is kept in this browser, and nowhere else. Save the CV as a file to move it or to be sure of it." : "This page keeps nothing. If you close or reload it, everything that you have not saved is lost."}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button size="sm" variant="outline" disabled={empty} onClick={() => downloadBlob(new Blob([serializeCv(cv)], { type: "application/json" }), `${cvFileName(cv)}.json`)}>
            <Save /> Save to go on later
          </Button>
          <Button size="sm" variant="outline" onClick={() => openInput.current?.click()}>
            <FolderOpen /> Open a saved CV
          </Button>
          <input ref={openInput} type="file" accept=".json,application/json" aria-label="Open a saved CV file" className="sr-only" tabIndex={-1} onChange={(e) => void open(e.target.files?.[0])} />
          {empty ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => replace(sampleCv("english"), "")}>
                <Sparkles /> Try a sample
              </Button>
              <Button size="sm" variant="ghost" onClick={() => replace(sampleCv("arabic"), "")}>
                <Sparkles /> Sample in Arabic
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => replace(clearCv(cv), "emptied all fields")}>
              Empty all fields
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-3">
          <Toggle label="Keep a draft in this browser" hint="Off to begin with. Anyone who uses this browser can open the draft." checked={remember} onCheckedChange={toggleDraft} />
          {remember ? (
            <Button size="sm" variant="outline" onClick={() => toggleDraft(false)}>
              Delete the draft
            </Button>
          ) : null}
        </div>
      </div>

      {problem ? <Alert tone="error">{problem}</Alert> : null}
      {before ? (
        <Alert tone="info">
          <div className="flex flex-wrap items-center gap-3">
            You {before.what}.
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCv(before.cv);
                setBefore(null);
              }}
            >
              <Undo2 /> Undo
            </Button>
          </div>
        </Alert>
      ) : null}

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Your CV">
            <div className="grid gap-3 pb-4 sm:grid-cols-2">
              <Field label="Name">{(id) => <Input id={id} dir="auto" autoComplete="off" maxLength={CV_LIMITS.line} value={cv.name} onChange={(e) => update({ name: e.target.value })} />}</Field>
              <Field label="Job title below the name">{(id) => <Input id={id} dir="auto" autoComplete="off" maxLength={CV_LIMITS.line} value={cv.role} onChange={(e) => update({ role: e.target.value })} />}</Field>
            </div>
            <ol aria-label="Sections">
              {cv.sections.map((section, i) => (
                <SectionForm key={section.kind} section={section} index={i} count={cv.sections.length} onChange={setSection} onMove={(by) => move(i, by)} />
              ))}
            </ol>
            <LiveRegion as="p" className="sr-only">
              {moved}
            </LiveRegion>
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-6 xl:sticky xl:top-20">
          <Panel title="The page">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <SegmentedControl<CvPageSize> label="Paper" value={cv.pageSize} onValueChange={(pageSize) => update({ pageSize })} options={[{ value: "A4", label: "A4" }, { value: "Letter", label: "Letter" }]} />
              <SegmentedControl<CvLayout> label="Layout" value={cv.layout} onValueChange={(layout) => update({ layout })} options={[{ value: "modern", label: "Modern" }, { value: "classic", label: "Classic" }]} />
              <Field label="Direction" className="w-52">
                {(id) => (
                  <Select id={id} value={cv.direction} onChange={(e) => update({ direction: e.target.value as CvDirection })}>
                    <option value="auto">As the headings run</option>
                    <option value="ltr">Left to right</option>
                    <option value="rtl">Right to left</option>
                  </Select>
                )}
              </Field>
            </div>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" disabled={empty || error !== null} onClick={() => void download()}>
                <Download /> Download PDF
              </Button>
              <LiveRegion as="p" className="text-sm text-muted-foreground" data-testid="cv-status">
                {built ? `${pluralize(built.urls.length, "page")}, ${formatFileSize(built.data.length)}` : ""}
              </LiveRegion>
            </div>
            {built ? (
              <>
                {/* Beside the form the pages scroll on their own, so that the last one can be reached while the form stays. */}
                <ScrollArea label="Pages" className="xl:max-h-[calc(100vh-18rem)]">
                  <ol className="flex flex-col gap-4">
                    {built.urls.map((url, i) => (
                      <li key={i}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- a blob URL made in this tab; next/image cannot optimise it */}
                        <img src={url} alt={`Page ${i + 1} of ${built.urls.length} of the PDF`} className="w-full border border-foreground bg-white" />
                      </li>
                    ))}
                  </ol>
                </ScrollArea>
                {/* Hidden, and not gone, while the pages are behind the form, so that nothing jumps while someone types. */}
                <div className={built.cv === cv ? undefined : "invisible"}>
                  <ContinueWith data={built.data} filename={`${cvFileName(cv)}.pdf`} />
                </div>
              </>
            ) : error ? null : (
              <p className="border border-dashed border-border p-6 text-sm text-muted-foreground">{empty ? "Your pages show up here while you write." : "Drawing the pages…"}</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
