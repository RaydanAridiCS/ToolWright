# 039 Request board moderation: a maintainer command, no new public route

Status: waiting on owner: run list on the live board after 001 part B

Note (2026-12-14): built and tested against PGlite. The Docker image build was not completed: `pnpm install` inside
Docker timed out twice downloading the large packages. The bundled command was run in `node:22-alpine` by itself.

Owner: agent builds, owner runs it

Depends on: 001 part B (live database migrated).

## Why

The board has statuses (open, planned, building, shipped, declined), but `setStatus` in `packages/db/src/service.ts`
can only be called from code. There is no way to mark an idea as shipped, decline one, or remove spam without writing
SQL by hand. A public admin page would add a login and an attack surface to a site that has neither.

## What to build

1. A command-line script next to `packages/db/scripts/migrate.mjs`, shipped in the image the same way (see the
   `migrator` folder in the `Dockerfile`), so the owner runs it inside the container:
   - `list` (newest first, with status and vote count; filter by status or text)
   - `set-status <id> <status>`
   - `remove <id>` (deletes the idea and its votes)
   - `remove-votes <id> --since <time>` (for a burst of inflated votes, see task 038)
2. Every change prints what it will do and needs `--yes` to apply. Without it, the command is a dry run.
3. Changes go through the service and repository layer in `packages/db/src/`, not raw SQL, so validation and tests
   apply. Add the missing repository methods with tests (the suite uses PGlite, see `packages/db/tests/`).
4. Document it in `docs/request-board.md` and `docs/maintainers.md`: how to open a shell in the container, the
   commands, and examples.
5. Show status on the public board if it is not already clear, so a "shipped" idea links to the tool that came of it
   (a `shippedUrl` field is optional; add it only if the schema change is small and migrated properly).

## Rules

- No HTTP route for moderation. No password or admin token in the app.
- The script reads `DATABASE_URL` from the environment it runs in. The agent never runs it against the live database
  and never reads environment files; the owner runs it.
- Deleting is permanent: the dry run is the default.
- Any schema change is a new migration file in `packages/db/drizzle/`, never an edit to an existing one.

## Done when

- The commands work against the test database in the suite, including the dry-run default.
- The docs explain the routine, and the owner has run `list` on the live board.
- Lint, typecheck and unit tests pass, and the Docker image builds with the script inside.
