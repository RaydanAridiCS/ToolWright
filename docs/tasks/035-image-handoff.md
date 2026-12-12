# 035 Send an image result to the next image tool

Status: done (2026-12-12)

## Why

PDF tools can pass their result straight to another PDF tool through `packages/tools/src/shared/pdf-handoff.ts`. Image
tools cannot: after resizing a photo the user downloads it, opens Image Compressor, and picks the same file again.
Real image jobs are chains (crop, resize, compress, strip location), and each "next step" link on those pages
promises a continuation the site does not yet deliver.

## What to build

1. Read how the PDF hand-off works (`packages/tools/src/shared/pdf-handoff.ts`, its unit test
   `packages/tools/tests/pdf-handoff.test.ts` and `e2e/pdf-handoff.spec.ts`), then generalise it so the same
   mechanism carries images, or add an image version that shares its code. Do not fork the logic.
2. On every image tool's result, add "Continue with" and a short list of the tools that make sense next: for
   example Crop to Resize to Compress to EXIF Remover, Convert to Compress, Image to SVG to SVG Optimizer. The list
   comes from each tool's `related` and `nextStep` in its `meta.ts`, filtered to tools that accept the result's type.
3. The receiving tool opens with the image already loaded and shows where it came from, with a way to clear it.
4. When several results exist (after task 033), hand over the whole set to tools that take many files.
5. Covered tools: all 15 in the `image` category, and the SVG tools in `design` where the type fits.

## Rules

- The hand-off stays in the browser's memory for the tab. It is never written to the URL, to storage that outlives
  the tab, or sent anywhere.
- Object URLs are revoked when the hand-off is consumed or the tab closes.
- A tool that cannot accept the incoming type shows a clear message instead of an empty state.
- Shared primitives only; no new visual pattern beyond what the PDF hand-off uses.

## Done when

- An e2e test crops an image, continues to Resize, then to Compress, and downloads the result without picking a file
  twice.
- The PDF hand-off tests still pass unchanged.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass.
