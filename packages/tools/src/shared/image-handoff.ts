/**
 * Image & SVG hand-off registry and target resolution, built on `./file-handoff.ts`.
 *
 * Targets are filtered by MIME compatibility and prioritized from the source tool's `nextStep`
 * and `related` metadata in `meta.ts`. That order comes from a small generated file: the catalogue itself is about
 * 150 KB and must not be part of an image tool's first load.
 */
import { FILE_LIMITS } from "@toolwright/core/file-limits";
import { OCR_LIMITS } from "@toolwright/core/ocr";
import { imageNext } from "../image-next.generated";
import { canHandOff, currentToolSlug, handOffFiles, takeFileHandoff, type HandoffFile } from "./file-handoff";

export { canHandOff, currentToolSlug, takeFileHandoff, type HandoffFile };

export interface ImageHandoffTarget {
  slug: string;
  label: string;
  /** MIME types accepted by this receiving tool (e.g. ["image/png", "image/jpeg"]). */
  acceptedMimes: readonly string[];
  /** Human-readable description of accepted formats for unsupported-type messages. */
  acceptedLabel: string;
  /** Whether the tool accepts multiple images in one hand-off. */
  multiple: boolean;
  /** Largest file it takes, in megabytes. The same number as in its drop box, 200 when that names none. */
  maxMB?: number;
}

const RASTER_ALL = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "image/bmp"] as const;
const RASTER_PHOTO = ["image/jpeg", "image/png", "image/webp"] as const;
const RASTER_AND_SVG = [...RASTER_ALL, "image/svg+xml"] as const;
const SVG_ONLY = ["image/svg+xml"] as const;
const PICTURE_MB = FILE_LIMITS.image.maxBytes / 1048576;

export const IMAGE_HANDOFF_TARGETS: readonly ImageHandoffTarget[] = [
  { slug: "image-crop", label: "Crop & rotate", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF, BMP or AVIF", multiple: false },
  { slug: "image-resizer", label: "Resize", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF, BMP or AVIF", multiple: true },
  { slug: "image-compressor", label: "Compress", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF, BMP or AVIF", multiple: true },
  { slug: "image-converter", label: "Convert format", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF, BMP or AVIF", multiple: true },
  { slug: "image-target-size", label: "Compress to target size", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF, BMP or AVIF", multiple: true },
  { slug: "watermark-image", label: "Add text or watermark", acceptedMimes: RASTER_PHOTO, acceptedLabel: "JPG, PNG or WebP", multiple: true },
  { slug: "hide-part-of-image", label: "Hide parts", acceptedMimes: RASTER_PHOTO, acceptedLabel: "JPG, PNG or WebP", multiple: true },
  { slug: "photo-to-scanned-pdf", label: "Straighten into a scanned PDF", acceptedMimes: RASTER_PHOTO, acceptedLabel: "JPG, PNG or WebP", multiple: true },
  { slug: "passport-photo-maker", label: "Make a passport photo", acceptedMimes: RASTER_PHOTO, acceptedLabel: "JPG, PNG or WebP", multiple: false },
  { slug: "combine-images", label: "Combine pictures", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF, BMP or AVIF", multiple: true },
  { slug: "exif-remover", label: "Remove EXIF", acceptedMimes: RASTER_PHOTO, acceptedLabel: "JPG, PNG or WebP", multiple: true },
  { slug: "exif-viewer", label: "Inspect EXIF", acceptedMimes: RASTER_PHOTO, acceptedLabel: "JPG, PNG or WebP", multiple: false },
  { slug: "image-to-base64", label: "To Base64", acceptedMimes: RASTER_AND_SVG, acceptedLabel: "raster images or SVG", multiple: false },
  { slug: "image-to-svg", label: "Trace to SVG", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF or BMP", multiple: false, maxMB: PICTURE_MB },
  { slug: "image-to-text", label: "Read text (OCR)", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF or BMP", multiple: false, maxMB: OCR_LIMITS.maxFileMB },
  { slug: "image-compare", label: "Compare images", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF or BMP", multiple: true },
  { slug: "gif-maker", label: "Make GIF", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF or BMP", multiple: true, maxMB: PICTURE_MB },
  { slug: "gif-editor", label: "Edit GIF", acceptedMimes: ["image/gif"], acceptedLabel: "GIF", multiple: false },
  { slug: "apng-maker", label: "Make APNG", acceptedMimes: ["image/png"], acceptedLabel: "PNG", multiple: true },
  { slug: "qr-code-scanner", label: "Scan QR code", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF or BMP", multiple: false, maxMB: PICTURE_MB },
  { slug: "favicon-generator", label: "Make favicons", acceptedMimes: RASTER_AND_SVG, acceptedLabel: "raster images or SVG", multiple: false },
  { slug: "image-color-picker", label: "Pick colors", acceptedMimes: RASTER_ALL, acceptedLabel: "JPG, PNG, WebP, GIF or BMP", multiple: false },
  { slug: "svg-optimizer", label: "Optimize SVG", acceptedMimes: SVG_ONLY, acceptedLabel: "SVG", multiple: true, maxMB: 20 },
  { slug: "svg-editor", label: "Edit SVG", acceptedMimes: SVG_ONLY, acceptedLabel: "SVG", multiple: false, maxMB: 10 },
  { slug: "svg-sanitizer", label: "Sanitize SVG", acceptedMimes: SVG_ONLY, acceptedLabel: "SVG", multiple: false, maxMB: 20 },
  { slug: "svg-to-png", label: "SVG to PNG", acceptedMimes: SVG_ONLY, acceptedLabel: "SVG", multiple: false },
  { slug: "svg-data-uri", label: "SVG to Data URI", acceptedMimes: SVG_ONLY, acceptedLabel: "SVG", multiple: false, maxMB: 20 },
  { slug: "svg-to-react", label: "SVG to React", acceptedMimes: SVG_ONLY, acceptedLabel: "SVG", multiple: false, maxMB: 20 },
  { slug: "svg-path-tools", label: "SVG path tools", acceptedMimes: SVG_ONLY, acceptedLabel: "SVG", multiple: false },
  { slug: "svg-recolor", label: "Recolor SVG", acceptedMimes: SVG_ONLY, acceptedLabel: "SVG", multiple: false, maxMB: 10 },
] as const;

const TARGET_BY_SLUG = new Map(IMAGE_HANDOFF_TARGETS.map((t) => [t.slug, t]));

export function getImageHandoffTarget(slug: string): ImageHandoffTarget | undefined {
  return TARGET_BY_SLUG.get(slug);
}

export function normalizeImageMime(mime: string, filename = ""): string {
  const clean = mime.toLowerCase().split(";")[0]?.trim() ?? "";
  if (clean === "image/jpg") return "image/jpeg";
  if (clean && clean !== "application/octet-stream") return clean;
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "avif") return "image/avif";
  if (ext === "gif") return "image/gif";
  if (ext === "bmp") return "image/bmp";
  if (ext === "svg") return "image/svg+xml";
  return clean || "application/octet-stream";
}

export function targetAcceptsMime(target: ImageHandoffTarget, mime: string, filename = ""): boolean {
  const normalized = normalizeImageMime(mime, filename);
  return target.acceptedMimes.includes(normalized);
}

/**
 * Resolves compatible next-step targets for a result of MIME types `mimes` coming from `fromSlug`.
 * Prioritizes the tool's `meta.nextStep` and `meta.related`, filtered to tools that accept the
 * result's type (and prefers multi-file targets first when `fileCount > 1`).
 */
export function resolveImageHandoffTargets(
  fromSlug: string | null,
  mimes: readonly string[],
  fileCount = 1,
): { primary: ImageHandoffTarget[]; more: ImageHandoffTarget[] } {
  const compatible = IMAGE_HANDOFF_TARGETS.filter(
    (t) => t.slug !== fromSlug && mimes.some((m) => targetAcceptsMime(t, m)),
  );
  // When handing off a batch (>1 file), filter to multi-file tools first if any exist.
  const pool = fileCount > 1 ? compatible.filter((t) => t.multiple) : compatible;
  const bySlug = new Map(pool.map((t) => [t.slug, t]));

  const preferredSlugs = (fromSlug && imageNext[fromSlug]?.next) || [];

  const primary: ImageHandoffTarget[] = [];
  const used = new Set<string>();
  for (const slug of preferredSlugs) {
    const match = bySlug.get(slug);
    if (match && !used.has(slug)) {
      primary.push(match);
      used.add(slug);
    }
  }
  // Fill up to 4 quick buttons from remaining compatible targets if related had fewer than 4.
  for (const t of pool) {
    if (primary.length >= 4) break;
    if (!used.has(t.slug)) {
      primary.push(t);
      used.add(t.slug);
    }
  }

  const more = pool.filter((t) => !used.has(t.slug));
  return { primary: primary.slice(0, 4), more: [...primary.slice(4), ...more] };
}

/** Hands off one or more image/SVG files in tab memory to `to`. */
export function handOffImages(to: string, files: readonly HandoffFile[], fromSlug?: string | null): boolean {
  const sourceSlug = fromSlug ?? currentToolSlug();
  const fromName = sourceSlug ? imageNext[sourceSlug]?.name ?? null : null;
  return handOffFiles(to, files, { fromSlug: sourceSlug, fromName });
}
