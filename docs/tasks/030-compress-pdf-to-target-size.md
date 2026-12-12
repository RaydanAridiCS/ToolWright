# 030 Compress PDF to a target size

Status: done (2026-12-12)

## Why

People search "compress pdf to 1 mb", "compress pdf to 200 kb" and similar because a form or an email system gave
them a limit. `docs/roadmap.md` records that Compress PDF has no size target and that the guides say so. The image
tool Compress to Target Size already solves the same problem for images by bisection.

## What to build

1. **A target mode** in `packages/tools/src/tools/compress-pdf/Tool.tsx`: the user types a size (with common presets
   such as 200 KB, 500 KB, 1 MB, 2 MB) and the tool searches for the best quality that fits.
2. **The search**, in `packages/core/src/pdf-compress.ts` as a tested function: bisect image quality and, when that
   is not enough, step image resolution down, re-running the existing compression in
   `packages/tools/src/shared/pdf-compress.worker.ts`. Reuse the approach of the image target-size tool (find its core
   function) rather than writing a new search.
3. **Honest results.** If the target is reached, show the final size and the settings used. If it cannot be reached
   (the text, fonts and structure alone exceed the target), say so, give the smallest size found, and suggest
   splitting the file, with a link to `split-pdf`.
4. **Progress and cancel**, since the search runs the compressor several times. Cap the number of rounds.
5. **Copy.** Update `packages/tools/src/tools/compress-pdf/meta.ts` (FAQ, steps, secondary keywords in
   `packages/tools/src/seo/keyword-map.ts`), the two guides that currently say there is no size target
   (`compress-pdf-without-uploading` and `reduce-pdf-size-under-1-mb` in `apps/web/src/content/guides.ts`, with a new
   `updated` date), and `docs/roadmap.md`.

## Rules

- Never promise an exact size. The result is "at or under the target", or an honest "could not reach it".
- Never hand back a file bigger than the input (`pickSmaller`).
- Text must stay selectable in modes that keep it today; say clearly when a setting turns pages into images.
- Do not create a new tool for this: one Compress PDF page owns the query.

## Done when

- Unit tests cover: target reached, target reached only after downscaling, target impossible, and cancellation.
- A scanned 20-page fixture lands under a 1 MB target in the e2e suite.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass; docs generators are run.
