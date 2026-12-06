# 001 Request board: create the database tables on the live site

Status: Part A done (2026-12-06): the container migrates on start, and `node migrator/migrate.mjs` works in its terminal.
Part B waiting on the owner: deploy, then check the "Done when" list.

## Problem

The request board (`/requests`, and the ticket on the home page) is down on https://toolwright.com.

Measured on 2026-12-06:

- `GET https://toolwright.com/api/health` answers 503 with
  `{"ok":false,"database":{"mode":"postgres","state":"not_migrated","persistent":true}}`
- `GET https://toolwright.com/api/requests` answers 503 ("The request board is taking a break").
- `node scripts/check-deploy.mjs` (run from a laptop checkout, not inside the server container) fails on these two lines only.

`not_migrated` means `DATABASE_URL` is set and Postgres accepts the login, but the tables do not exist. Nobody has ever run
`packages/db/drizzle/0000_init.sql` against the production database.

The owner tried `pnpm check:deploy` in the server's terminal (`/app $`). That cannot work: the runtime image is the
Next.js standalone output and has no pnpm, no drizzle-kit and no `scripts/` folder.

## What the database is for

Only the request board: visitors' tool ideas (`tool_requests`) and their votes (`tool_request_votes`, one row per
request and hashed voter). No accounts, no analytics, no tool data. Every tool runs in the browser and never touches it.

## Part A: make migrations runnable from the server's own terminal (code)

Today the only ways to migrate are the `migrate` Docker build target or `pnpm run db:migrate` from a checkout.
Neither fits a host where the owner only has a shell in the running container.

1. Add a small runtime migrator, for example `scripts/migrate-runtime.mjs`, that uses `drizzle-orm/postgres-js/migrator`
   (`migrate(db, { migrationsFolder })`) with the `postgres` client. It does not need drizzle-kit. It reads
   `DATABASE_URL`, prints only "applied" or a short error (never the connection string), and exits non-zero on failure.
2. Copy it and `packages/db/drizzle/` (SQL files plus `meta/_journal.json`) into the runner stage of the `Dockerfile`,
   and make sure `drizzle-orm` and `postgres` are present in the standalone output (`postgres` is already in
   `serverExternalPackages`; check that the migrator module is traced or copy it explicitly).
3. Document it in `docs/maintainers.md` (Migrations section): in the server terminal, run `node migrate.mjs` (or the path you pick).
4. Decide with the owner whether the container should also run it on start before `node apps/web/server.js`.
   Recommended: yes, because migrations are idempotent through drizzle's `__drizzle_migrations` journal and the
   board then cannot drift again. If startup migration fails, the site must still start (log it and carry on), because
   the tools do not depend on the database.
5. Tests: a unit test for the script's error handling without a database, and a run against a local Postgres in Docker
   (`docker run -p 55432:5432 postgres:17-alpine` on a spare port; never port 5432, which other projects use). Run it twice
   to prove the second run is a no-op, then `GET /api/health` on a local `next start` with that `DATABASE_URL` must say `ok`.

Do not point any script, migration or test at the production database. Only the owner runs Part B.

## Part B: apply it in production (owner)

Pick one:

- After Part A is deployed: open the server terminal and run the runtime migrator once (or just redeploy, if it runs on start).
- Without waiting for Part A: from a laptop checkout, `docker build --target migrate -t toolwright-migrate .` then
  `docker run --rm -e DATABASE_URL=<production url> toolwright-migrate`. The database must accept connections from
  the laptop (provider allow-list).

Do not paste `0000_init.sql` into the provider's SQL console by hand: drizzle would not record it in its journal, and
the next migration run would try to create the same types and tables again and fail.

## Done when

- `curl https://toolwright.com/api/health` answers 200 with `"state":"ok"`.
- `node scripts/check-deploy.mjs` shows no FAIL.
- Submitting an idea and voting on it at https://toolwright.com/requests works, and the idea is still there after a
  container restart.
