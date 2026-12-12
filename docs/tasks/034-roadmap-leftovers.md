# 034 Roadmap leftovers: JSON to TOML and three barcode types

Status: done (2026-12-12)

## Why

Two small gaps are written into the site's own copy and roadmap as "not yet". Each is a short job, and each removes
a sentence that tells a visitor the tool cannot do what they came for. (Page previews in Extract PDF Pages already exist
via `PdfPageSelector`.)

## What to build

1. **JSON to TOML.** The FAQ in `packages/tools/src/tools/toml-validator/meta.ts` says the tool only converts TOML to
   JSON. Add the other direction: a tested serializer in `packages/core` (tables, arrays of tables, dates, multi-line
   strings, and a clear error for values TOML cannot hold, such as `null`). Update the FAQ, steps and keyword map.
2. **UPC-E, Code 93 and Codabar** in `packages/tools/src/tools/barcode-generator/`. `docs/roadmap.md` lists them as
   still open. Check that bwip-js, already a dependency, encodes each one; add input validation and check-digit
   rules in `packages/core` with unit tests, as the existing symbologies have.
3. Update `docs/roadmap.md` for each item as it is finished.

## Rules

- Each of the two is its own commit, and can ship alone.
- No new dependency.

## Done when

- TOML to JSON to TOML round-trips for the test documents; the three barcode types render and reject bad input.
- Lint, typecheck, unit tests and e2e (files, axe) pass; docs generators are run.
