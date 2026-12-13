# 005 Competitor pages: Toolwright next to iLovePDF, Smallpdf, Adobe Acrobat online, PDF24 and TinyPNG

Status: waiting on owner: approve the text (2026-12-13)

Depends on: 004 (data file, rules, hub). Do 002 first if possible: its saved measurements fill the "where is the file
processed" row.

## Why

Each "X alternative" and "Toolwright vs X" search deserves one page that answers it fully. One page per competitor
serves both searches, so there are no separate thin "alternative" posts to keep in sync.

## What to build

1. **Route** `/compare/[competitor]` (`apps/web/src/app/compare/[competitor]/page.tsx`), static, with
   `generateStaticParams` from `apps/web/src/content/comparisons.ts` and `dynamicParams = false`.
2. **Five pages:** `ilovepdf`, `smallpdf`, `adobe-acrobat`, `pdf24`, `tinypng`. Add each competitor and its claims to
   the data file, every claim read from the competitor's own page on the day of writing, or taken from a task 002
   measurement.
3. **Page content**, in this order:
   - H1 in the form "<Name> alternative that never uploads your file" and a title that contains both "alternative" and
     "vs" naturally (check the length bands used for guides).
   - An answer-first paragraph: what is the same, what is different, in two or three sentences.
   - The two-column table (Toolwright, competitor) from the data file.
   - "Where <Name> is the better choice": an honest list (for example a desktop app, team features, e-signature
     requests, formats Toolwright does not have). Every item must be true on the day of writing.
   - "The same jobs on Toolwright": links to the matching tools (Merge PDF, Compress PDF, and so on).
   - "How we checked" with the date and the source links, and a short FAQ.
4. **Markup:** `pageMetadata()`, BreadcrumbList (Home > Compare > Name), FAQPage. A social card per page.
5. **Links:** from the hub (task 004), and from the matching category pages (`/category/pdf`, `/category/image`).

## Rules

- All rules from task 004 apply. The source-and-date test must cover every new claim.
- Do not target a competitor's brand name alone in the title or H1 ("iLovePDF" alone is their page, not ours).
- Do not copy wording from the competitor's site beyond the short fact being cited.
- If a competitor's page cannot be read (region lock, sign-in wall), write that in the cell instead of guessing.

## Done when

- Five pages are live in the sitemap and pass lint, typecheck, unit tests and the e2e SEO and axe specs.
- Every claim has a source link and a date, and the owner has read all five pages and agreed to publish.
- `docs/seo.md` has a re-check date six months out.
