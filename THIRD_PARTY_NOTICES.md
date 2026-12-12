# Third-party notices

Toolwright itself is released under the [MIT License](LICENSE). Most dependencies use MIT, ISC, BSD, Apache-2.0,
Zlib, or OFL-1.1 licences. This file records third-party runtime assets distributed as separate files under
`apps/web/public/` and any recorded licence exceptions.

## libheif-js (LGPL-3.0)

- **Package:** `libheif-js` (`1.23.7`) — Emscripten WebAssembly build of `libheif` and `libde265`
- **Upstream:** <https://github.com/catdad-experiments/libheif-js> (packaging
  <https://github.com/strukturag/libheif> and <https://github.com/strukturag/libde265>)
- **Licence:** GNU Lesser General Public License v3.0 (`LGPL-3.0`)
- **How it is used and served:**
  - The HEIC to JPG tool (`/tools/heic-to-jpg`) first attempts the browser's own native image decoder
    (`createImageBitmap`).
  - Only when the browser cannot decode HEIC natively does the tool start a dedicated Web Worker at `/heic/worker.js`,
    which loads the unmodified `libheif.js`, `libheif.wasm`, and `LICENSE` as separate files from `/heic/`.
  - `libheif-js` is never bundled into Toolwright's application code (`packages/tools/tests/bundle-isolation.test.ts`
    enforces this).
  - The full LGPL-3.0 and GPL-3.0 licence text is served alongside the decoder at `/heic/LICENSE`.
  - Under LGPL-3.0, anyone running or building Toolwright can replace `apps/web/public/heic/libheif.js` and
    `apps/web/public/heic/libheif.wasm` with their own interface-compatible build of `libheif-js` without modifying
    Toolwright's application code.

## Other runtime assets served from `apps/web/public/`

- **Tesseract.js (`tesseract.js`, `tesseract.js-core`, `@tesseract.js-data/eng`, `@tesseract.js-data/ara`):**
  Apache-2.0. Served under `/ocr/` with licences at `/ocr/tesseract-LICENSE` and `/ocr/core-LICENSE`.
- **PDF.js (`pdfjs-dist`):** Apache-2.0. Worker and character-map/font data served under `/pdfjs/`.
- **Noto Sans (`@fontsource/noto-sans`):** SIL Open Font License 1.1 (`OFL-1.1`). Font subsets served under `/fonts/`.
