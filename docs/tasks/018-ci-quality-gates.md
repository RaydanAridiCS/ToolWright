# 018 CI quality gates: size budgets, coverage floor, visual checks

Status: done (2026-12-13), CI wiring not verified: nothing is pushed

## Why

Page speed is a ranking factor and the reason people stay. Today nothing stops a tool from doubling its JavaScript,
coverage has no floor, the visual regression spec is not run in CI, and two source files have no test. `docs/roadmap.md`
lists performance budgets under Quality.

## What to build

1. **Size budget.** A script (for example `scripts/check-bundle-size.mjs`) that reads the production build output and
   fails when the JavaScript shared by every page, or the first-load JavaScript of any tool page, exceeds a budget.
   Measure the current sizes first and set each budget a little above today's value. Tools that load a heavy library
   on demand declare it in a small allow list with a reason. Run it in `.github/workflows/ci.yml` after the build.
2. **Coverage floor.** Add thresholds to `vitest.config.ts`, set just under the current numbers so they can only go
   up.
3. **Missing tests.** Add unit tests for `packages/core/src/pdf-content.ts` and
   `packages/core/src/image-trace-limits.ts`.
4. **Visual spec.** Find out why `e2e/visual.spec.ts` is left out of CI (most likely font rendering differs between
   Windows and Linux). Either run it in CI with snapshots made on the CI image, or document in `docs/testing.md` why it
   stays local and when to run it.
5. **Lab check.** Add the Lighthouse command from `docs/seo.md` as a documented manual step with target scores for
   the home page, one tool page and one guide. Do not add Lighthouse as a dependency.

## Rules

- A budget is a guard, not a target to game: do not split code just to pass.
- CI time should grow by no more than about two minutes.
- No third-party reporting service. Results stay in the CI log.

## Done when

- CI fails when a tool page's first-load JavaScript grows past its budget (shown by a temporary test commit that is
  then reverted) and when coverage drops below the floor.
- The two files have tests, and `docs/testing.md` explains the gates.

## What was done

1. **Size budget.** `scripts/check-bundle-size.mjs` (`pnpm run check:bundle`) reads the build: Next's
   `diagnostics/route-bundle-stats.json` for the route chunks, and the tool loader table in the client bundle for each
   tool's own chunks, because every tool page ships the same HTML and loads its tool afterwards. Sizes are gzip bytes.
   Measured 2026-12-13: shared 303.7 KB; tool pages 315 to 394 KB for ordinary tools (typical 327 KB, largest ordinary
   357 KB) and 510 to 560 KB for the 49 that load pdf-lib. Budgets about 3% above: shared 313 KB, tool page 368 KB, pdf-lib
   tools 578 KB, SQL Formatter 406 KB (its own library, 75 KB). New job `bundle-size` in `.github/workflows/ci.yml`, run
   after a build, in parallel with the other jobs. Tests: `apps/web/tests/bundle-size.test.ts`.
2. **Coverage floor.** `vitest.config.ts` thresholds: statements and lines 70.5, branches 80.5, functions 64, set under the
   measured 70.81, 81.06 and 64.59. `@vitest/coverage-v8` was already a dev dependency; nothing was added.
3. **Missing tests.** `packages/core/tests/pdf-content.test.ts` (24 tests; hand-worked PNG and TIFF predictor rows, the
   standard's LZW and ASCII85 examples, the tokenizer). `image-trace-limits.ts` needed no new test:
   `image-trace.test.ts` already refuses a picture over the limit through the constant, and coverage shows the file at
   100%.
4. **Visual spec.** It is left out of CI because baselines are per operating system (the committed ones are `win32`) and
   CI runs Linux. Documented in `docs/testing.md` with when to run it. The stale baselines for home, catalogue and requests
   (light and dark) were regenerated and looked at. The request board's idea date is now masked with `data-visual-mask`.
5. **Lab check.** The Lighthouse command and target scores are in `docs/testing.md`; Lighthouse is not a dependency.

**How each gate was proven locally, with a temporary change that was undone before the commit:** a 3,000-line untested file
made coverage fall to 67.4% and `vitest --coverage` exited 1 ("does not meet global threshold"); 75 KB of incompressible
text added to the Word Counter made it 400,407 bytes against its 376,832 budget and the check exited 1. **Not verified:** the
CI wiring, since nothing is pushed, and that the budgets hold on the CI image (measured on Windows).
