# 019 New tool: HEIC to JPG

Status: waiting on owner: manual iPhone HEIC check on Safari, Firefox and Chrome

## Research findings (2026-12-12)

### Native browser decoding (tested on Windows 11 with `strukturag/libheif/examples/example.heic`, 718,114 bytes)

- **Chrome 159.0.8154.58 (Windows):** `createImageBitmap` failed; `<img>` failed; WebCodecs `VideoDecoder` reported
  `hev1.1.6.L93.B0` supported (OS/GPU hardware path).
- **Playwright Chromium 156.0.8078.4 (Windows):** `createImageBitmap` failed; `<img>` failed; WebCodecs HEVC not
  supported.
- **Microsoft Edge 159.0.4402.55 (Windows):** `createImageBitmap` failed; `<img>` failed; WebCodecs HEVC not supported
  in default profile without Microsoft Store HEVC extensions.
- **Firefox 159.0 (Playwright build, Windows):** `createImageBitmap` failed; `<img>` failed; WebCodecs HEVC not
  supported.
- **Playwright WebKit 27.2 (Windows WinCairo build):** `createImageBitmap` failed; `<img>` failed; no `VideoDecoder`.
- **Safari on macOS/iOS (not tested on this Windows host):** Safari 17+ decodes HEIC natively through Apple ImageIO
  (`<img>` and `createImageBitmap`). Must be confirmed on a macOS/iOS device when building the tool.

### Decoder options (measured directly from npm tarballs on 2026-12-12; none installed)

| Package | Version | Licence | Browser download (measured) | npm unpacked | Maintenance |
| --- | --- | --- | --- | --- | --- |
| `libheif-js` | `1.23.7` | `LGPL-3.0` | `libheif.wasm` + `libheif.js`: 1,511.9 KB raw / 511.2 KB gzip (`libheif/libheif.js` pure-JS: 3,148.3 KB raw / 764.8 KB gzip) | 9.06 MB (15 files) | Active (2026-12-07) |
| `@su-engineering/heic` | `0.3.0` | `MIT` (optional peer `libheif-js` is `LGPL-3.0`) | `dist/index.js`: 66.8 KB raw / 17.4 KB gzip (uses native + WebCodecs; needs `libheif-js` fallback for Firefox/Edge/Linux) | 574 KB (21 files) | Active (2026-11-06) |
| `heic-to` | `1.6.7` | `LGPL-3.0` | `dist/csp/heic-to.min.js`: 3,149.1 KB raw / 766.9 KB gzip | 26.21 MB (31 files) | Active (2026-10-27) |
| `heic-decode` | `2.1.0` | `ISC` wrapper + `LGPL-3.0` dep (`libheif-js`) | Wrapper 2.6 KB tgz + `libheif-js` (~511.2 KB gzip WASM) | 6.7 KB + `libheif-js` | Maintained (2025-07-04) |
| `heic2any` | `0.0.4` | Declares `MIT`, embeds `LGPL-3.0` `libheif`/`libde265` | `dist/heic2any.min.js`: 1,320.2 KB raw / 330.4 KB gzip | 2.72 MB (6 files) | Unmaintained (2023-03-29) |

No mature, MIT/BSD/Apache-only HEIC/HEVC software WASM decoder exists on npm; every production open-source HEVC decoder
(`libheif`/`libde265`, FFmpeg, OpenHEVC) is LGPL. `heic2any` is stale and carries a licence mismatch.

### Recommendation

1. Approve a recorded `LGPL-3.0` exception in `scripts/check-licenses.mjs` for `libheif-js` (`1.23.7`), copying only
   `libheif.wasm`, `libheif.js` and its `LICENSE` (~511 KB gzip) into a scoped `/heic/` public directory (matching
   `/ocr/`, with `'wasm-unsafe-eval'` scoped to `/heic/` only so pages stay WASM-free and the LGPL binary remains
   separately replaceable with attribution).
2. Try native `createImageBitmap` first (0 KB download on macOS/iOS Safari), then fall back to the `/heic/` worker
   (optionally layering `@su-engineering/heic` for WebCodecs hardware decoding on Chrome if desired, though a direct
   native-then-WASM worker is simpler and avoids GPU color-space inconsistencies).
3. If `LGPL-3.0` is not acceptable, hold task 019 rather than shipping a tool that fails on Firefox and most Windows
   browsers.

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
