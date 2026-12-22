"use client";

import { useMemo, useRef, useState } from "react";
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
  checkDecodedAudioSize,
  clampAudioRange,
  computeWaveformPeaks,
  estimateWavBytes,
  formatAudioTime,
  maxAudioSeconds,
  renderWav,
  type ChannelMode,
  type WavBitDepth,
} from "@toolwright/core/audio-trimmer";
import { probeAudio } from "@toolwright/core/audio-probe";
import { checkOpenMemory } from "@toolwright/core/file-limits";
import { BigFileQuestion, deviceHint, useBigFileGate } from "../../shared/big-file";
import { createBlobWriter } from "../../shared/blob-writer";
import { errorMessage } from "../../shared/format";
import { NumberField, num } from "../../shared/number-field";
import { useIncomingFileHandoff } from "../../shared/pdf-handoff";
import { readInto } from "../../shared/read-into";
import { useObjectUrl } from "../../shared/svg-preview";

interface DecodedAudio {
  /** The browser's own memory of the decoded sound, not a copy. */
  channels: Float32Array[];
  sampleRate: number;
  duration: number;
  peaks: number[];
  /** True when `sampleRate` is the rate the file itself is stored at, false when it is the rate this device decodes at. */
  ownRate: boolean;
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
const WAVE_WIDTH = 720;
const WAVE_HEIGHT = 120;
/** How many minutes of CD-rate sound fit in the decoded-memory limit, for the hint under the drop box. */
const STEREO_MINUTES = Math.floor(maxAudioSeconds(44_100, 2) / 60);
const MONO_MINUTES = Math.floor(maxAudioSeconds(44_100, 1) / 60);

const SAMPLE_RATE_OPTIONS = [
  { value: "original", label: "Keep original" },
  { value: "48000", label: "48,000 Hz (studio/video)" },
  { value: "44100", label: "44,100 Hz (CD)" },
  { value: "22050", label: "22,050 Hz (smaller)" },
  { value: "16000", label: "16,000 Hz (voice)" },
] as const;

/** How long the page may stand still while it writes a WAV. */
const BUSY_MS = 80;

/**
 * A context to decode in. `decodeAudioData` resamples to the rate of its context, so when the file's own rate is known an
 * offline context at that rate keeps the samples as they are. Without a known rate, or when the browser refuses that
 * rate, a normal context decodes at the device's rate.
 */
function openDecodingContext(rate: number | null): { ctx: BaseAudioContext; close: () => void } | null {
  if (typeof window === "undefined") return null;
  const prefixed = window as unknown as { webkitAudioContext?: typeof AudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
  const Offline = (window.OfflineAudioContext as typeof OfflineAudioContext | undefined) ?? prefixed.webkitOfflineAudioContext;
  if (rate !== null && Offline) {
    try {
      return { ctx: new Offline(1, 1, rate), close: () => undefined };
    } catch {
      // This browser does not make a context at this rate, so the device's rate is used instead.
    }
  }
  const Live = (window.AudioContext as typeof AudioContext | undefined) ?? prefixed.webkitAudioContext;
  if (!Live) return null;
  const ctx = new Live();
  return { ctx, close: () => void ctx.close().catch(() => undefined) };
}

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
  const exportToken = useRef(0);
  const gate = useBigFileGate();
  const sourceUrl = useObjectUrl(file);
  const outputUrl = useObjectUrl(exported?.blob ?? null);

  /** Also stops an export, because its settings are not the ones on the page any more. */
  function dropExport() {
    exportToken.current++;
    setExporting(false);
    setExported(null);
  }

  async function openFile(next: File) {
    const problem = checkAudioFile(next.size, next.name);
    if (problem) {
      setError(problem);
      return;
    }

    const token = ++loadToken.current;
    setFile(next);
    setAudio(null);
    dropExport();
    setError(null);
    gate.dismiss();
    setDecoding(true);

    try {
      const bytes = await readInto(next, new Uint8Array(next.size));
      if (token !== loadToken.current) return;

      // The header says what rate the file is stored at, and for some formats how long it is, before anything is decoded.
      const probe = probeAudio(bytes);
      if (probe?.durationSeconds !== undefined) {
        const frames = probe.durationSeconds * probe.sampleRate;
        const tooLong = checkDecodedAudioSize(frames, probe.channels, probe.sampleRate);
        if (tooLong) throw new Error(tooLong);
        const { warn } = checkOpenMemory(frames * probe.channels * 4, AUDIO_LIMITS.warnDecodedBytes, deviceHint());
        if (warn) {
          setFile(null);
          setDecoding(false);
          gate.ask(warn, () => void decode(next, bytes, probe));
          return;
        }
      }
      await decode(next, bytes, probe);
    } catch (err) {
      if (token === loadToken.current) {
        setFile(null);
        setDecoding(false);
        setError(errorMessage(err, "This file could not be read."));
      }
    }
  }

  /** Takes the memory of `bytes` away. */
  async function decode(next: File, bytes: Uint8Array<ArrayBuffer>, probe: ReturnType<typeof probeAudio>) {
    const token = ++loadToken.current;
    setFile(next);
    setDecoding(true);
    let closeContext: (() => void) | null = null;
    try {
      const context = openDecodingContext(probe?.sampleRate ?? null);
      if (!context) throw new Error("This browser cannot decode audio with the Web Audio API.");
      closeContext = context.close;
      let decoded: AudioBuffer;
      try {
        decoded = await context.ctx.decodeAudioData(bytes.buffer);
      } catch {
        throw new Error(`This browser could not decode “${next.name}”. Try WAV, MP3, OGG, M4A or FLAC.`);
      }
      if (token !== loadToken.current) return;

      if (decoded.length === 0 || decoded.numberOfChannels === 0) {
        throw new Error("This audio file contains no sound samples.");
      }
      const tooLong = checkDecodedAudioSize(decoded.length, decoded.numberOfChannels, decoded.sampleRate);
      if (tooLong) throw new Error(tooLong);

      const channels = Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c));
      const peaks = computeWaveformPeaks(channels, PEAKS_BUCKETS);
      const duration = decoded.duration;
      const range = clampAudioRange(0, duration, duration);
      setStart(range.start);
      setEnd(range.end);
      setAudio({ channels, sampleRate: decoded.sampleRate, duration, peaks, ownRate: probe !== null && decoded.sampleRate === probe.sampleRate });
    } catch (err) {
      if (token === loadToken.current) {
        setFile(null);
        setError(errorMessage(err, `This browser could not decode “${next.name}”. Try WAV, MP3, OGG, M4A or FLAC.`));
      }
    } finally {
      closeContext?.();
      if (token === loadToken.current) setDecoding(false);
    }
  }

  function reset() {
    loadToken.current++;
    gate.dismiss();
    setFile(null);
    setAudio(null);
    dropExport();
    setError(null);
    setDecoding(false);
    setFadeIn("0");
    setFadeOut("0");
    setGainDb("0");
    setChannelMode("original");
    setSampleRateChoice("original");
    setBitDepth(16);
  }

  useIncomingFileHandoff(([first]) => {
    if (first) void openFile(first);
  }, { maxMB: AUDIO_LIMITS.maxFileBytes / 1048576, onReject: setError });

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

  // The waveform is an SVG whose bars take their colour from the theme, so it follows a switch between light and dark.
  const startRatio = audio && audio.duration > 0 ? start / audio.duration : 0;
  const endRatio = audio && audio.duration > 0 ? end / audio.duration : 1;

  function moveStart(nextStart: number) {
    if (!audio) return;
    const clamped = clampAudioRange(nextStart, end, audio.duration);
    setStart(clamped.start);
    setEnd(clamped.end);
    dropExport();
  }

  function moveEnd(nextEnd: number) {
    if (!audio) return;
    const clamped = clampAudioRange(start, nextEnd, audio.duration);
    setStart(clamped.start);
    setEnd(clamped.end);
    dropExport();
  }

  async function buildWav() {
    if (!audio || !file || exporting) return;
    const token = ++exportToken.current;
    setExporting(true);
    setError(null);
    try {
      const fadeInSec = Math.max(0, num(fadeIn) || 0);
      const fadeOutSec = Math.max(0, num(fadeOut) || 0);
      const gain = Number.isFinite(num(gainDb)) ? num(gainDb) : 0;
      const wav = createBlobWriter();
      const run = renderWav(audio.channels, audio.sampleRate, {
        startSec: start,
        endSec: end,
        fadeInSec,
        fadeOutSec,
        gainDb: gain,
        channelMode,
        targetSampleRate: targetRate,
        bitDepth,
      });
      let since = performance.now();
      let step = run.next();
      for (; !step.done; step = run.next()) {
        wav.write(step.value);
        if (performance.now() - since < BUSY_MS) continue;
        await new Promise((resolve) => setTimeout(resolve));
        if (token !== exportToken.current) return;
        since = performance.now();
      }
      const { durationSeconds, sampleRate, channels } = step.value;
      const trimmed = start > 0.01 || end < audio.duration - 0.01;
      setExported({ blob: wav.finish("audio/wav"), filename: buildAudioOutputName(file.name, trimmed), duration: durationSeconds, sampleRate, channels, bitDepth });
    } catch (err) {
      setError(errorMessage(err, "Could not export WAV audio."));
    }
    setExporting(false);
  }

  return (
    <div className="flex flex-col gap-5">
      {!file || !audio ? (
        <FileDropzone
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm"
          label={decoding ? "Decoding audio…" : "Drop an audio file here, or click to browse"}
          hint={`MP3, WAV, M4A, OGG, FLAC or WebM up to ${AUDIO_LIMITS.maxFileBytes / 1048576} MB and about ${STEREO_MINUTES} minutes of stereo sound (${MONO_MINUTES} of mono). Decoded in this tab and never uploaded.`}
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
            detail={`${formatAudioTime(audio.duration)} · ${audio.ownRate ? "" : "decoded at "}${audio.sampleRate.toLocaleString("en-US")} Hz · ${audio.channels.length === 1 ? "Mono" : `${audio.channels.length} ch`}`}
            onRemove={reset}
          />
        </ul>
      )}

      <BigFileQuestion gate={gate} />

      <p className="text-sm text-muted-foreground">
        Saves uncompressed PCM WAV only (16-bit or 24-bit). It does not make MP3 files.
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
              <svg
                viewBox={`0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}`}
                preserveAspectRatio="none"
                role="img"
                aria-label="Waveform showing the selected audio clip"
                className="block h-28 w-full"
                data-testid="audio-waveform"
              >
                {audio.peaks.map((amp, i) => {
                  const step = WAVE_WIDTH / audio.peaks.length;
                  const position = (i + 0.5) / audio.peaks.length;
                  const selected = position >= startRatio && position <= endRatio;
                  const barHeight = Math.max(2, amp * (WAVE_HEIGHT - 12));
                  return (
                    <rect
                      key={i}
                      x={i * step}
                      y={(WAVE_HEIGHT - barHeight) / 2}
                      width={Math.max(1, step - 1)}
                      height={barHeight}
                      fill="currentColor"
                      fillOpacity={selected ? 1 : 0.35}
                      className={selected ? "text-primary" : "text-muted-foreground"}
                    />
                  );
                })}
              </svg>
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
              <NumberField label="Fade in" suffix="s" value={fadeIn} onChange={(v) => (setFadeIn(v), dropExport())} min={0} max={30} step={0.1} />
              <NumberField label="Fade out" suffix="s" value={fadeOut} onChange={(v) => (setFadeOut(v), dropExport())} min={0} max={30} step={0.1} />
              <NumberField label="Volume gain" suffix="dB" value={gainDb} onChange={(v) => (setGainDb(v), dropExport())} min={AUDIO_LIMITS.minGainDb} max={AUDIO_LIMITS.maxGainDb} step={1} />
              <Field label="Sample rate">
                {(id) => (
                  <Select id={id} value={sampleRateChoice} onChange={(e) => (setSampleRateChoice(e.target.value), dropExport())}>
                    {SAMPLE_RATE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.value === "original" ? `${audio.ownRate ? "Keep original" : "Keep decoded rate"} (${audio.sampleRate.toLocaleString("en-US")} Hz)` : opt.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <SegmentedControl<ChannelMode>
                label="Channels"
                value={channelMode}
                onValueChange={(v) => (setChannelMode(v), dropExport())}
                options={[
                  { value: "original", label: "Original" },
                  { value: "mono", label: "Mono" },
                  { value: "stereo", label: "Stereo" },
                ]}
              />
              <SegmentedControl<StringBitDepth>
                label="PCM bit depth"
                value={String(bitDepth) as StringBitDepth}
                onValueChange={(v) => (setBitDepth(Number(v) as WavBitDepth), dropExport())}
                options={[
                  { value: "16", label: "16-bit" },
                  { value: "24", label: "24-bit" },
                ]}
              />
            </div>
            {audio.ownRate ? null : (
              <p className="mt-3 text-sm text-muted-foreground" data-testid="audio-rate-note">
                For this format the file&apos;s own sample rate is not read. The browser decoded it at this device&apos;s rate, {audio.sampleRate.toLocaleString("en-US")} Hz.
              </p>
            )}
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
