# 024 New tool: add text and a watermark to images

Status: done (2026-12-12)

## Why

"add text to image" and "watermark photo" are common searches, and `docs/roadmap.md` lists "adding text or shapes" as
still open for image editing. The site can watermark a PDF but not a photo.

## What to build

1. **Tool** `watermark-image` in the `image` category (pick the primary keyword from the keyword map research;
   "add watermark to photo" and "add text to image" may deserve one tool with two clear modes rather than two tools).
2. **Text mode:** one or more text boxes placed by dragging, with font (the three site fonts plus a serif and a
   system fallback, all self-hosted), size, colour, opacity, rotation, outline and alignment.
3. **Watermark mode:** text or an uploaded logo image, as a single mark in a chosen corner or as a repeating tiled
   pattern, with opacity and scale.
4. **Batch:** apply the same watermark to many images and download them as a ZIP through
   `packages/tools/src/shared/zip.ts`. Position is relative, so it works across different image sizes.
5. Position, scale and tiling maths are pure functions in `packages/core` with unit tests. Rendering is on a canvas at
   the image's full resolution, not the preview's.
6. Output keeps the input format by default, and uses `pickSmaller` rules only where they apply (a watermarked file
   is a new image, so say that the size can grow).
7. `meta.ts`, keyword map entry, links to and from `image-resizer`, `image-crop`, `pdf-watermark`.

## Rules

- Every control is labelled and usable by keyboard: a text box can be moved with arrow keys.
- Honest copy: a visible watermark discourages reuse; it does not prevent it and can be cropped or edited out.
- Photo metadata is kept or stripped by an explicit choice, with the default stated.
- Workshop Ledger design, shared primitives, no orange.

## Done when

- A watermark applied to 20 images of different sizes lands in the same relative place on each (unit test), and the
  full-size output matches the preview.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass; `docs/roadmap.md` is updated.
