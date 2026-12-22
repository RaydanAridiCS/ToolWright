// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FILE_LIMITS } from "@toolwright/core/file-limits";
import { GIF_LIMITS } from "@toolwright/core/gif-limits";
import { OCR_LIMITS } from "@toolwright/core/ocr";
import { QR_SCAN_LIMITS } from "@toolwright/core/qr-code-scanner";
import { DEFAULT_MAX_FILE_MB } from "@toolwright/ui";
import { getTool, tools } from "../src";
import { imageNext } from "../src/image-next.generated";
import { registerToolNavigator } from "../src/shared/file-handoff";
import {
  IMAGE_HANDOFF_TARGETS,
  handOffImages,
  resolveImageHandoffTargets,
  takeFileHandoff,
  targetAcceptsMime,
} from "../src/shared/image-handoff";
import { handOffPdf, takePdfHandoff } from "../src/shared/pdf-handoff";

const TOOLS = join(import.meta.dirname, "..", "src", "tools");
/** The limits as the drop boxes write them. */
const LIMITS: Record<string, number> = {
  "FILE_LIMITS.image.maxBytes / 1048576": FILE_LIMITS.image.maxBytes / 1048576,
  "Math.round(QR_SCAN_LIMITS.maxImageBytes / (1024 * 1024))": QR_SCAN_LIMITS.maxImageBytes / 1048576,
  "GIF_LIMITS.maxFileBytes / 1048576": GIF_LIMITS.maxFileBytes / 1048576,
  "OCR_LIMITS.maxFileMB": OCR_LIMITS.maxFileMB,
};

afterEach(() => registerToolNavigator(null));

describe("Image & SVG hand-off", () => {
  it("lists only real, unique tools that pick up handed-off files", () => {
    const slugs = IMAGE_HANDOFF_TARGETS.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      const tool = getTool(slug);
      expect(tool, slug).toBeDefined();
      const src = readFileSync(join(TOOLS, slug, "Tool.tsx"), "utf8");
      expect(/useImageHandoff\(|ImageWorkbench/.test(src), `${slug} must call useImageHandoff or ImageWorkbench`).toBe(true);
    }
  });

  it("refuses what the tool's own drop box refuses, because a handed-over file does not pass through it", () => {
    for (const { slug, maxMB } of IMAGE_HANDOFF_TARGETS) {
      const src = readFileSync(join(TOOLS, slug, "Tool.tsx"), "utf8");
      const box = /maxSizeMB=\{([^}]+)\}/.exec(src)?.[1];
      // Without a drop box the text box of TransformTool opens the file, up to 20 MB.
      const other = /<TransformTool/.test(src) ? 20 : DEFAULT_MAX_FILE_MB;
      expect(maxMB ?? DEFAULT_MAX_FILE_MB, slug).toBe(box ? (LIMITS[box] ?? Number(box)) : other);
    }
  });

  it("knows the name and the next tools of every tool that hands images on, without loading the catalogue", () => {
    for (const [slug, { name, next }] of Object.entries(imageNext)) {
      const tool = getTool(slug)!;
      expect({ name, next }, slug).toEqual({ name: tool.name, next: [...new Set([tool.nextStep?.slug, ...(tool.related ?? [])].filter(Boolean))] });
    }
    for (const { slug } of tools) {
      const src = readFileSync(join(TOOLS, slug, "Tool.tsx"), "utf8");
      if (/ContinueWithImage|handOffImages|ImageWorkbench/.test(src)) expect(imageNext[slug], slug).toBeDefined();
    }
    const shared = join(TOOLS, "..", "shared");
    for (const file of readdirSync(shared)) expect(readFileSync(join(shared, file), "utf8"), file).not.toMatch(/from "\.\.\/(?:index|registry\.generated)"/);
  });

  it("prioritizes nextStep and related tools and filters strictly by MIME type", () => {
    // From image-crop with a PNG: nextStep is image-resizer, related includes image-compressor.
    const fromCrop = resolveImageHandoffTargets("image-crop", ["image/png"], 1);
    expect(fromCrop.primary[0]?.slug).toBe("image-resizer");
    expect(fromCrop.primary.some((t) => t.slug === "image-compressor")).toBe(true);
    // Must not include self or SVG-only tools.
    const allCropSlugs = [...fromCrop.primary, ...fromCrop.more].map((t) => t.slug);
    expect(allCropSlugs).not.toContain("image-crop");
    expect(allCropSlugs).not.toContain("svg-optimizer");

    // From image-to-svg with an SVG: proposes SVG tools, not raster-only tools like image-resizer.
    const fromTrace = resolveImageHandoffTargets("image-to-svg", ["image/svg+xml"], 1);
    const allTraceSlugs = [...fromTrace.primary, ...fromTrace.more].map((t) => t.slug);
    expect(allTraceSlugs).toContain("svg-optimizer");
    expect(allTraceSlugs).toContain("svg-editor");
    expect(allTraceSlugs).not.toContain("image-resizer");
    expect(allTraceSlugs).not.toContain("exif-remover");

    // Batch (>1 files): only multi-file tools are offered.
    const batchTargets = resolveImageHandoffTargets("image-resizer", ["image/jpeg", "image/png"], 3);
    for (const t of [...batchTargets.primary, ...batchTargets.more]) {
      expect(t.multiple, `${t.slug} must accept multiple files`).toBe(true);
    }
  });

  it("hands off a single file or a multi-file batch in tab memory once and never collides with PDF hand-offs", () => {
    const navigate = vi.fn();
    registerToolNavigator(navigate);

    const files = [
      { name: "a.png", mime: "image/png", bytes: new Uint8Array([137, 80, 78, 71]) },
      { name: "b.png", mime: "image/png", bytes: new Uint8Array([137, 80, 78, 72]) },
    ];
    expect(handOffImages("image-compressor", files, "image-resizer")).toBe(true);
    expect(navigate).toHaveBeenCalledWith("/tools/image-compressor");
    // Simulating the outgoing tool page unmounting and unregistering its navigator before the target mounts.
    registerToolNavigator(null);
    registerToolNavigator(navigate);
    expect(takeFileHandoff("image-resizer")).toBeNull();

    const taken = takeFileHandoff("image-compressor");
    expect(taken?.fromSlug).toBe("image-resizer");
    expect(taken?.fromName).toBe("Image Resizer");
    expect(taken?.files).toHaveLength(2);
    // Take-once: second call returns null.
    expect(takeFileHandoff("image-compressor")).toBeNull();

    // PDF handed off to image-to-text is not swallowed by non-PDF matcher.
    expect(handOffPdf("image-to-text", "scan.pdf", new Uint8Array([37, 80, 68, 70]))).toBe(true);
    expect(takeFileHandoff("image-to-text", (p) => p.files[0]?.mime !== "application/pdf")).toBeNull();
    expect(takePdfHandoff("image-to-text")?.name).toBe("scan.pdf");
  });

  it("checks MIME compatibility accurately for raster, GIF and SVG targets", () => {
    const gifEditor = IMAGE_HANDOFF_TARGETS.find((t) => t.slug === "gif-editor")!;
    expect(targetAcceptsMime(gifEditor, "image/gif")).toBe(true);
    expect(targetAcceptsMime(gifEditor, "image/png")).toBe(false);

    const svgOpt = IMAGE_HANDOFF_TARGETS.find((t) => t.slug === "svg-optimizer")!;
    expect(targetAcceptsMime(svgOpt, "image/svg+xml")).toBe(true);
    expect(targetAcceptsMime(svgOpt, "image/jpeg")).toBe(false);
  });
});
