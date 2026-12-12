# 041 Hostile files: limits, timeouts and safer SVG output

Status: done (2026-12-12)

## Why

The tools open files from anywhere: PDFs, Word and PowerPoint documents (which are ZIP archives of XML), SVGs and
images. A file built to exhaust memory or to carry markup should fail with a clear message, not freeze the tab or
reach the page as HTML. The network is locked down by the content security policy, so the realistic harm is a hung
or crashed tab and, at worst, injected markup; both are worth closing.

## What to build

1. **Inventory.** List every place a user file is parsed, with the library and whether it runs in a worker: the PDF
   path (`packages/tools/src/shared/pdf-raster.ts` and pdf-lib in `packages/core`), Word (the word worker and
   Mammoth), PowerPoint (`packages/tools/src/shared/pptx-reader.ts`), ZIP (`packages/tools/src/shared/zip.ts`), SVG
   (`packages/tools/src/shared/svg-sanitize.ts`, `packages/tools/src/tools/svg-to-png/Tool.tsx`), HTML
   (`packages/core/src/html-to-markdown.ts`), images, GIF and OCR.
2. **Limits, as shared tested functions in `packages/core`:** maximum file size per kind, maximum page count,
   maximum image pixel count, and for archives a cap on total uncompressed size and on compression ratio. Each limit
   produces a message that says what the limit is.
3. **Timeouts and cancel.** Every worker job can be cancelled, and a job that stops reporting progress for a set time
   is terminated and its worker recreated. Parsing that still runs on the main thread moves to a worker where that is
   practical; list what stays and why.
4. **Fixtures.** Add generated hostile files to the tests (not downloaded ones): a deeply nested PDF object tree, a
   PDF claiming a million pages, an archive with an extreme ratio, an SVG with nested entity expansion, an SVG with
   script and event handlers, a document with an oversized embedded image, a truncated file of each kind.
5. **Generated SVG as images.** Three tools insert library-made SVG into the page as HTML:
   `packages/tools/src/tools/qr-code-generator/Tool.tsx`, `packages/tools/src/tools/data-matrix-generator/Tool.tsx`
   and `packages/tools/src/tools/pdf417-generator/Tool.tsx`. The text inside comes from the user. Show them through
   `packages/tools/src/shared/svg-preview.tsx` (an `<img>`, which cannot run script) or pass them through the
   sanitizer first.
6. **Markdown preview.** Review the DOMPurify settings in `packages/tools/src/tools/markdown-preview/Tool.tsx`:
   links get `rel="noopener noreferrer"`, and decide whether inline `style` and `<form>` elements should be allowed.
   Add tests with known injection strings.
7. Write the findings and the limits into `docs/security/hostile-files.md`.

## Rules

- Limits must not break legitimate large files that work today; measure before choosing each number.
- A refused file gets a plain explanation, never a generic "something went wrong".
- No hostile fixture is fetched from the internet; generate each in the test.

## Done when

- Every fixture is refused or handled within a bounded time, in unit tests and for the worker paths in e2e.
- No tool passes user-influenced SVG to `dangerouslySetInnerHTML` without sanitizing.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass.
