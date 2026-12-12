"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Select } from "@toolwright/ui";
import {
  canHandOff,
  currentToolSlug,
  getImageHandoffTarget,
  handOffImages,
  normalizeImageMime,
  resolveImageHandoffTargets,
  takeFileHandoff,
  targetAcceptsMime,
  type HandoffFile,
} from "./image-handoff";

export interface ImageHandoffNotice {
  fromName: string;
  count: number;
  fileNames: string[];
  skippedCount: number;
}

export interface UseImageHandoffState {
  /** Present when files were loaded from another tool. */
  incoming: ImageHandoffNotice | null;
  /** Present when a handed-off file had a MIME type this tool cannot accept. */
  unsupported: string | null;
  /** Dismisses the incoming/unsupported banner. */
  dismiss: () => void;
}

/**
 * Picks up an in-memory image/SVG hand-off once on mount for the current tool page.
 * Validates MIME compatibility and reports unsupported types clearly instead of failing silently.
 */
export function useImageHandoff(
  onReceive: (files: File[]) => void,
  options: { slug?: string; enabled?: boolean } = {},
): UseImageHandoffState {
  const { enabled = true } = options;
  const [incoming, setIncoming] = useState<ImageHandoffNotice | null>(null);
  const [unsupported, setUnsupported] = useState<string | null>(null);
  const receiveRef = useRef(onReceive);
  useEffect(() => {
    receiveRef.current = onReceive;
  });

  useEffect(() => {
    if (!enabled) return;
    const slug = options.slug ?? currentToolSlug();
    if (!slug) return;
    const payload = takeFileHandoff(slug, (p) => p.files[0]?.mime !== "application/pdf");
    if (!payload || payload.files.length === 0) return;

    const target = getImageHandoffTarget(slug);
    const fromName = payload.fromName ?? payload.fromSlug ?? "previous tool";

    const accepted: File[] = [];
    const rejectedNames: string[] = [];
    for (const item of payload.files) {
      const mime = normalizeImageMime(item.mime, item.name);
      if (!target || targetAcceptsMime(target, mime, item.name)) {
        accepted.push(new File([item.bytes as Uint8Array<ArrayBuffer>], item.name, { type: mime }));
      } else {
        rejectedNames.push(`${item.name} (${mime})`);
      }
    }

    if (accepted.length === 0) {
      const expected = target?.acceptedLabel ?? "compatible image files";
      setUnsupported(
        `Could not open ${rejectedNames.join(", ")} from ${fromName}: this tool accepts ${expected}.`,
      );
      return;
    }

    const toDeliver = target && !target.multiple ? [accepted[0]!] : accepted;
    const skippedCount = payload.files.length - toDeliver.length;
    setIncoming({
      fromName,
      count: toDeliver.length,
      fileNames: toDeliver.map((f) => f.name),
      skippedCount,
    });
    receiveRef.current(toDeliver);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on mount
  }, []);

  return {
    incoming,
    unsupported,
    dismiss: () => {
      setIncoming(null);
      setUnsupported(null);
    },
  };
}

/**
 * Renders the "Loaded from <Tool>" banner with a Clear action, or an unsupported-type alert.
 */
export function ImageHandoffBanner({
  state,
  onClear,
}: {
  state: UseImageHandoffState;
  onClear?: () => void;
}) {
  if (state.unsupported) {
    return (
      <Alert tone="warning" title="Unsupported file from hand-off">
        {state.unsupported}
      </Alert>
    );
  }
  if (!state.incoming) return null;
  const label =
    state.incoming.count === 1
      ? `Loaded ${state.incoming.fileNames[0]} from ${state.incoming.fromName}.`
      : `Loaded ${state.incoming.count} images from ${state.incoming.fromName}.`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border border-l-4 border-border border-l-primary bg-card px-3.5 py-2 text-sm">
      <span>
        {label}
        {state.incoming.skippedCount > 0
          ? ` (${state.incoming.skippedCount} additional file${state.incoming.skippedCount === 1 ? "" : "s"} skipped because this tool works on one image at a time.)`
          : ""}
      </span>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          state.dismiss();
          onClear?.();
        }}
      >
        Clear
      </Button>
    </div>
  );
}

export interface ContinueWithImageItem {
  name: string;
  mime?: string;
  blob?: Blob;
  bytes?: Uint8Array;
}

/**
 * "Continue with…" bar for image and SVG tool results. Matches the visual pattern of PDF `ContinueWith`.
 * Reads compatible next tools from the current tool's `nextStep` and `related` metadata.
 */
export function ContinueWithImage({
  items,
  fromSlug,
}: {
  items: readonly ContinueWithImageItem[];
  fromSlug?: string;
}) {
  const [ready, setReady] = useState(false);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  useEffect(() => setReady(canHandOff()), []);

  if (!ready || items.length === 0) return null;

  const here = fromSlug ?? currentToolSlug();
  const mimes = items.map((it) => normalizeImageMime(it.mime ?? it.blob?.type ?? "", it.name));
  const { primary, more } = resolveImageHandoffTargets(here, mimes, items.length);
  if (primary.length === 0 && more.length === 0) return null;

  const go = async (targetSlug: string) => {
    setBusySlug(targetSlug);
    try {
      const prepared: HandoffFile[] = [];
      for (const item of items) {
        const mime = normalizeImageMime(item.mime ?? item.blob?.type ?? "", item.name);
        const bytes = item.bytes
          ? item.bytes
          : item.blob
            ? new Uint8Array(await item.blob.arrayBuffer())
            : new Uint8Array();
        prepared.push({ name: item.name, mime, bytes });
      }
      handOffImages(targetSlug, prepared, here);
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-3">
      <span className="text-sm text-muted-foreground">
        {items.length === 1 ? "Continue with this image:" : `Continue with these ${items.length} images:`}
      </span>
      {primary.map((t) => (
        <Button
          key={t.slug}
          variant="outline"
          size="sm"
          disabled={busySlug !== null}
          onClick={() => void go(t.slug)}
        >
          {t.label}
        </Button>
      ))}
      {more.length > 0 ? (
        <Select
          aria-label="More tools to continue with"
          className="h-8 w-auto text-[13px]"
          value=""
          disabled={busySlug !== null}
          onChange={(e) => {
            if (e.target.value) void go(e.target.value);
          }}
        >
          <option value="">More tools…</option>
          {more.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.label}
            </option>
          ))}
        </Select>
      ) : null}
    </div>
  );
}
