# 006 Compact comparison block on PDF and image tool pages

Status: waiting on owner: approve the text (2026-12-13)

Depends on: 004 and 005.

## Why

Most visitors land on a tool page, not on `/compare`. A short, sourced table under the tool answers "why use this one"
at the moment it matters, and gives every file-tool page a link to the comparison pages.

## What to build

1. A server component (for example `apps/web/src/components/comparison-block.tsx`) that reads
   `apps/web/src/content/comparisons.ts` and renders at most three rows (where the file is processed, account and free
   limits, watermark) for Toolwright and at most two competitors.
2. Show it on `apps/web/src/app/tools/[slug]/page.tsx` after the FAQ, only for tools in the `pdf` and `image`
   categories. PDF tools show PDF competitors; image tools show image competitors. Text and developer tools show
   nothing.
3. Under the table: one line "From each service's own website, checked <date>" with the source links, and links to the
   matching `/compare/<competitor>` pages.
4. The H2 is the same for every tool in a category (for example "How this compares"), so the block does not create
   near-duplicate headings stuffed with competitor names on 49 pages.

## Rules

- No new claims here: the block only shows rows that exist in the data file and pass its test.
- The block must be in the server HTML (no client fetch) and must not push the tool further down the page.
- If the data file has no competitor for a category, render nothing.

## Done when

- The block shows on every PDF and image tool page and on no other category, checked by a test.
- e2e SEO, axe (light and dark) and visual specs pass; the page still has exactly one H1.
- The owner has seen it on one PDF tool and one image tool and agreed.
