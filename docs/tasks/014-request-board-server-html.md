# 014 Request board: put the ideas in the server HTML

Status: todo

Depends on: 001 part B (the live database must be migrated and `/api/health` must answer 200).

## Why

`/requests` sends a static shell and loads the ideas in the browser. A crawler without JavaScript sees an empty board,
so the page that proves the project listens to its users has nothing to index, and visitors see a loading state first.

## What to build

1. Make `apps/web/src/app/requests/page.tsx` read the first page of ideas on the server through the service in
   `packages/db/src/service.ts`, revalidated on an interval (for example every 10 minutes), and pass them to
   `apps/web/src/components/request-board.tsx` as initial data.
2. Voting, sorting and submitting stay client-side and keep using `apps/web/src/lib/request-client.ts`.
3. The build has no database. The page must build and render with an empty list when `DATABASE_URL` is missing or the
   database is down, and must never fail the build or show an error page for that reason.
4. Use the date of the newest idea as the page's `lastModified` in the sitemap if that is simple; otherwise keep the
   generated date.

## Rules

- User-written titles and descriptions are rendered as text only. No HTML, no links made from user text.
- The visitor's own vote state still comes from the browser token; the server HTML is the same for everyone and
  carries no token or hash.
- No visual change beyond the removal of the first loading state.

## Done when

- `curl` of `/requests` in the production build shows idea titles in the HTML when the database has ideas, and an
  empty board without errors when it has none.
- `apps/web/tests/api.test.ts`, the request board tests in `packages/db/tests/`, and the e2e SEO and axe specs pass.
