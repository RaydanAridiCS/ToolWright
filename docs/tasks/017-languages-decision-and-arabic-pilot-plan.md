# 017 Languages: decide, and plan an Arabic pilot

Status: waiting on owner: decide on languages

Plan written on 2026-12-14: `docs/i18n-plan.md`. `docs/roadmap.md` is updated after the decision.

Owner: agent writes the plan, owner decides

## Why

The site is English only, and `docs/roadmap.md` says translation is deliberately not started. Other browser toolboxes
publish their most used tools in twenty or more languages, and those pages are most of their indexed URLs. Translated
tool pages face far less competition than English ones. But translation done badly makes hundreds of thin pages, and
on 2026-12-06 only about a third of the English pages were indexed. This is a real decision, so this task produces a
plan and a recommendation, not code.

## What to build

A document `docs/i18n-plan.md` that covers:

1. **Whether and when.** The case for waiting until the English pages are indexed (task 015), and the signal that says
   it is time.
2. **A pilot in Arabic for the 20 most used tools.** Why Arabic first: the owner can review it, the OCR tools already
   ship Arabic data, and few tool sites serve it well.
3. **Routing and markup.** `/ar/...` paths, `hreflang` pairs with `x-default`, `<html lang dir>`, the sitemap, and what
   happens to the canonical. How `packages/tools/src/define.ts` would carry translated copy without doubling every
   `meta.ts`.
4. **Right-to-left.** What in `packages/ui` and the Workshop Ledger layout needs logical properties, which fonts
   cover Arabic (self-hosted only), and how the design tokens and contrast tests extend.
5. **What gets translated.** Page copy and tool interface text, not only titles. A page whose tool interface is still
   English is not a translated page.
6. **Who translates and who checks.** A named human check for every page before it ships; no unreviewed machine
   translation.
7. **Tests.** Length bands per language, no missing keys, axe in right-to-left, and the privacy spec unchanged.
8. **Cost.** Number of files, words to translate, and build time, measured from the repository.

## Rules

- No translated page is created in this task.
- The plan must keep every existing rule: no third-party fonts or scripts, no accounts, honest copy.

## Done when

- `docs/i18n-plan.md` exists with a clear recommendation (go, wait until a named signal, or do not do it) and the
  owner has decided.
- `docs/roadmap.md` is updated to match the decision.
