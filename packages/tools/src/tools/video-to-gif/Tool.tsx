"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play } from "lucide-react";
import { Alert, Button, DownloadButton, Field, FileDropzone, formatFileSize, Panel, ResultSlab, Toggle } from "@toolwright/ui";
import {
  DEFAULT_GIF_FPS,
  DEFAULT_GIF_WIDTH,
  VIDEO_GIF_LIMITS,
  checkVideoFile,
  clampClipRange,
  estimateGifBytes,
  formatClock,
  planVideoGif,
} from "@toolwright/core/video-to-gif";
import { checkOpenMemory } from "@toolwright/core/file-limits";
import { deviceHint } from "../../shared/big-file";
import { NumberField, num } from "../../shared/number-field";
import { useObjectUrl } from "../../shared/svg-preview";
import { GifAborted, GifSession, type GifInfo } from "../../shared/gif-client";
import { RunProgress } from "../../shared/pdf-ui";
import { errorMessage } from "../../shared/format";
import { ContinueWithImage } from "../../shared/image-handoff-ui";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { VideoAborted, openVideo, playableVideoFormats, readVideoFrame, readVideoFrames, releaseVideo, type VideoInfo } from "../../shared/video-frames";

interface Made {
  blob: Blob;
  info: GifInfo;
  notes: string[];
}

const DEFAULT_CLIP_SECONDS = 10;
const PREVIEW_MAX_SIDE = 640;
const WHITE: [number, number, number, number] = [255, 255, 255, 255];

const baseName = (name: string) => name.replace(/\.[^.]+$/, "") || "video";

export default function Tool() {
  const session = useRef<GifSession | null>(null);
  const reader = useRef<HTMLVideoElement | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const abort = useRef<AbortController | null>(null);
  /** Aborted when the open video is released, so a read that is waiting on it stops at once. */
  const videoLife = useRef<AbortController | null>(null);
  const tickets = useRef({ preview: 0, estimate: 0 });
  const previewCanvas = useRef<HTMLCanvasElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [opening, setOpening] = useState(false);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(DEFAULT_CLIP_SECONDS);
  const [previewAt, setPreviewAt] = useState(0);
  const [width, setWidth] = useState(String(DEFAULT_GIF_WIDTH));
  const [fps, setFps] = useState(String(DEFAULT_GIF_FPS));
  const [loopForever, setLoopForever] = useState(true);
  const [loops, setLoops] = useState("1");
  const [colors, setColors] = useState("256");
  const [optimize, setOptimize] = useState(true);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [result, setResult] = useState<Made | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ stage: "reading" as "reading" | "encoding", done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [formats, setFormats] = useState<string[]>([]);

  const url = useObjectUrl(file);
  const resultUrl = useObjectUrl(result?.blob ?? null);

  useEffect(() => {
    setFormats(playableVideoFormats());
    const s = new GifSession();
    session.current = s;
    return () => s.dispose();
  }, []);

  /** Everything that touches the one hidden video runs one after another. */
  const enqueue = useCallback((task: () => Promise<void>) => {
    queue.current = queue.current.then(task, task);
  }, []);

  // Open the video once per file. The object URL is revoked by useObjectUrl when the file changes or the tool closes.
  useEffect(() => {
    if (!url || !file) return;
    let cancelled = false;
    let opened: HTMLVideoElement | null = null;
    const life = new AbortController();
    videoLife.current = life;
    setOpening(true);
    setInfo(null);
    openVideo(url, file.name)
      .then(({ video, info: found }) => {
        if (cancelled) return releaseVideo(video);
        opened = video;
        reader.current = video;
        const clip = clampClipRange(0, Math.min(found.duration, DEFAULT_CLIP_SECONDS), found.duration);
        setStart(clip.start);
        setEnd(clip.end);
        setPreviewAt(clip.start);
        setInfo(found);
      })
      .catch((err) => !cancelled && setError(errorMessage(err, "This video could not be opened.")))
      .finally(() => !cancelled && setOpening(false));
    return () => {
      cancelled = true;
      // Stop a run that is reading frames, and the worker if it is already writing the GIF, before the video goes away.
      life.abort();
      if (abort.current) {
        abort.current.abort();
        void session.current?.cancel();
      }
      if (videoLife.current === life) videoLife.current = null;
      reader.current = null;
      releaseVideo(opened);
    };
  }, [url, file]);

  const planned = useMemo(() => {
    if (!info) return null;
    try {
      return { plan: planVideoGif({ start, end, fps: num(fps) || DEFAULT_GIF_FPS, width: num(width) || DEFAULT_GIF_WIDTH, sourceWidth: info.width, sourceHeight: info.height }) };
    } catch (err) {
      return { problem: errorMessage(err) };
    }
  }, [info, start, end, fps, width]);
  const plan = planned && "plan" in planned ? planned.plan : null;

  const memoryWarning = plan ? checkOpenMemory(plan.width * plan.height * plan.times.length * 4, VIDEO_GIF_LIMITS.warnTotalPixels * 4, deviceHint(), "While it is made, this GIF").warn : undefined;
  const maxColors = Math.min(256, Math.max(2, Math.round(num(colors) || 256)));
  const loopCount = loopForever ? 0 : Math.max(1, Math.round(num(loops) || 1));
  const settingsKey = plan ? JSON.stringify([plan.times, plan.width, plan.height, plan.delayMs, maxColors, loopCount, optimize]) : "";

  useEffect(() => setResult(null), [settingsKey]);

  // The picture shown for the start or end the visitor last moved.
  useEffect(() => {
    if (!info) return;
    const ticket = ++tickets.current.preview;
    const timer = setTimeout(() => {
      enqueue(async () => {
        const video = reader.current;
        const canvas = previewCanvas.current;
        if (ticket !== tickets.current.preview || !video || !canvas) return;
        const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(info.width, info.height));
        const w = Math.max(1, Math.round(info.width * scale));
        const h = Math.max(1, Math.round(info.height * scale));
        try {
          const frame = await readVideoFrame(video, Math.min(previewAt, Math.max(0, info.duration - 0.001)), w, h, videoLife.current?.signal);
          if (ticket !== tickets.current.preview) return;
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(frame.pixels), w, h), 0, 0);
        } catch (err) {
          if (ticket === tickets.current.preview && !(err instanceof VideoAborted)) setError(errorMessage(err));
        }
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [info, previewAt, enqueue]);

  // A rough size: the first frame written as a one-frame GIF with these settings, times the number of frames.
  useEffect(() => {
    setEstimate(null);
    const ticket = ++tickets.current.estimate;
    if (!plan || !info || busy) return;
    const timer = setTimeout(() => {
      enqueue(async () => {
        const video = reader.current;
        if (ticket !== tickets.current.estimate || !video) return;
        try {
          const frame = await readVideoFrame(video, plan.times[0]!, plan.width, plan.height, videoLife.current?.signal);
          if (ticket !== tickets.current.estimate) return;
          const one = await session.current!.make({ count: 1, width: plan.width, height: plan.height, fit: "stretch", background: WHITE, delayMs: plan.delayMs, loop: 0, maxColors, optimize: false }, [frame]);
          if (ticket === tickets.current.estimate) setEstimate(estimateGifBytes(one.blob.size, plan.times.length));
        } catch {
          // The estimate is a convenience; a failure here must not hide the tool.
        }
      });
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settingsKey stands for every plan field used above
  }, [settingsKey, busy, info, enqueue]);

  const choose = (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    const problem = checkVideoFile(picked.size, picked.name);
    setError(problem);
    setResult(null);
    setEstimate(null);
    if (!problem) setFile(picked);
  };
  useIncomingFileHandoff(choose, { maxMB: VIDEO_GIF_LIMITS.maxFileBytes / 1048576, onReject: setError });

  const moveStart = (value: number) => {
    if (!info) return;
    const next = clampClipRange(value, end, info.duration);
    setStart(next.start);
    setEnd(next.end);
    setPreviewAt(next.start);
  };
  const moveEnd = (value: number) => {
    if (!info) return;
    const next = clampClipRange(start, value, info.duration);
    setStart(next.start);
    setEnd(next.end);
    setPreviewAt(Math.max(next.start, next.end - 0.05));
  };

  const make = () => {
    if (!plan) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError(null);
    setResult(null);
    setProgress({ stage: "reading", done: 0, total: plan.times.length });
    enqueue(async () => {
      try {
        if (controller.signal.aborted) throw new VideoAborted();
        const video = reader.current;
        if (!video) throw new Error("The video is no longer open. Choose it again.");
        // Every frame goes to the worker as soon as it is read, so none of them is in memory twice.
        const frames = readVideoFrames(video, plan.times, plan.width, plan.height, {
          signal: controller.signal,
          onProgress: (done, total) => setProgress({ stage: "reading", done, total }),
        });
        const out = await session.current!.make(
          {
            count: plan.times.length,
            width: plan.width,
            height: plan.height,
            fit: "stretch",
            background: WHITE,
            delayMs: plan.delayMs,
            loop: loopCount,
            maxColors,
            optimize,
          },
          frames,
          (done, total) => setProgress({ stage: "encoding", done, total }),
        );
        setResult({ ...out, notes: plan.notes });
      } catch (err) {
        if (!(err instanceof VideoAborted) && !(err instanceof GifAborted)) setError(errorMessage(err, "The GIF could not be made."));
      } finally {
        if (abort.current === controller) {
          abort.current = null;
          setBusy(false);
        }
      }
    });
  };

  const cancel = () => {
    abort.current?.abort();
    void session.current?.cancel();
  };

  const reset = () => {
    setFile(null);
    setInfo(null);
    setResult(null);
    setEstimate(null);
    setError(null);
  };

  const duration = info?.duration ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <FileDropzone
        accept="video/*,.mp4,.m4v,.webm,.mov,.ogv"
        label="Drop a video here, or click to browse"
        hint={`A video your browser can play. Up to ${VIDEO_GIF_LIMITS.maxFileBytes / 1024 ** 3} GB. It is read in this tab and never uploaded.`}
        maxSizeMB={VIDEO_GIF_LIMITS.maxFileBytes / 1048576}
        onReject={setError}
        onFiles={choose}
      />
      {formats.length > 0 ? <p className="text-sm text-muted-foreground">This browser can play: {formats.join(", ")}.</p> : null}
      {opening ? <p className="text-sm text-muted-foreground">Opening the video…</p> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      {info && file ? (
        <>
          <Panel
            title={file.name}
            actions={
              <Button size="sm" variant="ghost" onClick={reset}>
                Choose another video
              </Button>
            }
          >
            <p className="text-sm text-muted-foreground">
              {info.width} × {info.height}, {formatClock(duration)} long, {formatFileSize(file.size)}.
            </p>
            <div className="mt-3 grid min-h-48 place-items-center border border-border bg-muted p-3">
              <canvas ref={previewCanvas} role="img" aria-label="The video at the start or end you last moved" className="block max-h-80 max-w-full" data-testid="video-preview" />
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label={`Start: ${formatClock(start)}`}>
                {(id) => <input id={id} type="range" className="w-full" min={0} max={duration} step={0.01} value={start} onChange={(e) => moveStart(Number(e.target.value))} />}
              </Field>
              <Field label={`End: ${formatClock(end)}`}>
                {(id) => <input id={id} type="range" className="w-full" min={0} max={duration} step={0.01} value={end} onChange={(e) => moveEnd(Number(e.target.value))} />}
              </Field>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">The GIF covers {(end - start).toFixed(2)} seconds of the video.</p>
          </Panel>

          <div className="grid gap-4 border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
            <NumberField label="Width" value={width} onChange={setWidth} min={16} max={VIDEO_GIF_LIMITS.maxWidth} step={1} suffix="px" placeholder={String(DEFAULT_GIF_WIDTH)} hint={plan ? `The GIF will be ${plan.width} × ${plan.height}.` : undefined} />
            <NumberField label="Frame rate" value={fps} onChange={setFps} min={VIDEO_GIF_LIMITS.minFps} max={VIDEO_GIF_LIMITS.maxFps} step={1} suffix="per second" hint="10 is smooth enough for most clips. A higher rate makes a much bigger file." />
            <Toggle label="Play forever" checked={loopForever} onCheckedChange={setLoopForever} />
            {!loopForever ? <NumberField label="Play this many times" value={loops} onChange={setLoops} min={1} step={1} /> : null}
            <NumberField label="Colours" value={colors} onChange={setColors} min={2} max={256} step={1} hint="A GIF has at most 256. Fewer colours make a smaller file." />
            <Toggle label="Optimize" checked={optimize} onCheckedChange={setOptimize} hint="Stores only what changes between frames." />
          </div>

          {planned && "problem" in planned ? <Alert tone="error">{planned.problem}</Alert> : null}
          {plan ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm" data-testid="gif-plan">
                {plan.times.length} {plan.times.length === 1 ? "frame" : "frames"} at {plan.fps.toFixed(plan.fps % 1 === 0 ? 0 : 1)} per second, {plan.width} × {plan.height}, playing for {plan.clipSeconds.toFixed(1)} s.{" "}
                <span data-testid="gif-estimate">{estimate !== null ? `Estimated size: about ${formatFileSize(estimate)}.` : busy ? "" : "Estimating the size…"}</span>
              </p>
              <p className="text-sm text-muted-foreground">The estimate is the first frame as a GIF times the number of frames, so it is a guide. The real size appears when the GIF is made.</p>
              {memoryWarning ? <Alert tone="warning">{memoryWarning}</Alert> : null}
              {plan.notes.map((note) => (
                <Alert key={note} tone="warning" title="Capped to keep this tab working">
                  {note}
                </Alert>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={busy || !plan} onClick={make}>
              <Play /> {busy ? "Making GIF…" : "Make GIF"}
            </Button>
            {busy ? (
              <Button variant="ghost" onClick={cancel}>
                Cancel
              </Button>
            ) : null}
          </div>
          {busy && progress.total > 0 ? <RunProgress label={progress.stage === "reading" ? "Reading frames from the video" : "Writing the GIF"} done={progress.done} total={progress.total} /> : null}

          {result && resultUrl ? (
            <>
              <ResultSlab label="Your GIF" size="md" value={formatFileSize(result.blob.size)} note={`${result.info.width} × ${result.info.height}, ${result.info.frames} ${result.info.frames === 1 ? "frame" : "frames"}. No sound: a GIF cannot carry audio.`} valueTestId="gif-size" />
              <div className="grid min-h-48 place-items-center border border-border bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- a blob URL made in this tab */}
                <img src={resultUrl} alt="The new GIF" className="block max-h-96 max-w-full object-contain" />
              </div>
              <div>
                <DownloadButton data={result.blob} filename={`${baseName(file.name)}.gif`} mime="image/gif" label="Download GIF" />
              </div>
              <ContinueWithImage items={[{ name: `${baseName(file.name)}.gif`, blob: result.blob, mime: "image/gif" }]} />
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
