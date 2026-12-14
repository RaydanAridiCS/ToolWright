# Tool request board

The request board (`/requests`) lets visitors suggest tools and vote on ideas. It is the only feature with a server-side data store, so it is deliberately small and privacy-preserving.

## Behaviour

- Anyone can submit an idea (title 4–120 characters, optional description up to 1,000) and vote once per idea.
- No account. The browser creates a random token (`tw-token` in `localStorage`); the server stores only a **SHA-256 hash** of it, with separate hashes for "creator" and "voter" roles.
- Duplicate titles (case- and whitespace-insensitive) are rejected with a pointer to the existing idea.
- Each browser token may create **3 ideas per 24 hours** and cast **30 votes per 24 hours**. Titles containing links are rejected. A hidden **honeypot** field catches simple bots.
- State-changing endpoints (`POST` and `DELETE`) require same-origin requests (`Origin` and `Sec-Fetch-Site`), accept `x-tw-token` from the request header only (never the body), require `Content-Type: application/json` for requests with a body, and cancel streamed request bodies as soon as they pass 10 KB.
- IP-based rate limiting is configured at the CDN edge (Cloudflare, `POST`/`DELETE` on `/api/requests*`, see [maintainers.md](maintainers.md#cdn-dashboard-checklist-owner-confirmation)), never in the app or database, so the app stores no IP addresses.
- A creator's own idea starts with their vote.
- Statuses: `open`, `planned`, `building`, `shipped`, `declined`. Maintainers change status with the moderation command (see [Moderation](#moderation)). Every status except `open` shows as a badge on the idea. The board can be filtered to Open, Planned, In progress or Shipped, so visitors can see what got built.
- Ideas can also be added from the home page: the "Tool N is yours to name" ticket (N is the next free number) sends a real idea (4 characters or more) straight to this API and confirms it in place. With an empty or too-short field it just opens the board. If the server cannot take the idea, the ticket keeps what was typed and links to the board with it prefilled.
- If the database is down the board says so calmly with a *Try again* button (see `unavailable` below), and the rest of the site keeps working.

## HTTP API

All endpoints return JSON with `Cache-Control: no-store`. The browser token is sent in the `x-tw-token` header.

### `GET /api/requests`

Query: `sort=top|new` (default `top`), `status=open|planned|…`, `limit` (1–100, default 50), `offset`.

```json
{
  "persistent": true,
  "requests": [
    { "id": "…", "title": "Image background remover", "description": "…", "status": "open",
      "createdAt": "2026-10-19T12:00:00.000Z", "votes": 12, "hasVoted": false }
  ]
}
```

`hasVoted` is computed for the calling token. `persistent: false` means the in-memory fallback is in use (the UI shows a "demo mode" notice).

### `POST /api/requests`

Body: `{ "title": string, "description"?: string, "website"?: "" }` (the `website` honeypot must be empty or absent). Returns `201` with `{ "request": { … } }`.

### `POST /api/requests/:id/vote` and `DELETE /api/requests/:id/vote`

Add or remove the caller's vote. Both are idempotent and return `{ "votes": number, "hasVoted": boolean }`.

### Errors

```json
{ "error": { "code": "duplicate", "message": "Someone already suggested this…", "details": { "existingId": "…" } } }
```

| Code | HTTP | Meaning |
| --- | --- | --- |
| `invalid` | 400 / 413 / 415 | Validation failed, body not JSON, wrong `Content-Type`, or body too large (> 10 KB) |
| `forbidden` | 403 | Cross-origin state-changing request rejected (`Origin` or `Sec-Fetch-Site`) |
| `duplicate` | 409 | Same normalized title already exists |
| `rate_limited` | 429 | Too many new ideas (3/24 h) or votes (30/24 h) from this browser |
| `not_found` | 404 | Unknown request id |
| `unavailable` | 503 | The database cannot be reached or has no tables yet. Sent with `Retry-After: 60`. The cause is logged (`Request board database problem (...)`), never returned |
| `internal` | 500 | Unexpected error (details are logged, not returned) |

### `GET /api/health`

For deploy checks and uptime monitors (`pnpm run check:deploy` reads it). It never contains a connection string, host or error text.

```json
{ "ok": true, "database": { "mode": "postgres", "state": "ok", "persistent": true } }
```

`mode` is `memory` when `DATABASE_URL` is unset, `postgres` otherwise. `state` is `ok`, `unreachable`, `rejected`, `not_migrated` or `error`. The status is 200 when `ok` is true and 503 otherwise. What each state means and how to fix it is in [maintainers.md](maintainers.md#the-request-boards-database).

## Data model

Defined in `packages/db/src/schema.ts` (Drizzle, Postgres):

```
tool_requests
  id             uuid  PK default gen_random_uuid()
  title          varchar(120)
  normalized_title varchar(120) UNIQUE
  description    text
  status         request_status enum  default 'open'
  creator_hash   char(64)             -- sha256("toolwright:creator:" + token)
  created_at     timestamptz default now()

tool_request_votes
  request_id     uuid  FK → tool_requests(id) ON DELETE CASCADE
  voter_hash     char(64)             -- sha256("toolwright:voter:" + token)
  created_at     timestamptz default now()
  PK (request_id, voter_hash)
```

Vote counts are computed with a subquery, so there is no counter to drift out of sync, and the composite primary key makes duplicate votes impossible at the database level.

## Architecture

```
API route ──► RequestService ──► ToolRequestRepository (interface)
 (thin)        validation,        ├─ DrizzleToolRequestRepository  (Postgres)
               hashing,           └─ InMemoryToolRequestRepository (dev / tests)
               rate limiting
```

Routes only translate HTTP ⇄ service calls and map `ServiceError` to status codes. Swapping storage means implementing `ToolRequestRepository` and running the shared contract tests (`packages/db/tests/repository.test.ts`).

## Moderation

There is no moderation route and no admin token in the app. A maintainer runs a command where `DATABASE_URL` is set: in the container it is `node migrator/moderate.mjs`, from a checkout `DATABASE_URL=… pnpm run db:moderate`. Every change prints what it would do and changes nothing unless `--yes` is added.

| Command | What it does |
| --- | --- |
| `list [--status <status>] [--search <text>] [--limit <n>]` | Newest first, with id, status, vote count, creation time (UTC) and title. `--search` matches the title or description, ignoring case. Default limit 100. |
| `set-status <id> <status> [--yes]` | Changes the status (`open`, `planned`, `building`, `shipped`, `declined`). |
| `remove <id> [--yes]` | Deletes the idea and all its votes, permanently. |
| `remove-votes <id> --since <time> [--yes]` | Deletes the votes on one idea cast at or after `<time>` (`6h`, `2d`, or a time with its zone such as `2026-12-14T08:00Z`). |

Examples:

```bash
$ node migrator/moderate.mjs set-status 3f2c9a7e-5b1d-4c8e-9f60-2a4d7c1b8e93 shipped
Would change "JSON diff and merge" (3f2c9a7e-5b1d-4c8e-9f60-2a4d7c1b8e93, open, 12 votes) from open to shipped.
Dry run: nothing was changed. Run the same command with --yes to apply it.

$ node migrator/moderate.mjs remove-votes 3f2c9a7e-5b1d-4c8e-9f60-2a4d7c1b8e93 --since 2026-12-14T08:00Z --yes
Deleted 40 votes on "JSON diff and merge" (3f2c9a7e-5b1d-4c8e-9f60-2a4d7c1b8e93) cast since 2026-12-14T08:00:00.000Z. It now has 12 votes.
```

(The id, title and counts above are made up to show the format.) The command (`packages/db/src/moderation.ts`) calls `RequestService` maintainer methods, which validate the id, status and time and use the repository methods `remove`, `countRequestVotesSince` and `removeRequestVotesSince`. Its tests run against PGlite (`packages/db/tests/moderation.test.ts`), including the dry-run default and the bundled file. The routine (opening the container's shell, spotting vote bursts) is in [maintainers.md](maintainers.md#moderating-the-request-board).

## Working on it

```bash
# change packages/db/src/schema.ts, then:
pnpm run db:generate            # writes a new SQL migration into packages/db/drizzle
pnpm test -- --project db       # contract tests apply every migration to a real in-process Postgres

# apply migrations to a real database
DATABASE_URL=postgres://… pnpm run db:migrate
```

Set `DATABASE_URL` in `apps/web/.env.local` to use Postgres locally; leave it unset for the in-memory store.
