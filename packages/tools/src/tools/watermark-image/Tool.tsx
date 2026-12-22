"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  DownloadButton,
  Field,
  FileDropzone,
  Input,
  SegmentedControl,
  Select,
  Stat,
  StatGrid,
  Textarea,
  Toggle,
  downloadBlob,
  formatFileSize,
} from "@toolwright/ui";
import {
  WATERMARK_ANCHORS,
  WATERMARK_FONTS,
  WATERMARK_LIMITS,
  clamp,
  createDefaultTextBox,
  createDefaultWatermarkSettings,
  nudgeTextBox,
  validateBatchCount,
  validateImageDimensions,
  validateImageSizeBytes,
  validateLogoSizeBytes,
  type OutputFormatChoice,
  type TextAlignment,
  type TextBox,
  type WatermarkAnchor,
  type WatermarkFontId,
  type WatermarkMode,
  type WatermarkPlacement,
  type WatermarkSettings,
  type WatermarkSourceKind,
} from "@toolwright/core/watermark-image";
import { loadImage, outputName, type LoadedImage } from "../../shared/image";
import { drawWatermarkedCanvas, renderWatermarkedFullRes } from "../../shared/watermark-render";
import { createZip } from "../../shared/zip";
import { ContinueWithImage, ImageHandoffBanner, useImageHandoff } from "../../shared/image-handoff-ui";

interface SourceItem {
  id: string;
  file: File;
  bytes: Uint8Array;
  loaded: LoadedImage;
}

interface ExportItem {
  id: string;
  name: string;
  originalBytes: number;
  outputBytes: number;
  width: number;
  height: number;
  blob: Blob;
  bytes: Uint8Array;
  url: string;
  metadataNote: string;
}

const SWATCHES = [
  { hex: "#ffffff", label: "White" },
  { hex: "#1b1a15", label: "Ink" },
  { hex: "#0b6b55", label: "Patina green" },
  { hex: "#d8ec4e", label: "Marker lime" },
  { hex: "#a8261d", label: "Red" },
  { hex: "#1d4ed8", label: "Blue" },
] as const;

const MAX_PREVIEW_SIDE = 960;

export default function Tool() {
  const [items, setItems] = useState<SourceItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mode, setMode] = useState<WatermarkMode>("watermark");
  const [textBoxes, setTextBoxes] = useState<TextBox[]>(() => [createDefaultTextBox("box-1", "Sample text")]);
  const [selectedBoxId, setSelectedBoxId] = useState<string>("box-1");
  const [watermark, setWatermark] = useState<WatermarkSettings>(() => createDefaultWatermarkSettings());
  const [logo, setLogo] = useState<{ name: string; loaded: LoadedImage } | null>(null);

  const [formatChoice, setFormatChoice] = useState<OutputFormatChoice>("original");
  const [quality, setQuality] = useState<number>(92);
  const [keepMetadata, setKeepMetadata] = useState<boolean>(false);

  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [exports, setExports] = useState<ExportItem[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const nextIdRef = useRef<number>(2);
  const itemsRef = useRef<SourceItem[]>([]);
  const logoRef = useRef<{ name: string; loaded: LoadedImage } | null>(null);
  const exportsRef = useRef<ExportItem[]>([]);
  const handoff = useImageHandoff((incoming) => {
    void handleAddFiles(incoming);
  });

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    logoRef.current = logo;
  }, [logo]);

  useEffect(() => {
    exportsRef.current = exports;
  }, [exports]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) item.loaded.dispose();
      logoRef.current?.loaded.dispose();
      for (const exp of exportsRef.current) URL.revokeObjectURL(exp.url);
    };
  }, []);

  const clearExports = useCallback(() => {
    setExports((prev) => {
      for (const exp of prev) URL.revokeObjectURL(exp.url);
      return [];
    });
  }, []);

  const activeItem = useMemo(
    () => items.find((i) => i.id === activeId) ?? items[0] ?? null,
    [items, activeId],
  );

  const selectedBox = useMemo(
    () => textBoxes.find((b) => b.id === selectedBoxId) ?? textBoxes[0] ?? null,
    [textBoxes, selectedBoxId],
  );

  // Redraw preview canvas whenever active image or overlay settings change.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeItem) return;
    const { width, height } = activeItem.loaded;
    const scale = Math.min(1, MAX_PREVIEW_SIDE / Math.max(width, height));
    try {
      drawWatermarkedCanvas(
        canvas,
        activeItem.loaded,
        Math.max(1, Math.round(width * scale)),
        Math.max(1, Math.round(height * scale)),
        { mode, textBoxes, watermark, logo: logo?.loaded ?? null },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not draw preview.");
    }
  }, [activeItem, mode, textBoxes, watermark, logo]);

  const handleAddFiles = async (files: File[]) => {
    setError(null);
    clearExports();
    try {
      validateBatchCount(items.length + files.length);
      const added: SourceItem[] = [];
      for (const file of files) {
        validateImageSizeBytes(file.size, file.name);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const loaded = await loadImage(file);
        try {
          validateImageDimensions(loaded.width, loaded.height);
        } catch (err) {
          loaded.dispose();
          throw err;
        }
        added.push({ id: `img-${nextIdRef.current++}`, file, bytes, loaded });
      }
      setItems((prev) => [...prev, ...added]);
      if (!activeId && added[0]) setActiveId(added[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open image.");
    }
  };

  const handleRemoveItem = (id: string) => {
    clearExports();
    setItems((prev) => {
      const target = prev.find((x) => x.id === id);
      target?.loaded.dispose();
      const next = prev.filter((x) => x.id !== id);
      if (activeId === id) setActiveId(next[0]?.id ?? null);
      return next;
    });
  };

  const handleClearAll = () => {
    handoff.dismiss();
    clearExports();
    for (const item of items) item.loaded.dispose();
    setItems([]);
    setActiveId(null);
    setError(null);
  };

  const handleLogoUpload = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    clearExports();
    try {
      validateLogoSizeBytes(file.size);
      const loaded = await loadImage(file);
      logo?.loaded.dispose();
      setLogo({ name: file.name, loaded });
      setWatermark((w) => ({ ...w, source: "logo" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load logo image.");
    }
  };

  const updateSelectedBox = (patch: Partial<TextBox>) => {
    clearExports();
    setTextBoxes((prev) => prev.map((b) => (b.id === selectedBox?.id ? { ...b, ...patch } : b)));
  };

  const addTextBox = () => {
    if (textBoxes.length >= WATERMARK_LIMITS.maxTextBoxes) {
      setError(`Up to ${WATERMARK_LIMITS.maxTextBoxes} text boxes are supported.`);
      return;
    }
    clearExports();
    const id = `box-${nextIdRef.current++}`;
    const offset = ((textBoxes.length % 5) - 2) * 0.06;
    const box = {
      ...createDefaultTextBox(id, `Text ${textBoxes.length + 1}`),
      x: clamp(0.5 + offset, 0.1, 0.9),
      y: clamp(0.5 + offset, 0.1, 0.9),
    };
    setTextBoxes((prev) => [...prev, box]);
    setSelectedBoxId(id);
  };

  const removeTextBox = (id: string) => {
    clearExports();
    setTextBoxes((prev) => {
      const next = prev.filter((b) => b.id !== id);
      if (next.length === 0) {
        const fresh = createDefaultTextBox(`box-${nextIdRef.current++}`, "");
        setSelectedBoxId(fresh.id);
        return [fresh];
      }
      if (selectedBoxId === id) setSelectedBoxId(next[0]!.id);
      return next;
    });
  };

  const updatePositionFromPointer = (clientX: number, clientY: number, boxId: string) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.round(clamp((clientX - rect.left) / rect.width, 0, 1) * 1000) / 1000;
    const y = Math.round(clamp((clientY - rect.top) / rect.height, 0, 1) * 1000) / 1000;
    clearExports();
    setTextBoxes((prev) => prev.map((b) => (b.id === boxId ? { ...b, x, y } : b)));
  };

  const handleBoxKeyDown = (e: React.KeyboardEvent, box: TextBox) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    let dx = 0;
    let dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else return;
    e.preventDefault();
    clearExports();
    setTextBoxes((prev) => prev.map((b) => (b.id === box.id ? nudgeTextBox(b, dx, dy) : b)));
  };

  const handleApplyAndExport = async () => {
    if (items.length === 0) return;
    if (mode === "watermark" && watermark.source === "logo" && !logo) {
      setError("Upload a logo image or switch the watermark source to Text.");
      return;
    }
    setError(null);
    setBusy(true);
    clearExports();
    try {
      const results: ExportItem[] = [];
      for (const item of items) {
        const rendered = await renderWatermarkedFullRes(
          item.loaded,
          item.bytes,
          item.file.type,
          { mode, textBoxes, watermark, logo: logo?.loaded ?? null },
          formatChoice,
          quality / 100,
          keepMetadata,
        );
        const url = typeof URL.createObjectURL === "function" ? URL.createObjectURL(rendered.blob) : "";
        results.push({
          id: item.id,
          name: outputName(item.file.name, rendered.mime, mode === "watermark" ? "-watermarked" : "-text"),
          originalBytes: item.file.size,
          outputBytes: rendered.bytes.length,
          width: rendered.width,
          height: rendered.height,
          blob: rendered.blob,
          bytes: rendered.bytes,
          url,
          metadataNote: rendered.metadataNote,
        });
      }
      setExports(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export images.");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadZip = () => {
    if (exports.length === 0) return;
    const zipBytes = createZip(exports.map((e) => ({ name: e.name, data: e.bytes })));
    downloadBlob(new Blob([zipBytes as BlobPart], { type: "application/zip" }), "watermarked-images.zip");
  };

  const totalOriginal = useMemo(() => exports.reduce((sum, e) => sum + e.originalBytes, 0), [exports]);
  const totalOutput = useMemo(() => exports.reduce((sum, e) => sum + e.outputBytes, 0), [exports]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Mode"
          value={mode}
          onValueChange={(v) => {
            clearExports();
            setMode(v);
          }}
          options={[
            { value: "watermark", label: "Watermark" },
            { value: "text", label: "Text boxes" },
          ]}
        />
        {items.length > 0 ? (
          <Button variant="ghost" size="sm" onClick={handleClearAll}>
            Clear images ({items.length})
          </Button>
        ) : null}
      </div>

      <ImageHandoffBanner state={handoff} onClear={handleClearAll} />
      <FileDropzone
        accept="image/jpeg,image/png,image/webp"
        multiple
        onFiles={(files) => {
          handoff.dismiss();
          void handleAddFiles(files);
        }}
        label={items.length > 0 ? "Add more images to this batch" : "Drop JPG, PNG or WebP images here"}
        hint={`Up to ${WATERMARK_LIMITS.maxBatchFiles} images, ${Math.round(WATERMARK_LIMITS.maxFileBytes / (1024 * 1024))} MB each. Processed locally at full resolution.`}
      />

      {error ? <Alert tone="error">{error}</Alert> : null}

      {activeItem ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          {/* Preview column */}
          <div className="flex flex-col gap-3">
            {items.length > 1 ? (
              <div className="flex flex-wrap items-center gap-2 border border-border bg-card p-2">
                <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                  Preview ({items.length} files):
                </span>
                {items.map((item) => (
                  <div key={item.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setActiveId(item.id)}
                      className={`border px-2 py-1 text-xs ${
                        item.id === activeItem.id
                          ? "border-foreground bg-marker font-medium text-marker-foreground"
                          : "border-border bg-background text-foreground hover:bg-muted"
                      }`}
                    >
                      {item.file.name} ({item.loaded.width}×{item.loaded.height})
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() => handleRemoveItem(item.id)}
                      className="border border-border px-1.5 py-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="border border-border bg-muted p-3">
              <div
                ref={stageRef}
                className="relative mx-auto w-fit select-none"
                onPointerMove={(e) => {
                  if (draggingId) updatePositionFromPointer(e.clientX, e.clientY, draggingId);
                }}
                onPointerUp={() => setDraggingId(null)}
                onPointerCancel={() => setDraggingId(null)}
              >
                <canvas
                  ref={canvasRef}
                  aria-label={`Preview of ${activeItem.file.name}`}
                  className="block max-h-[520px] max-w-full border border-border"
                />
                {mode === "text"
                  ? textBoxes.map((box, index) => {
                      const isSelected = box.id === selectedBox?.id;
                      return (
                        <button
                          key={box.id}
                          type="button"
                          aria-label={`Move text box ${index + 1} with arrow keys or drag`}
                          style={{
                            left: `${box.x * 100}%`,
                            top: `${box.y * 100}%`,
                            transform: "translate(-50%, -50%)",
                          }}
                          onPointerDown={(e) => {
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setSelectedBoxId(box.id);
                            setDraggingId(box.id);
                          }}
                          onClick={() => setSelectedBoxId(box.id)}
                          onKeyDown={(e) => handleBoxKeyDown(e, box)}
                          className={`absolute flex h-7 min-w-7 cursor-move items-center justify-center border px-1.5 font-mono text-xs ${
                            isSelected
                              ? "border-foreground bg-marker text-marker-foreground"
                              : "border-foreground bg-card text-foreground opacity-80 hover:opacity-100"
                          }`}
                        >
                          {index + 1}
                        </button>
                      );
                    })
                  : null}
              </div>
              <p className="mt-2 font-mono text-xs text-muted-foreground">
                {activeItem.file.name} · {activeItem.loaded.width} × {activeItem.loaded.height} px · {formatFileSize(activeItem.file.size)}
                {mode === "text" ? " · Drag a numbered handle or focus it and press arrow keys (Shift for larger steps)." : ""}
              </p>
            </div>
          </div>

          {/* Controls column */}
          <div className="flex flex-col gap-4 border border-border bg-card p-4">
            {mode === "watermark" ? (
              <>
                <SegmentedControl
                  label="Watermark source"
                  value={watermark.source}
                  onValueChange={(source: WatermarkSourceKind) => {
                    clearExports();
                    setWatermark((w) => ({ ...w, source }));
                  }}
                  options={[
                    { value: "text", label: "Text" },
                    { value: "logo", label: "Logo image" },
                  ]}
                />

                <SegmentedControl
                  label="Placement"
                  value={watermark.placement}
                  onValueChange={(placement: WatermarkPlacement) => {
                    clearExports();
                    setWatermark((w) => ({ ...w, placement }));
                  }}
                  options={[
                    { value: "single", label: "Single corner" },
                    { value: "tiled", label: "Repeating tiles" },
                  ]}
                />

                {watermark.source === "text" ? (
                  <>
                    <Field label="Watermark text">
                      {(id) => (
                        <Input
                          id={id}
                          value={watermark.text}
                          maxLength={WATERMARK_LIMITS.maxTextLength}
                          onChange={(e) => {
                            clearExports();
                            setWatermark((w) => ({ ...w, text: e.target.value }));
                          }}
                          placeholder="© Studio Name"
                        />
                      )}
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Font">
                        {(id) => (
                          <Select
                            id={id}
                            value={watermark.font}
                            onChange={(e) => {
                              clearExports();
                              setWatermark((w) => ({ ...w, font: e.target.value as WatermarkFontId }));
                            }}
                          >
                            {WATERMARK_FONTS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                      <Field label="Text colour">
                        {(id) => (
                          <div className="flex items-center gap-2">
                            <input
                              id={id}
                              type="color"
                              value={watermark.color}
                              onChange={(e) => {
                                clearExports();
                                setWatermark((w) => ({ ...w, color: e.target.value }));
                              }}
                              className="h-10 w-11 cursor-pointer border border-border bg-background p-0.5"
                            />
                            <div className="flex flex-wrap gap-1">
                              {SWATCHES.map((s) => (
                                <button
                                  key={s.hex}
                                  type="button"
                                  aria-label={`Set watermark colour to ${s.label}`}
                                  onClick={() => {
                                    clearExports();
                                    setWatermark((w) => ({ ...w, color: s.hex }));
                                  }}
                                  style={{ backgroundColor: s.hex }}
                                  className="h-6 w-6 border border-foreground"
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </Field>
                    </div>
                    <Toggle
                      label="Dark outline behind text for legibility"
                      checked={watermark.outline}
                      onCheckedChange={(outline) => {
                        clearExports();
                        setWatermark((w) => ({ ...w, outline }));
                      }}
                    />
                  </>
                ) : (
                  <div className="flex flex-col gap-2">
                    <FileDropzone
                      accept="image/png,image/webp,image/svg+xml,image/jpeg"
                      onFiles={handleLogoUpload}
                      label={logo ? `Logo: ${logo.name}` : "Drop a logo image (PNG or SVG recommended)"}
                      hint="Transparent PNG or SVG logos blend cleanly over photos."
                    />
                    {logo ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          clearExports();
                          logo.loaded.dispose();
                          setLogo(null);
                        }}
                      >
                        Remove logo
                      </Button>
                    ) : null}
                  </div>
                )}

                {watermark.placement === "single" ? (
                  <>
                    <Field label="Corner or position">
                      {(id) => (
                        <Select
                          id={id}
                          value={watermark.anchor}
                          onChange={(e) => {
                            clearExports();
                            setWatermark((w) => ({ ...w, anchor: e.target.value as WatermarkAnchor }));
                          }}
                        >
                          {WATERMARK_ANCHORS.map((a) => (
                            <option key={a.value} value={a.value}>
                              {a.label}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                    <Field label={`Edge margin (${watermark.marginPct}%)`}>
                      {(id) => (
                        <input
                          id={id}
                          type="range"
                          min={0}
                          max={25}
                          value={watermark.marginPct}
                          onChange={(e) => {
                            clearExports();
                            setWatermark((w) => ({ ...w, marginPct: Number(e.target.value) }));
                          }}
                          className="w-full accent-primary"
                        />
                      )}
                    </Field>
                  </>
                ) : (
                  <>
                    <Field label={`Tile spacing (${watermark.tileSpacingPct}%)`}>
                      {(id) => (
                        <input
                          id={id}
                          type="range"
                          min={10}
                          max={100}
                          value={watermark.tileSpacingPct}
                          onChange={(e) => {
                            clearExports();
                            setWatermark((w) => ({ ...w, tileSpacingPct: Number(e.target.value) }));
                          }}
                          className="w-full accent-primary"
                        />
                      )}
                    </Field>
                    <Toggle
                      label="Stagger alternating rows"
                      checked={watermark.tileStagger}
                      onCheckedChange={(tileStagger) => {
                        clearExports();
                        setWatermark((w) => ({ ...w, tileStagger }));
                      }}
                    />
                  </>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={`Scale (${watermark.scalePct}%)`}>
                    {(id) => (
                      <input
                        id={id}
                        type="range"
                        min={2}
                        max={40}
                        value={watermark.scalePct}
                        onChange={(e) => {
                          clearExports();
                          setWatermark((w) => ({ ...w, scalePct: Number(e.target.value) }));
                        }}
                        className="w-full accent-primary"
                      />
                    )}
                  </Field>
                  <Field label={`Opacity (${Math.round(watermark.opacity * 100)}%)`}>
                    {(id) => (
                      <input
                        id={id}
                        type="range"
                        min={5}
                        max={100}
                        value={Math.round(watermark.opacity * 100)}
                        onChange={(e) => {
                          clearExports();
                          setWatermark((w) => ({ ...w, opacity: Number(e.target.value) / 100 }));
                        }}
                        className="w-full accent-primary"
                      />
                    )}
                  </Field>
                </div>

                <Field label={`Rotation (${watermark.rotation}°)`}>
                  {(id) => (
                    <input
                      id={id}
                      type="range"
                      min={-180}
                      max={180}
                      value={watermark.rotation}
                      onChange={(e) => {
                        clearExports();
                        setWatermark((w) => ({ ...w, rotation: Number(e.target.value) }));
                      }}
                      className="w-full accent-primary"
                    />
                  )}
                </Field>
              </>
            ) : selectedBox ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {textBoxes.map((b, i) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBoxId(b.id)}
                        className={`border px-2.5 py-1 font-mono text-xs ${
                          b.id === selectedBox.id
                            ? "border-foreground bg-marker text-marker-foreground"
                            : "border-border bg-background text-foreground hover:bg-muted"
                        }`}
                      >
                        Box {i + 1}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={addTextBox}>
                      Add text box
                    </Button>
                    {textBoxes.length > 1 ? (
                      <Button variant="ghost" size="sm" onClick={() => removeTextBox(selectedBox.id)}>
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </div>

                <Field label="Text">
                  {(id) => (
                    <Textarea
                      id={id}
                      rows={2}
                      value={selectedBox.text}
                      maxLength={WATERMARK_LIMITS.maxTextLength}
                      onChange={(e) => updateSelectedBox({ text: e.target.value })}
                      placeholder="Type text to place on the image."
                    />
                  )}
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Font">
                    {(id) => (
                      <Select
                        id={id}
                        value={selectedBox.font}
                        onChange={(e) => updateSelectedBox({ font: e.target.value as WatermarkFontId })}
                      >
                        {WATERMARK_FONTS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="Alignment">
                    {(id) => (
                      <Select
                        id={id}
                        value={selectedBox.align}
                        onChange={(e) => updateSelectedBox({ align: e.target.value as TextAlignment })}
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </Select>
                    )}
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Horizontal position (%)">
                    {(id) => (
                      <Input
                        id={id}
                        type="number"
                        min={0}
                        max={100}
                        value={Math.round(selectedBox.x * 100)}
                        onChange={(e) => updateSelectedBox({ x: clamp(Number(e.target.value) / 100, 0, 1) })}
                      />
                    )}
                  </Field>
                  <Field label="Vertical position (%)">
                    {(id) => (
                      <Input
                        id={id}
                        type="number"
                        min={0}
                        max={100}
                        value={Math.round(selectedBox.y * 100)}
                        onChange={(e) => updateSelectedBox({ y: clamp(Number(e.target.value) / 100, 0, 1) })}
                      />
                    )}
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={`Size (${selectedBox.sizePct}%)`}>
                    {(id) => (
                      <input
                        id={id}
                        type="range"
                        min={2}
                        max={25}
                        value={selectedBox.sizePct}
                        onChange={(e) => updateSelectedBox({ sizePct: Number(e.target.value) })}
                        className="w-full accent-primary"
                      />
                    )}
                  </Field>
                  <Field label={`Opacity (${Math.round(selectedBox.opacity * 100)}%)`}>
                    {(id) => (
                      <input
                        id={id}
                        type="range"
                        min={5}
                        max={100}
                        value={Math.round(selectedBox.opacity * 100)}
                        onChange={(e) => updateSelectedBox({ opacity: Number(e.target.value) / 100 })}
                        className="w-full accent-primary"
                      />
                    )}
                  </Field>
                </div>

                <Field label={`Rotation (${selectedBox.rotation}°)`}>
                  {(id) => (
                    <input
                      id={id}
                      type="range"
                      min={-180}
                      max={180}
                      value={selectedBox.rotation}
                      onChange={(e) => updateSelectedBox({ rotation: Number(e.target.value) })}
                      className="w-full accent-primary"
                    />
                  )}
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Text colour">
                    {(id) => (
                      <div className="flex items-center gap-2">
                        <input
                          id={id}
                          type="color"
                          value={selectedBox.color}
                          onChange={(e) => updateSelectedBox({ color: e.target.value })}
                          className="h-10 w-11 cursor-pointer border border-border bg-background p-0.5"
                        />
                        <div className="flex flex-wrap gap-1">
                          {SWATCHES.map((s) => (
                            <button
                              key={s.hex}
                              type="button"
                              aria-label={`Set text colour to ${s.label}`}
                              onClick={() => updateSelectedBox({ color: s.hex })}
                              style={{ backgroundColor: s.hex }}
                              className="h-6 w-6 border border-foreground"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </Field>
                  <Field label="Outline colour">
                    {(id) => (
                      <input
                        id={id}
                        type="color"
                        value={selectedBox.outlineColor}
                        disabled={!selectedBox.outline}
                        onChange={(e) => updateSelectedBox({ outlineColor: e.target.value })}
                        className="h-10 w-11 cursor-pointer border border-border bg-background p-0.5 disabled:opacity-40"
                      />
                    )}
                  </Field>
                </div>

                <Toggle
                  label="Text outline"
                  checked={selectedBox.outline}
                  onCheckedChange={(outline) => updateSelectedBox({ outline })}
                />
              </>
            ) : null}

            {/* Output settings */}
            <div className="border-t border-border pt-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Output format">
                  {(id) => (
                    <Select
                      id={id}
                      value={formatChoice}
                      onChange={(e) => {
                        clearExports();
                        setFormatChoice(e.target.value as OutputFormatChoice);
                      }}
                    >
                      <option value="original">Keep original format</option>
                      <option value="image/jpeg">JPEG (.jpg)</option>
                      <option value="image/png">PNG (.png)</option>
                      <option value="image/webp">WebP (.webp)</option>
                    </Select>
                  )}
                </Field>
                <Field label={`JPEG / WebP quality (${quality}%)`}>
                  {(id) => (
                    <input
                      id={id}
                      type="range"
                      min={50}
                      max={100}
                      value={quality}
                      onChange={(e) => {
                        clearExports();
                        setQuality(Number(e.target.value));
                      }}
                      className="w-full accent-primary"
                    />
                  )}
                </Field>
              </div>

              <div className="mt-3">
                <Toggle
                  label="Keep photo metadata (off by default: strips EXIF and GPS)"
                  checked={keepMetadata}
                  onCheckedChange={(v) => {
                    clearExports();
                    setKeepMetadata(v);
                  }}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Metadata is stripped by default for privacy. Turning this on copies EXIF, IPTC and ICC segments when keeping JPEG as JPEG or PNG as PNG.
                </p>
              </div>
            </div>

            <Button onClick={handleApplyAndExport} disabled={busy}>
              {busy
                ? "Rendering full resolution…"
                : items.length > 1
                  ? `Apply to all ${items.length} images`
                  : "Render full-resolution image"}
            </Button>

            <p className="text-xs text-muted-foreground">
              A visible watermark discourages casual reuse; it does not prevent copying and can be cropped or edited out. Re-encoding an image with text or a watermark can increase its file size.
            </p>
          </div>
        </div>
      ) : null}

      {exports.length > 0 ? (
        <div className="flex flex-col gap-4 border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">
              {exports.length === 1 ? "Ready to download" : `${exports.length} images ready`}
            </h2>
            {exports.length === 1 ? (
              <DownloadButton
                data={exports[0]!.blob}
                filename={exports[0]!.name}
                mime={exports[0]!.blob.type}
                label={`Download ${exports[0]!.name}`}
              />
            ) : (
              <Button onClick={handleDownloadZip}>Download all as ZIP ({exports.length})</Button>
            )}
          </div>

          <StatGrid>
            <Stat label="Original size" value={formatFileSize(totalOriginal)} />
            <Stat label="Output size" value={formatFileSize(totalOutput)} />
            <Stat
              label="Resolution"
              value={exports.length === 1 ? `${exports[0]!.width} × ${exports[0]!.height} px` : `${exports.length} files`}
            />
          </StatGrid>

          <p className="text-xs text-muted-foreground">{exports[0]!.metadataNote}</p>
          <ContinueWithImage
            items={exports.map((e) => ({ name: e.name, bytes: e.bytes, mime: e.blob.type }))}
          />

          {exports.length > 1 ? (
            <ul className="divide-y divide-border border border-border">
              {exports.map((exp) => (
                <li key={exp.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div>
                    <span className="font-mono text-xs">{exp.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {exp.width}×{exp.height} · {formatFileSize(exp.originalBytes)} → {formatFileSize(exp.outputBytes)}
                    </span>
                  </div>
                  <DownloadButton data={exp.blob} filename={exp.name} mime={exp.blob.type} label="Download" />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
