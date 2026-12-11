# 003 SEO hygiene: markup on the static pages, sitemap date, stale numbers

Status: done (2026-12-11)

## Why

A read of the SEO setup on 2026-12-11 found a few small gaps. None is serious alone, but they are cheap to close and
they make the site consistent for crawlers and answer engines.

## What to build

1. **Structured data on the four static pages.** `/about`, `/privacy`, `/contribute` and `/requests` emit no JSON-LD.
   Add a BreadcrumbList to each, an `AboutPage` on `/about`, and a plain `WebPage` on the other three. Add the builders
   to `apps/web/src/lib/structured-data.ts` and render them with `apps/web/src/components/json-ld.tsx`, the same way
   `apps/web/src/app/guides/page.tsx` does.
2. **Sitemap date for `/requests`.** `apps/web/src/app/sitemap.ts` leaves `/requests` without a `lastModified`, although
   `scripts/gen-lastmod.mjs` already computes one. Use it.
3. **Stale number in the docs.** `docs/seo.md` says the sitemap has 133 URLs. Replace the fixed number with wording that
   cannot go stale ("every indexable URL; run the sitemap test for the count") or with the current count taken from the
   built sitemap.
4. **Not-found page.** `apps/web/src/app/not-found.tsx` sets its own title and noindex by hand. Move it to
   `pageMetadata()` in `apps/web/src/lib/seo.ts` with `noindex`, so every page uses the one helper.

## Rules

- Markup must describe what the page really shows. No ratings, reviews or counts (a test fails on them).
- Do not add `twitter:site`: the brand has no X account today. Leave a comment in `seo.ts` saying where to add it.
- No visible design change.

## Done when

- `apps/web/tests/seo.test.ts` covers the new builders, and `e2e/seo.spec.ts` finds JSON-LD on the four pages.
- `pnpm run lint`, `pnpm run typecheck`, `pnpm test` and `pnpm run e2e` pass.
