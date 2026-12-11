# 013 Category pages: FAQ, guides and a "most used" row

Status: done (2026-12-11)

## Why

The ten category pages target broad searches such as "pdf tools" and "image tools online". Today each has a 100 to 200
word intro and the list of tools. They have no FAQ, do not link to guides, and do not point to the tools most people
want first.

## What to build

1. Add to `packages/tools/src/seo/category-content.ts`, per category: a `faq` of 3 to 5 real questions (for example
   "Are PDF files uploaded?", "Is there a file size limit?", "Do the PDF tools work offline?") and a `mostUsed` list of
   up to 6 slugs.
2. Render on `apps/web/src/app/category/[category]/page.tsx`: the "most used" row above the full list, the FAQ below
   it, and "Guides for this category" (guides whose `tools` belong to the category).
3. Add FAQPage markup for the category FAQ in the same way the tool page does.
4. Tests: every category has a FAQ and a `mostUsed` list of real slugs from that category; answers are checked
   against the tools they describe.

## Rules

- `mostUsed` is an editorial pick, not a measurement: the site has no analytics. Label the row "Start here" or
  similar. Do not write "most popular" or any wording that implies usage numbers.
- Answers must be true for every tool in the category, or name the exception.
- Layout follows `docs/design-language.md`: numbered ledger rows, no card grid.

## Done when

- All ten category pages show the three new sections and carry FAQPage markup that matches the visible text.
- Lint, typecheck, unit tests, e2e SEO, axe and visual specs pass.
