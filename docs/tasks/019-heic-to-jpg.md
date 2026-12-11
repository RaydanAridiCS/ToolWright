# 019 New tool: HEIC to JPG

Status: todo

## Why

iPhones save photos as HEIC, and Windows, many websites and older apps cannot open them. "heic to jpg" is one of the
most typed image conversions and `docs/roadmap.md` lists it under "No tool yet". These are personal photos, often with
location data, so converting them without an upload is exactly the brand promise.

## What to build

1. **Research first, and write it down** in the task's pull request:
   - Which browsers decode HEIC on their own (through `createImageBitmap` or an `<img>`), tested, not assumed.
   - Which decoder to bundle for the others. The usual one is a WebAssembly build of libheif, which is LGPL. The
     project rule is MIT-compatible licences (`CONTRIBUTING.md`), so bring the licence question to the owner with the
     options before adding it. Record the decoder's size.
2. **Tool** `heic-to-jpg` in the `image` category, scaffolded with `pnpm run new-tool`. Accept several files
   (`.heic`, `.heif`), output JPG or PNG with a quality setting, keep or strip metadata (strip by default and say so),
   download one file or all as a ZIP through `packages/tools/src/shared/zip.ts`.
3. **Decoder placement.** Pages may not run WebAssembly. Follow the OCR pattern: the worker and the `.wasm` file are
   copied to a scoped public path (for example `/heic/`) by a script like `scripts/copy-ocr-assets.mjs`, and
   `apps/web/next.config.ts` allows `'wasm-unsafe-eval'` for that path only. Use the browser's own decoder where it
   exists and load the bundled one only when needed.
4. **Logic** that can be pure (file naming, output settings, limits) goes in `packages/core` with unit tests.
5. **Copy:** `meta.ts` with all SEO fields, an entry in `packages/tools/src/seo/keyword-map.ts`, honest limits (Live
   Photos become one still image; very large photos depend on device memory; HDR is tone-mapped or not, as tested).
6. Add `related` and `nextStep` links from `image-converter`, `image-compressor` and `exif-remover`.

## Rules

- Nothing leaves the browser; `e2e/privacy.spec.ts` must pass with the tool in use.
- `packages/tools/tests/bundle-isolation.test.ts` must show the decoder is not in any shared bundle.
- Real HEIC fixtures made for the purpose (no personal photos) in the tests.
- Workshop Ledger design, shared primitives, no orange.

## Done when

- A HEIC photo from a current iPhone converts in Chrome, Firefox and Safari, checked by hand, and in the e2e suite
  for the engines CI runs.
- Lint, typecheck, unit tests, e2e (files, privacy, axe) pass; `pnpm run docs:tools` and `pnpm run docs:seo` are run.
