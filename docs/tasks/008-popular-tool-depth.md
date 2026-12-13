# 008 Popular tool pages: "Good to know", common uses and a visible updated date

Status: done (2026-12-13)

## Why

A tool page today has an answer paragraph, steps, FAQ and related tools. It has no place for the practical facts a
searcher wants before trusting a tool: accepted formats, size limits, what happens to quality, and when the page was
last changed. Pages that state these plainly are quoted more often by answer engines and read as more trustworthy.

## What to build

1. Add two optional fields to the tool schema in `packages/tools/src/define.ts`:
   - `goodToKnow`: 2 to 5 short facts, each a label and one or two sentences (for example "Formats", "Limits",
     "Quality", "Measured").
   - `uses`: 3 to 5 common uses, each one short sentence.
2. Render them on `apps/web/src/app/tools/[slug]/page.tsx` between the steps and the FAQ, only when present.
3. Show a visible "Updated <date>" line on every tool page, from `apps/web/src/lib/lastmod.generated.json`, and add
   `dateModified` to the WebApplication markup in `apps/web/src/lib/structured-data.ts`.
4. Write both fields for the 47 tools with `popular: true`. Every fact is checked against the tool. A "Measured" fact
   states what was measured, on what file and on what date (in the form "A <size> scanned PDF of <n> pages came out
   at <size> on the <setting> setting, <browser>, <date>"), and the test file is one made for the purpose.
5. Add length and count rules for the new fields to `packages/tools/tests/seo.test.ts`, and include the fields in
   `apps/web/src/lib/llms.ts` so `llms-full.txt` carries them.

## Rules

- Never invent a measurement. If nothing was measured, leave "Measured" out.
- No user counts, ratings or "trusted by" lines (a test fails on them).
- Layout follows `docs/design-language.md`; update `docs/design-system.md` if a new block style is added.

## Done when

- All 47 popular tools have both fields; other tools render exactly as before.
- Every tool page shows its updated date and the markup carries the same date.
- Lint, typecheck, unit tests, e2e SEO, axe and visual specs pass.

## Notes from the run (2026-12-13)

- The code has 48 tools with `popular: true`, not 47. All 48 have both fields.
- No "Measured" fact was written: no measurements were taken in this run. The test only requires that a
  "Measured" fact, if one is added later, names a year.
- The "Updated" date, the `dateModified` markup and the sitemap `lastmod` all come from `lib/lastmod.ts`. The date
  in the page is marked `data-visual-mask` so the visual baselines do not change every day.
- The visual baselines for `home`, `catalogue` and `requests` were already out of date before this task (page heights
  differ by hundreds of pixels; they date from 2026-11-04). They were not touched. Only `tool-json` and `tool-loan`,
  light and dark, were regenerated.
