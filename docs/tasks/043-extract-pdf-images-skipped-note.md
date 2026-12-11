# 043 Extract PDF Images: show a note when unsupported images are skipped

Status: done (2026-12-11)

## Why

The FAQ in `packages/tools/src/tools/extract-pdf-images/meta.ts` says: "JPEG 2000, CCITT fax and JBIG2 images are
skipped with a note, because they would need a separate decoder." In `packages/core/src/extract-pdf-images.ts`,
`extractPdfImages` collects skipped reasons into a local array, but discards them whenever at least one other image is
extracted; they are only surfaced in the error when zero images can be extracted. A user extracting from a PDF that
mixes supported and unsupported images gets no note that some images were omitted.

Found during task 032 (accuracy sweep). The FAQ describes the right behaviour.

## What to build

1. Return skipped image counts and reasons alongside the extracted images from `packages/core/src/extract-pdf-images.ts`
   (or add a result shape / helper that exposes them while keeping existing callers and unit tests clear and clean).
2. Show a plain-language alert in `packages/tools/src/tools/extract-pdf-images/Tool.tsx` listing how many images were
   skipped and why whenever `skipped.length > 0` alongside extracted images.
3. Add unit tests in `packages/core/tests/extract-pdf-images.test.ts` covering a PDF with both an extractable image and
   a skipped image (such as JPEG 2000, CCITT or JBIG2).

## Rules

- Keep the behaviour when zero images are extracted (readable error listing the reasons).
- Do not add a new dependency.

## Done when

- Extracting from a PDF with both supported and unsupported embedded images returns the supported images and displays a
  note naming what was skipped.
- Scoped eslint, `pnpm run typecheck`, unit tests and `e2e/extract-pdf-images.spec.ts` pass.
