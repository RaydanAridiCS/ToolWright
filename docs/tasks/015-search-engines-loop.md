# 015 Search engines loop: verify, find what is not indexed, fix it, rewrite weak titles

Status: todo

Owner: owner (parts A and D), agent (parts B, C and E)

## Why

On 2026-12-06 about 55 of 175 pages were indexed in Google. The site has no analytics on purpose, so Google Search
Console and Bing Webmaster Tools are the only source of real data, and the keyword map still holds estimates. Nothing
else on this list can be judged without this loop.

## What to build

**A. Verify (owner).** Verify `toolwright.com` in Google Search Console and Bing Webmaster Tools by DNS record (no tag
or file in the site is needed). Submit `https://toolwright.com/sitemap.xml` in both.

**B. Find what is not indexed (agent, from the owner's export).** The owner exports the "Pages" report from Search
Console (indexed, and not indexed with the reason for each URL) into `owner-notes/` (git-ignored). Group the
unindexed URLs by reason: discovered but not crawled, crawled but not indexed, duplicate, redirect, not found.

**C. Fix the causes (agent).** For example: thin pages (see tasks 007 and 008), pages too deep in the link graph (add
links from category pages and related tools), near-duplicate answers between sibling tools (rewrite them), old URLs
still returning 404 (add redirects in `apps/web/next.config.ts`). Write what was found and changed in
`owner-notes/06-seo-and-aeo.md`.

**D. Real queries (owner export, monthly).** Export the "Queries" and "Pages" performance reports for the last 28
days.

**E. Use them (agent).** Replace estimates in `packages/tools/src/seo/keyword-map.ts` with the real queries where they
exist, and rewrite `seoTitle` and `seoDescription` for pages with many impressions and a low click rate. Run
`pnpm run docs:seo`. After each deploy that changes pages, run `node scripts/indexnow.mjs submit --since <date>
--send` and add that step to the release section of `docs/maintainers.md`.

## Rules

- Exports stay in `owner-notes/`; never commit them. They hold no personal data, but they are the owner's.
- Do not promise or predict a ranking anywhere, including in commit messages and docs.
- A title rewrite must still pass `packages/tools/tests/seo.test.ts` and must describe the tool truthfully.
- Do not rename slugs to chase a query; see "Renaming a slug safely" in `docs/seo.md`.

## Done when

- Both consoles are verified and the sitemap is accepted.
- Each unindexed group has a written cause and either a fix or a reason to leave it.
- The keyword map marks which entries are real queries and which are still estimates.
