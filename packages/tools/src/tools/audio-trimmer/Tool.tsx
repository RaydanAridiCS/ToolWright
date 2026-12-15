"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Play } from "lucide-react";
import {
  Alert,
  Button,
  DownloadButton,
  Field,
  FileDropzone,
  FileListItem,
  Panel,
  ResultSlab,
  SegmentedControl,
  Select,
  Stat,
  StatGrid,
  formatFileSize,
} from "@toolwright/ui";
import {
  AUDIO_LIMITS,
  buildAudioOutputName,
  checkAudioFile,
  clampAudioRange,
  computeWaveformPeaks,
  encodeWav,
  estimateWavBytes,
  formatAudioTime,
  processAudioChannels,
  type ChannelMode,
  type WavBitDepth,
} from "@toolwright/core/audio-trimmer";
import { errorMessage } from "../../shared/format";
import { NumberField, num } from "../../shared/number-field";
import { useObjectUrl } from "../../shared/svg-preview";

interface DecodedAudio {
  channels: Float32Array[];
  sampleRate: number;
  duration: number;
  peaks: number[];
}

interface ExportedAudio {
  blob: Blob;
  filename: string;
  duration: number;
  sampleRate: number;
  channels: number;
  bitDepth: WavBitDepth;
}

const PEAKS_BUCKETS = 240;

const SAMPLE_RATE_OPTIONS = [
  { value: "original", label: "Keep original" },
  { value: "48000", label: "48,000 Hz (studio/video)" },
  { value: "44100", label: "44,100 Hz (CD)" },
  { value: "22050", label: "22,050 Hz (smaller)" },
  { value: "16000", label: "16,000 Hz (voice)" },
] as const;

export default function Tool() {
  const [file, setFile] = useState<File | null>(null);
  const [audio, setAudio] = useState<DecodedAudio | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [fadeIn, setFadeIn] = useState("0");
  const [fadeOut, setFadeOut] = useState("0");
  const [gainDb, setGainDb] = useState("0");
  const [channelMode, setChannelMode] = useState<ChannelMode>("original");
  const [sampleRateChoice, setSampleRateChoice] = useState<string>("original");
  const [bitDepth, setBitDepth] = useState<WavBitDepth>(16);
  const [exported, setExported] = useState<ExportedAudio | null>(null);

  const loadToken = useRef(0);
  const waveCanvas = useRef<HTMLCanvasElement | null>(null);
  const sourceUrl = useObjectUrl(file);
  const outputUrl = useObjectUrl(exported?.blob ?? null);

  async function openFile(next: File) {
    const problem = checkAudioFile(next.size, next.name);
    if (problem) {
      setError(problem);
      return;
    }

    const token = ++loadToken.current;
    setFile(next);
    setAudio(null);
    setExported(null);
    setError(null);
    setDecoding(true);

    let ctx: AudioContext | null = null;
    try {
      const AudioCtx = typeof window !== "undefined" ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
      if (!AudioCtx) throw new Error("This browser cannot decode audio with the Web Audio API.");

      const buffer = await next.arrayBuffer();
      if (token !== loadToken.current) return;
      ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(buffer.slice(0));
      if (token !== loadToken.current) return;

      if (decoded.length === 0 || decoded.numberOfChannels === 0) {
        throw new Error("This audio file contains no sound samples.");
      }
      const approxBytes = decoded.length * decoded.numberOfChannels * 4;
      if (approxBytes > AUDIO_LIMITS.maxDecodedBytes) {
        throw new Error("This audio expands past 256 MB in memory. Trim or split shorter files instead.");
      }

      const channels: Float32Array[] = [];
      for (let c = 0; c < decoded.numberOfChannels; c++) {
        channels.push(new Float32Array(decoded.getChannelData(c)));
      }
      const peaks = computeWaveformPeaks(channels, PEAKS_BUCKETS);
      const duration = decoded.duration;
      const range = clampAudioRange(0, duration, duration);
      setStart(range.start);
      setEnd(range.end);
      setAudio({ channels, sampleRate: decoded.sampleRate, duration, peaks });
    } catch (err) {
      if (token === loadToken.current) {
        setFile(null);
        setError(errorMessage(err, `This browser could not decode “${next.name}”. Try WAV, MP3, OGG, M4A or FLAC.`));
      }
    } finally {
      if (ctx) void ctx.close().catch(() => undefined);
      if (token === loadToken.current) setDecoding(false);
    }
  }

  function reset() {
    loadToken.current++;
    setFile(null);
    setAudio(null);
    setExported(null);
    setError(null);
    setDecoding(false);
    setFadeIn("0");
    setFadeOut("0");
    setGainDb("0");
    setChannelMode("original");
    setSampleRateChoice("original");
    setBitDepth(16);
  }

  const targetRate = useMemo(() => {
    if (!audio) return 44100;
    return sampleRateChoice === "original" ? audio.sampleRate : Number(sampleRateChoice);
  }, [audio, sampleRateChoice]);

  const targetChannels = useMemo(() => {
    if (!audio) return 2;
    if (channelMode === "mono") return 1;
    if (channelMode === "stereo") return 2;
    return audio.channels.length;
  }, [audio, channelMode]);

  const clipDuration = audio ? Math.max(0, end - start) : 0;
  const estimatedBytes = audio ? estimateWavBytes(clipDuration, targetRate, targetChannels, bitDepth) : 0;

  // Draw the waveform with the active [start, end] selection highlighted using theme tokens.
  useEffect(() => {
    const canvas = waveCanvas.current;
    if (!canvas || !audio) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const styles = getComputedStyle(canvas);
    const mutedColor = styles.getPropertyValue("--muted-foreground").trim() || "gray";
    const activeColor = styles.getPropertyValue("--primary").trim() || "green";
    const bgColor = styles.getPropertyValue("--card").trim() || "white";

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);

    const startRatio = audio.duration > 0 ? start / audio.duration : 0;
    const endRatio = audio.duration > 0 ? end / audio.duration : 1;
    const count = audio.peaks.length;
    const step = w / count;
    const barW = Math.max(1, step - 1);
    const midY = h / 2;

    for (let i = 0; i < count; i++) {
      const pos = (i + 0.5) / count;
      const inRange = pos >= startRatio && pos <= endRatio;
      const amp = audio.peaks[i] ?? 0;
      const barH = Math.max(2, amp * (h - 12));
      ctx.fillStyle = inRange ? activeColor : mutedColor;
      ctx.globalAlpha = inRange ? 1 : 0.35;
      ctx.fillRect(Math.floor(i * step), Math.round(midY - barH / 2), Math.max(1, Math.floor(barW)), Math.round(barH));
    }
    ctx.globalAlpha = 1;
  }, [audio, start, end]);

  function moveStart(nextStart: number) {
    if (!audio) return;
    const clamped = clampAudioRange(nextStart, end, audio.duration);
    setStart(clamped.start);
    setEnd(clamped.end);
    setExported(null);
  }

  function moveEnd(nextEnd: number) {
    if (!audio) return;
    const clamped = clampAudioRange(start, nextEnd, audio.duration);
    setStart(clamped.start);
    setEnd(clamped.end);
    setExported(null);
  }

  function buildWav() {
    if (!audio || !file || exporting) return;
    setExporting(true);
    setError(null);
    try {
      const fadeInSec = Math.max(0, num(fadeIn) || 0);
      const fadeOutSec = Math.max(0, num(fadeOut) || 0);
      const gain = Number.isFinite(num(gainDb)) ? num(gainDb) : 0;
      const processed = processAudioChannels(audio.channels, audio.sampleRate, {
        startSec: start,
        endSec: end,
        fadeInSec,
        fadeOutSec,
        gainDb: gain,
        channelMode,
        targetSampleRate: targetRate,
        bitDepth,
      });
      const wavBytes = encodeWav(processed.channels, processed.sampleRate, bitDepth);
      const trimmed = start > 0.01 || end < audio.duration - 0.01;
      const outDuration = processed.channels[0]!.length / processed.sampleRate;
      setExported({
        blob: new Blob([wavBytes as BlobPart], { type: "audio/wav" }),
        filename: buildAudioOutputName(file.name, trimmed),
        duration: outDuration,
        sampleRate: processed.sampleRate,
        channels: processed.channels.length,
        bitDepth,
      });
    } catch (err) {
      setError(errorMessage(err, "Could not export WAV audio."));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {!file || !audio ? (
        <FileDropzone
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm"
          label={decoding ? "Decoding audio…" : "Drop an audio file here, or click to browse"}
          hint={`MP3, WAV, M4A, OGG, FLAC or WebM up to ${AUDIO_LIMITS.maxFileBytes / 1048576} MB. Decoded in this tab and never uploaded.`}
          maxSizeMB={AUDIO_LIMITS.maxFileBytes / 1048576}
          disabled={decoding}
          onReject={setError}
          onFiles={([f]) => f && void openFile(f)}
        />
      ) : (
        <ul>
          <FileListItem
            name={file.name}
            size={file.size}
            detail={`${formatAudioTime(audio.duration)} · ${audio.sampleRate.toLocaleString("en-US")} Hz · ${audio.channels.length === 1 ? "Mono" : `${audio.channels.length} ch`}`}
            onRemove={reset}
          />
        </ul>
      )}

      <p className="text-sm text-muted-foreground">
        Outputs uncompressed PCM WAV only (16-bit or 24-bit). MP3 export is omitted because open-source MP3 encoders such as LAME use LGPL rather than an MIT-compatible licence.
      </p>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {audio && file ? (
        <>
          <Panel
            title="Trim selection"
            actions={
              <Button size="sm" variant="ghost" onClick={reset}>
                Choose another file
              </Button>
            }
          >
            <div className="border border-border bg-card p-3">
              <canvas
                ref={waveCanvas}
                width={720}
                height={120}
                role="img"
                aria-label="Waveform showing the selected audio clip"
                className="block h-28 w-full"
                data-testid="audio-waveform"
              />
            </div>

            {sourceUrl ? (
              <div className="mt-3">
                <p className="mb-1 text-xs font-medium text-muted-foreground">Original audio</p>
                <audio controls src={sourceUrl} className="w-full" />
              </div>
            ) : null}

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label={`Start: ${formatAudioTime(start)}`}>
                {(id) => (
                  <input
                    id={id}
                    type="range"
                    className="w-full accent-primary"
                    min={0}
                    max={audio.duration}
                    step={0.01}
                    value={start}
                    onChange={(e) => moveStart(Number(e.target.value))}
                  />
                )}
              </Field>
              <Field label={`End: ${formatAudioTime(end)}`}>
                {(id) => (
                  <input
                    id={id}
                    type="range"
                    className="w-full accent-primary"
                    min={0}
                    max={audio.duration}
                    step={0.01}
                    value={end}
                    onChange={(e) => moveEnd(Number(e.target.value))}
                  />
                )}
              </Field>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <NumberField
                label="Start time"
                suffix="s"
                value={String(start)}
                onChange={(v) => moveStart(num(v) || 0)}
                min={0}
                max={audio.duration}
                step={0.05}
              />
              <NumberField
                label="End time"
                suffix="s"
                value={String(end)}
                onChange={(v) => moveEnd(num(v) || audio.duration)}
                min={0}
                max={audio.duration}
                step={0.05}
              />
            </div>

            <p className="mt-3 text-sm text-muted-foreground" data-testid="audio-selection-summary">
              Selected clip: {formatAudioTime(clipDuration)} ({clipDuration.toFixed(2)} s). Estimated WAV size: about {formatFileSize(estimatedBytes)}.
            </p>
          </Panel>

          <Panel title="WAV conversion & fades">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <NumberField label="Fade in" suffix="s" value={fadeIn} onChange={(v) => (setFadeIn(v), setExported(null))} min={0} max={30} step={0.1} />
              <NumberField label="Fade out" suffix="s" value={fadeOut} onChange={(v) => (setFadeOut(v), setExported(null))} min={0} max={30} step={0.1} />
              <NumberField label="Volume gain" suffix="dB" value={gainDb} onChange={(v) => (setGainDb(v), setExported(null))} min={AUDIO_LIMITS.minGainDb} max={AUDIO_LIMITS.maxGainDb} step={1} />
              <Field label="Sample rate">
                {(id) => (
                  <Select id={id} value={sampleRateChoice} onChange={(e) => (setSampleRateChoice(e.target.value), setExported(null))}>
                    {SAMPLE_RATE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.value === "original" ? `Keep original (${audio.sampleRate.toLocaleString("en-US")} Hz)` : opt.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <SegmentedControl<ChannelMode>
                label="Channels"
                value={channelMode}
                onValueChange={(v) => (setChannelMode(v), setExported(null))}
                options={[
                  { value: "original", label: "Original" },
                  { value: "mono", label: "Mono" },
                  { value: "stereo", label: "Stereo" },
                ]}
              />
              <SegmentedControl<StringBitDepth>
                label="PCM bit depth"
                value={String(bitDepth) as StringBitDepth}
                onValueChange={(v) => (setBitDepth(Number(v) as WavBitDepth), setExported(null))}
                options={[
                  { value: "16", label: "16-bit" },
                  { value: "24", label: "24-bit" },
                ]}
              />
            </div>
          </Panel>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={exporting || clipDuration <= 0} onClick={buildWav}>
              <Play /> {exporting ? "Writing WAV…" : "Export WAV"}
            </Button>
          </div>

          {exported && outputUrl ? (
            <>
              <ResultSlab
                label="Exported WAV"
                size="md"
                value={formatFileSize(exported.blob.size)}
                note={`${exported.duration.toFixed(2)} s · ${exported.sampleRate.toLocaleString("en-US")} Hz · ${exported.channels === 1 ? "Mono" : `${exported.channels} channels`} · ${exported.bitDepth}-bit PCM WAV`}
                valueTestId="audio-wav-size"
              />
              <StatGrid>
                <Stat label="Duration" value={`${exported.duration.toFixed(2)} s`} />
                <Stat label="Sample rate" value={`${exported.sampleRate.toLocaleString("en-US")} Hz`} />
                <Stat label="Bit depth" value={`${exported.bitDepth}-bit`} />
              </StatGrid>
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">Trimmed preview</p>
                <audio controls src={outputUrl} className="w-full" />
              </div>
              <div>
                <DownloadButton data={exported.blob} filename={exported.filename} mime="audio/wav" label="Download WAV" />
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

type StringBitDepth = "16" | "24";
