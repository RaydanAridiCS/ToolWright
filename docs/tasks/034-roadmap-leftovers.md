# 034 Roadmap leftovers: JSON to TOML, three barcode types, page previews in Extract PDF Pages

Status: todo

## Why

Three small gaps are written into the site's own copy and roadmap as "not yet". Each is a short job, and each removes
a sentence that tells a visitor the tool cannot do what they came for.

## What to build

1. **JSON to TOML.** The FAQ in `packages/tools/src/tools/toml-validator/meta.ts` says the tool only converts TOML to
   JSON. Add the other direction: a tested serializer in `packages/core` (tables, arrays of tables, dates, multi-line
   strings, and a clear error for values TOML cannot hold, such as `null`). Update the FAQ, steps and keyword map.
2. **UPC-E, Code 93 and Codabar** in `packages/tools/src/tools/barcode-generator/`. `docs/roadmap.md` lists them as
   still open. Check that bwip-js, already a dependency, encodes each one; add input validation and check-digit
   rules in `packages/core` with unit tests, as the existing symbologies have.
3. **Page previews in Extract PDF Pages** (`packages/tools/src/tools/extract-pdf-pages/`). The roadmap notes it could
   use the same thumbnail renderer as the other page tools. Let the user pick pages by clicking thumbnails as well as
   typing ranges, reusing the shared PDF UI in `packages/tools/src/shared/pdf-ui.tsx`.
4. Update `docs/roadmap.md` for each item as it is finished.

## Rules

- Each of the three is its own commit, and can ship alone.
- No new dependency.
- PDF.js stays behind `packages/tools/src/shared/pdf-raster.ts` (a test enforces this).

## Done when

- TOML to JSON to TOML round-trips for the test documents; the three barcode types render and reject bad input;
  Extract PDF Pages selects by thumbnail with the keyboard and the mouse.
- Lint, typecheck, unit tests and e2e (files, axe) pass; docs generators are run.
