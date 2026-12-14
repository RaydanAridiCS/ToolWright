# 002 Research page: which online PDF and image tools upload your file?

Status: waiting on owner: read the results table and approve publishing (2026-12-14)

## Why

Google sends almost no visitors because no outside site links to toolwright.com (checked 2026-12-06: the only links
are our own social accounts, the GitHub repo and raydan.dev). Tool pages rarely earn links. A page with original,
checkable measurements does: privacy blogs, Reddit and Hacker News link to "we tested N services" pages. It is also the
most honest proof of the brand promise.

## What to build

A guide at `/guides/which-online-tools-upload-your-files` (follow the existing guides in
`apps/web/src/content/guides.ts`; same byline, article markup, sitemap entry and social card as the others).

1. **Method first.** Measure about 15 popular sites for 3 jobs: compress a PDF, merge two PDFs, compress a JPG. Pick the
   sites that rank in Google's top 10 for those searches (for example Adobe Acrobat online, Smallpdf, iLovePDF, pdf24,
   Sejda, Canva, pdfgear, ihatepdf, Drawboard) and include Toolwright.
2. **Measure, do not assume.** For each site and job: open a fresh browser profile, open DevTools > Network with
   "Preserve log", run the job with the same small test file made for this (a generated 2-page PDF and a JPG with no
   personal data), and record whether the file's bytes leave the browser (a POST or PUT whose size is near the file
   size, or a multipart upload). Note the destination host, whether an account was needed, and whether a watermark
   or limit appeared. Save a HAR or a screenshot of the Network panel for each row in `docs/research/upload-test/`
   (git-tracked, file names `<site>-<job>.png`). Do not create accounts, do not pay, and do not accept anything beyond
   what the job needs (decline cookies where possible).
3. **Page content:** a short answer at the top, the results table (site, job, uploaded yes/no, where to, account needed,
   date tested), the method in steps so a reader can repeat it in 2 minutes, and a "how to check any tool yourself"
   section that links to the existing guide `/guides/does-this-tool-upload-my-files`. State the test date in the title
   area. Report only what was observed. No adjectives about competitors, no claims about what they do with files, and
   say plainly that uploading is not proof of misuse; many services delete files after an hour.
4. **Internal links:** link the page from `/privacy`, `/guides`, and the "Why it is private" area of the PDF and image
   tool pages if one exists (do not redesign anything to add it).
5. **Re-test note:** add a "Last tested" date and a line in `docs/seo.md` saying to re-run it every 6 months.

## Rules

- Every row must come from a saved measurement. If a site cannot be tested (blocked, needs an account, region-locked),
  write that in the row instead of guessing.
- Keep the existing guide tests passing and add the new guide to any list a test checks (`apps/web/tests/seo.test.ts`,
  `e2e/seo.spec.ts`).
- Design follows `docs/design-language.md` (Workshop Ledger). No orange.

## Done when

- The page is live in the sitemap, passes `pnpm lint`, `pnpm typecheck`, `pnpm test` and the e2e SEO and axe specs.
- Every table row has a matching file in `docs/research/upload-test/`.
- The owner has read the table and agreed to publish it (it names other companies, so this is his call).
