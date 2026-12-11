# 012 A `/changelog` page and a feed

Status: done (2026-12-11)

## Why

New tools and fixes ship often, but the only record is `CHANGELOG.md` in the repository. A page on the site shows
visitors and crawlers that the project is alive, gives a place to link to when a tool ships, and a feed lets people
and aggregators follow without an account or an email list.

## What to build

1. **`/changelog`** (`apps/web/src/app/changelog/page.tsx`), static. Read `CHANGELOG.md` at build time and render the
   releases as ledger rows: date, heading, and the list of changes. Link each mentioned tool to its page where the
   name matches a tool in the registry.
2. **A feed** at `/feed.xml` (Atom), built at build time, with one entry per guide (from
   `apps/web/src/content/guides.ts`) and one per changelog release. Add `<link rel="alternate"
   type="application/atom+xml">` in `apps/web/src/app/layout.tsx`.
3. Wire `/changelog` into the sitemap, the footer, `apps/web/src/lib/llms.ts`, `scripts/gen-lastmod.mjs` (date of the
   last commit to `CHANGELOG.md`) and `PAGES` in `e2e/a11y.spec.ts`. Give it `pageMetadata()`, a BreadcrumbList and a
   social card.
4. The Docker build has no `.git` and may not copy `CHANGELOG.md`; check the `Dockerfile` and `.dockerignore` so the
   file is present at build time.

## Rules

- Parse the Markdown with the `marked` already in the project; do not add a dependency. Output must be escaped or
  sanitised: the changelog is trusted, but the page must not become an HTML injection path.
- `apps/web/tests/design-rules.test.ts` bans some words anywhere in source. The changelog is content read from a file,
  not source, but check the test still passes.
- The feed has no tracking parameters and lists only pages that exist.

## Done when

- `/changelog` and `/feed.xml` answer 200 in the production build; the feed validates as Atom.
- Lint, typecheck, unit tests, e2e SEO and axe specs pass, including against the Docker image.
