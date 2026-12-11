# 018 CI quality gates: size budgets, coverage floor, visual checks

Status: todo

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
