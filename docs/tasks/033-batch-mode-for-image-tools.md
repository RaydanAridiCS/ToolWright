# 033 Batch mode for Image Compressor, Image Converter and Image Resizer

Status: todo

## Why

The three most used image tools take one file at a time (checked 2026-12-11: none of them passes `multiple` to the
drop zone). People who search for these tools usually have a folder of photos. EXIF Remover already takes many files,
so the pattern exists in the project.

## What to build

1. Accept many files in `packages/tools/src/tools/image-compressor/Tool.tsx`,
   `packages/tools/src/tools/image-converter/Tool.tsx` and `packages/tools/src/tools/image-resizer/Tool.tsx`, following
   `packages/tools/src/tools/exif-remover/Tool.tsx`.
2. **One shared batch component** in `packages/tools/src/shared/` (queue, per-file status, per-file result with
   before and after sizes, remove a file, retry a failed one), used by all three so they behave the same.
3. **Settings apply to all files**; the single-file preview stays for the selected file so the user can judge
   quality before running the rest.
4. **Download** each file, or all as one ZIP through `packages/tools/src/shared/zip.ts`, with sensible unique names.
5. **Performance.** Process a few files at a time, not all at once; release canvases and object URLs as each file
   finishes; show total progress and allow cancel. State a tested limit (number of files and total size).
6. Update each tool's `meta.ts` (answer, steps, FAQ: "Can I compress several images at once?"), and the keyword map's
   secondary queries ("bulk image compressor", "batch resize images").

## Rules

- The single-file flow must not get slower or need more clicks than today.
- `pickSmaller` applies per file: a file that would grow is returned unchanged and marked so.
- One file failing must not stop the batch.
- Workshop Ledger design, shared primitives; the queue is a list with labelled controls, usable by keyboard.

## Done when

- Fifty mixed images run through each tool and download as one ZIP in the e2e suite, with a corrupt file in the
  middle reported and skipped.
- Memory stays bounded during the run (checked by hand in the browser's performance tools, noted in the pull request).
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass.
