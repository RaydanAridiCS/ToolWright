# Maintainer notes

Operational details for people who run the official toolwright.com deployment or cut releases.

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | build | Canonical URL for metadata, sitemap and Open Graph (default `https://toolwright.com`) |
| `NEXT_PUBLIC_REPO_URL` | build | Link target for the GitHub buttons |
| `DATABASE_URL` | runtime | Postgres connection string for the request board. If unset, an in-memory store is used and the UI shows a demo-mode notice. |

`NEXT_PUBLIC_*` values are inlined at build time.

## Database

- Schema lives in `packages/db/src/schema.ts`; SQL migrations are generated into `packages/db/drizzle/` and **committed**.
- Create a migration: `pnpm run db:generate`. Apply: `DATABASE_URL=… pnpm run db:migrate`.
- Review the generated SQL before committing. CI applies every migration to an in-process Postgres (PGlite) in the test suite.
- Use a pooled connection string on serverless platforms. The app opens one connection per instance (`max: 1`, `prepare: false` for pooler compatibility).
- Hosted Postgres (Neon, Supabase, Railway, RDS and others) normally requires SSL: end the connection string with `?sslmode=require`.
- The app gives up on an unreachable database after 10 seconds, so visitors see an error instead of a hung page. `GET /api/health` tells you which problem it is (see the go-live checklist below).

### Moderating the request board

There is no admin page and no admin route by design (no accounts or passwords to protect). Moderation is a command you run where `DATABASE_URL` is set. It goes through the same service and repository code as the site, and every change is a **dry run unless you add `--yes`**.

In the server's terminal (the prompt is `/app $`), or after `docker exec -it <container> sh` where you run the container yourself:

```bash
node migrator/moderate.mjs help
node migrator/moderate.mjs list                                  # newest first: id, status, votes, created (UTC), title
node migrator/moderate.mjs list --status open --search pdf --limit 20
node migrator/moderate.mjs set-status <id> shipped               # prints what it would change
node migrator/moderate.mjs set-status <id> shipped --yes         # changes it
node migrator/moderate.mjs remove <id> --yes                     # deletes the idea and its votes, permanently
node migrator/moderate.mjs remove-votes <id> --since 6h --yes    # deletes the votes on <id> cast in the last 6 hours
```

From a checkout, against a database that accepts connections from your machine: `DATABASE_URL=… pnpm run db:moderate list` (it bundles `packages/db/scripts/moderate.ts` first, then runs it).

- `--since` takes a span back from now (`30m`, `6h`, `2d`) or a time with its zone (`2026-12-14T08:00Z`, `2026-12-14T10:00+02:00`). A time without a zone is refused, so the server's time zone never changes what gets deleted.
- Exit codes: 0 done (including a dry run), 1 failed (unknown id, database problem), 2 the command was not understood.
- Titles come from the public, so control characters and direction overrides in them are printed as `?`. The command never prints the connection string or a database error message.
- Statuses are `open`, `planned`, `building`, `shipped` and `declined`; the board shows every status except `open` as a badge on the idea.

For a burst of inflated votes (task 038), find it with the read-only query below in your provider's SQL console, check the idea with `list`, then remove the votes from the start of the burst with `remove-votes <id> --since <time>`, first without `--yes`. Votes are anonymous, so this removes every vote on that idea since that time, including any real ones cast in the same window.

```sql
-- see what's popular
select r.title, count(v.*) as votes
from tool_requests r left join tool_request_votes v on v.request_id = r.id
group by r.id order by votes desc limit 20;
-- board health: spot bursts of single-use tokens voting on one idea in the same hour
with voter_totals as (
  select voter_hash, count(*)::int as total_votes
  from tool_request_votes
  group by voter_hash
)
select r.id as request_id,
       r.title,
       date_trunc('hour', v.created_at) as hour_utc,
       count(*)::int as single_vote_tokens
from tool_request_votes v
join voter_totals vt on vt.voter_hash = v.voter_hash and vt.total_votes = 1
join tool_requests r on r.id = v.request_id
where v.created_at >= now() - interval '7 days'
group by r.id, r.title, date_trunc('hour', v.created_at)
having count(*) >= 5
order by single_vote_tokens desc, hour_utc desc;
```

## Hosting requirements

The site is a standard Next.js app: static pages plus two small Node route handlers. Any host that supports Next.js 16 works. Requirements to preserve the privacy model:

- Serve the headers from `next.config.ts` unmodified (especially `Content-Security-Policy`). If a proxy or CDN adds scripts (analytics, "email obfuscation", bot-challenge widgets), that breaks the CSP and the promise. Disable such features or update the policy deliberately and document it on the privacy page.
- Do not add third-party analytics. If aggregate stats are ever wanted, use a cookieless, first-party approach and update `/privacy` first.
- `/sw.js` must be served with `Cache-Control: no-cache` (already configured) so service-worker updates roll out.

## Container image

The repository's `Dockerfile` builds the web app as a small production image, for deploying the official site to any container platform. It uses Next.js's *standalone* output (enabled only for the image build via `NEXT_OUTPUT=standalone`, so `pnpm run build` / `pnpm start` are unchanged).

```bash
docker build -t toolwright \
  --build-arg NEXT_PUBLIC_SITE_URL=https://toolwright.com \
  --build-arg NEXT_PUBLIC_REPO_URL=https://github.com/<org>/toolwright .

docker run -p 3000:3000 -e DATABASE_URL=postgres://… toolwright
```

| Build argument | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://toolwright.com` | Canonical URLs, sitemap, Open Graph. Baked into the build. |
| `NEXT_PUBLIC_REPO_URL` | `https://github.com/RaydanAridiCS/toolwright` | GitHub links. Baked into the build. |
| `NEXT_BUILD_CPUS` | `4` | Build parallelism. Lower it if the build is killed for lack of memory (a constrained Docker VM can run out of RAM with many workers). |
| `NODE_VERSION` | `22` | Node.js major version for all stages. |
| `TOOLWRIGHT_AI_TRAINING` | unset (allow) | Set to `block` to tell AI *training* crawlers (GPTBot, ClaudeBot, Google-Extended, CCBot, Applebot-Extended) not to crawl. Search and answer crawlers stay allowed. Read at build time. See [seo.md](seo.md). |

Runtime environment: `DATABASE_URL` (optional; without it the request board uses its in-memory demo store), `PORT` (default `3000`).

What you get: a multi-stage build (~350 MB), running as a non-root user (`nextjs`, uid 1001), with a `HEALTHCHECK` that requests `/`. The security headers and service worker are served by the app itself, so they are present in the container exactly as in `pnpm start`.

### Migrations

The container applies new migrations every time it starts, before the server: `node migrator/migrate.mjs` runs, then `node apps/web/server.js`. A redeploy or restart is therefore enough after a release that adds a migration.

- It is safe to repeat. Drizzle records each applied migration in `drizzle.__drizzle_migrations` and skips it next time, so a normal start logs `applied: the database was already up to date`.
- If it fails (database down, wrong password, a migration Postgres rejects), it logs one `failed: …` line and the site **starts anyway**, because the tools never touch the database. `/api/health` then reports the problem. Without `DATABASE_URL` it logs that there is nothing to migrate.
- It never prints the connection string, host or user.

To run it by hand, open the server's terminal (the prompt is `/app $`) and run:

```bash
node migrator/migrate.mjs
```

It exits 0 and prints `applied: …` on success, or prints `failed: …` and exits 1. The image has no pnpm or drizzle-kit: the migrator (`packages/db/scripts/migrate.mjs`) needs only `drizzle-orm` and `postgres`, which the image copies into `/app/migrator/node_modules` together with the committed SQL in `/app/migrator/drizzle`. The moderation command sits next to it as `/app/migrator/moderate.mjs`, one file bundled at build time by `packages/db/scripts/build-moderate.mjs` (see [Moderating the request board](#moderating-the-request-board)).

From a checkout, without the server's terminal, either run `DATABASE_URL=… node packages/db/scripts/migrate.mjs` or the one-off job from the `migrate` build target (the database must accept connections from your machine):

```bash
docker build --target migrate -t toolwright-migrate .
docker run --rm -e DATABASE_URL=postgres://… toolwright-migrate
```

Do not paste the SQL files into a provider's SQL console: drizzle would not record them, and the next run would try to create the same tables again and fail.

### Verifying an image

The end-to-end suite can run against any running instance, including a container:

```bash
docker run -d -p 3000:3000 --name tw toolwright
E2E_BASE_URL=http://localhost:3000 pnpm dlx playwright test e2e/privacy.spec.ts e2e/home.spec.ts e2e/requests.spec.ts
```

Remember to place a TLS-terminating reverse proxy or platform load balancer in front: the app serves plain HTTP and its CSP includes `upgrade-insecure-requests`. Keep any proxy from injecting scripts or analytics (see the hosting requirements above).

## Go-live checklist

`pnpm run check:deploy` reads the live site and prints PASS, WARN or FAIL for every line below, with the fix for each one that is not a PASS. It only makes GET requests and changes nothing. Pass a URL to check another host (`node scripts/check-deploy.mjs https://staging.example`). It exits 1 when anything FAILED, so it can gate a deploy.

| Check | What it proves | If it is not a PASS |
| --- | --- | --- |
| The site answers over HTTPS | `GET /` returns 200 | Check DNS, the container and the certificate. |
| `http://` goes to `https://` | Plain HTTP is redirected, with a 301 or 308 ideally | Turn on *Always Use HTTPS* at the CDN, or redirect port 80 at the proxy. |
| `www` redirects to the apex | `www.toolwright.com/tools/merge-pdf` ends at `toolwright.com/tools/merge-pdf` with a 301 or 308 | The name must reach the app (add it to the host's domains and the app's own redirect answers) or be redirected at the edge: a Cloudflare Redirect Rule from `https://www.toolwright.com/*` to `https://toolwright.com/${1}`, status 301, query string kept. A 503 means the host does not know the name. |
| Content-Security-Policy is intact | The policy still allows only the site's own origin | A proxy rewrote or removed the header. Serve the headers from `next.config.ts` unmodified. |
| No outside scripts in the page | Nothing was injected into the HTML | Turn off CDN features that inject scripts (Cloudflare Web Analytics auto-install, Rocket Loader, Email Address Obfuscation). They break the privacy promise and the policy. |
| Service worker is not cached | `/sw.js` is revalidated, so updates roll out | The app sends `no-cache` but the CDN overrides it. Cloudflare: *Browser Cache TTL* = *Respect Existing Headers*, plus a Cache Rule that bypasses cache for `/sw.js`. |
| `robots.txt`, `sitemap.xml`, `llms.txt` | They answer, name the real host and list 100+ URLs | `NEXT_PUBLIC_SITE_URL` is baked in at **build** time: set it as a build argument and redeploy. |
| Link-preview card and social crawlers | The home card is a 1200x630 PNG under 300 KB, and a WhatsApp-style request gets the full page | A firewall or bot-protection rule is blocking preview crawlers. Allow WhatsApp, facebookexternalhit, Twitterbot, LinkedInBot, TelegramBot, Slackbot and Discordbot. |
| Request board database and API | `/api/health` is healthy and `GET /api/requests` works | See the next section. |
| IndexNow key is live | Optional. The key file is deployed | `node scripts/indexnow.mjs init`, deploy, then submit. |

### The request board's database

1. Create a Postgres database with any provider.
2. Set `DATABASE_URL` as a **runtime** variable on the server (not a build argument), with `?sslmode=require` if the provider needs SSL.
3. Deploy or restart the container: it applies the migrations on start (see [Migrations](#migrations)).
4. Restart the app, then `curl https://toolwright.com/api/health`. A healthy board answers `{"ok":true,"database":{"mode":"postgres","state":"ok","persistent":true}}`.

`/api/health` never returns the connection string, the host or an error message. It answers 200 when the board works and 503 when it does not, so an uptime monitor can watch it. `state` says what is wrong:

| `state` | Meaning | Fix |
| --- | --- | --- |
| `unreachable` | The server cannot reach Postgres (refused, timed out, name not found, too many connections, starting up) | Check the host and port in `DATABASE_URL`, that the database is running, and its firewall or allow-list. |
| `rejected` | Postgres refused the login or the database name, or requires SSL | Check user, password and database name. Add `?sslmode=require`. |
| `not_migrated` | The connection works but the tables are missing | Restart the container, or run `node migrator/migrate.mjs` in its terminal, and read the line it prints. |
| `error` | Anything else | Look for the log line that starts with `Request board database problem`. |

With `"mode":"memory"` there is no `DATABASE_URL`: the board works but keeps ideas in the server's memory, resets on every restart and shows visitors a "Demo mode" note. That is fine for local work and wrong for the live site.

While the database is down the rest of the site is unaffected. The board shows "The board is taking a break" with a *Try again* button, the API answers 503 with `Retry-After: 60`, and the home page ticket keeps what the visitor typed and links to the board. Do **not** point the container `HEALTHCHECK` at `/api/health`: a database outage would then restart containers that are serving the site fine.

### If the site is behind Cloudflare

Live header measurement on `https://toolwright.com` (2026-12-11, HEAD on `/`, `/tools/merge-pdf`,
`/ocr/worker.min.js`, `/api/health`):

- App headers arriving intact on all four: `Content-Security-Policy` (`script-src 'self' 'wasm-unsafe-eval'
  'unsafe-inline'` scoped to `/ocr/worker.min.js` only), `Cross-Origin-Opener-Policy: same-origin`,
  `Permissions-Policy`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, plus `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store` on `/api/health`.
- Edge headers added by Cloudflare: `Server: cloudflare`, `CF-RAY`, `cf-cache-status` (`DYNAMIC` on HTML and
  `/api/health`, `MISS` on `/ocr/worker.min.js`), `alt-svc: h3=":443"; ma=86400`, `Nel` (`cf-nel`) and `Report-To`.
- Missing prior to this release: `Strict-Transport-Security` and `Cross-Origin-Resource-Policy` (now set in
  `apps/web/next.config.ts`).

#### CDN dashboard checklist (owner confirmation)

Compare each item below against the Cloudflare dashboard for `toolwright.com` and tick once confirmed:

- [ ] **TLS mode:** *SSL/TLS > Overview* set to **Full (strict)** with a valid origin certificate.
- [ ] **Minimum TLS version:** *SSL/TLS > Edge Certificates > Minimum TLS Version* set to **TLS 1.2** (or higher).
- [ ] **HTTP to HTTPS redirect:** *SSL/TLS > Edge Certificates > Always Use HTTPS* enabled (301/308 permanent redirect).
- [ ] **HSTS:** App sends `Strict-Transport-Security: max-age=31536000`. Decide whether to add `includeSubDomains`
      (only after confirming every subdomain serves HTTPS); do not enable `preload` until `includeSubDomains` is proven.
- [ ] **Headers added by the edge:** Confirm Cloudflare does not strip or rewrite `Content-Security-Policy`,
      `Strict-Transport-Security`, `Cross-Origin-Resource-Policy`, `Cross-Origin-Opener-Policy`,
      `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` or `Permissions-Policy`. Decide whether to disable
      *Network > Network Error Logging* so Cloudflare stops adding `NEL` and `Report-To` headers.
- [ ] **Script injection features off:** Confirm *Web Analytics* auto-install, *Rocket Loader* and *Email Address
      Obfuscation* are all disabled (any injected script violates the CSP and the privacy promise).
- [ ] **Caching rules:** *Caching > Configuration > Browser Cache TTL* = **Respect Existing Headers**; bypass cache for
      `/sw.js` (so service-worker updates roll out); do **not** enable *Cache Everything* on HTML (Next.js sends
      `s-maxage=31536000` on static pages, which would outlive a deploy unless purged every time).
- [ ] **Bot and WAF rules for link-preview crawlers:** Confirm *Security > Bots / WAF* does not block `WhatsApp`,
      `facebookexternalhit`, `Twitterbot`, `LinkedInBot`, `TelegramBot`, `Slackbot` or `Discordbot` from fetching HTML
      or `/opengraph-image` cards (verify with `pnpm run check:deploy`).
- [ ] **Request board edge rate-limit rule (owner to create):** In *Security > WAF > Rate limiting rules*, create a
      rule so IP-based throttling lives at the edge (the app never stores IP addresses):
      - **When incoming requests match:** URI Path starts with `/api/requests` **AND** Request Method is in
        `POST`, `DELETE`.
      - **With the same characteristics:** IP address.
      - **When rate exceeds:** `20` requests per `1 minute` (or `10` requests per `1 minute` if spam appears).
      - **Action:** Block (HTTP `429`) for `60 seconds`.
      - After creating it, confirm a normal vote and idea submission on `/requests` still succeed.

### Backups and monitoring

- Turn on your provider's automatic Postgres backups. The tables are small and hold only hashed tokens, titles and descriptions.
- Point an uptime monitor at `https://toolwright.com/api/health`.
- Run `pnpm run check:deploy` after every deploy.

## Releasing

1. Make sure `main` is green: lint, typecheck, unit tests, e2e (including accessibility).
2. `pnpm run docs:tools` and commit if `docs/tools.md` changed.
   Also `pnpm run docs:seo` (the keyword map) and `node scripts/gen-lastmod.mjs` (sitemap dates; commit `apps/web/src/lib/lastmod.generated.json` if it changed).
3. Bump `CACHE_VERSION` in `apps/web/public/sw.js` **only** if the caching strategy changed (build assets are content-hashed, so normal releases don't need it).
4. Tag the release (`vX.Y.Z`) and publish release notes grouped as *New tools · Improvements · Fixes*.
5. After deploy, run `pnpm run check:deploy` (see the go-live checklist above) and spot-check a tool page and `/requests` in a browser.
6. Optional: tell Bing about the changes with `node scripts/indexnow.mjs submit --since <date>` (see [seo.md](seo.md#indexnow)), and request indexing of new pages in Google Search Console.

## Dependency hygiene

- Review updates monthly. Prefer small, widely-used libraries. Current runtime dependencies of note: `pdf-lib` (PDF), `qrcode`, `marked` + `dompurify` (Markdown), `diff`, `js-yaml`, `papaparse`, `sql-formatter`, `cronstrue`, `exifr`, `fflate`, `@scure/bip39` (passphrase word list), `cmdk`, `zod`, `drizzle-orm`, `postgres`. Loaded on demand and kept behind one file each: `pdfjs-dist` (PDF page images), `mermaid` (diagrams), `svgo` (SVG optimizer, about 800 KB), `gifenc` and `omggif` (GIF encode and decode) and `imagetracerjs` (image tracing). `imagetracerjs` has had no release for years and ships no types (it is wrapped in `core/src/image-trace.ts` with one `@ts-expect-error`); if it ever becomes a problem, Image to SVG is the only tool that needs replacing.
- The crop, PDF to Images, PDF to Text, XML, subnet and barcode tools added no dependencies. PDF to Images and PDF to Text reuse `pdfjs-dist` (through `shared/pdf-raster.ts`) and `fflate` (ZIP), so a PDF.js upgrade is the thing to re-test for them: run `e2e/more-tools.spec.ts` and `e2e/files.spec.ts`. Their unit tests also read the PDF fixtures with PDF.js's Node build.
- Anything that handles untrusted input (`marked`, `dompurify`, `js-yaml`, `pdf-lib`, `exifr`) deserves prompt security updates. The XML reader is our own code; its tests include a billion-laughs file, an external-entity file and 50,000-deep nesting, so run them before changing it.
- `pnpm audit` runs against the lockfile; investigate anything reachable from user input.

### Supply-chain checks in CI

The `supply-chain` job in `.github/workflows/ci.yml` and the separate `.github/workflows/codeql.yml` workflow guard
dependencies and GitHub Actions:

- **Automated updates (`.github/dependabot.yml`):** Dependabot was chosen over Renovate because it is built into GitHub
  and needs no external app or extra token. It opens weekly grouped PRs for `development-tools`, `framework` and
  `tool-libraries`, plus weekly `github-actions` updates to refresh pinned commit hashes. Security updates open
  immediately and ungrouped. Pinned heavy libraries (`pdfjs-dist`, `mermaid`, `mammoth`, `gpt-tokenizer`, `svgo`,
  `docx`, `gifenc`, `omggif`, `imagetracerjs`, `libheif-js`, `@pdf-lib/fontkit`, `@fontsource/noto-sans`) are excluded from groups so
  each gets its own PR and manual tool check.
- **Production audit (`pnpm run check:audit` / `scripts/check-audit.mjs`):** Runs `pnpm audit --prod --json` and fails
  on `high` or `critical` findings (local installs keep `audit=false` in `.npmrc` because CI enforces this). When an
  audit fails, upgrade to the smallest patched version and test the tools it touches. If an advisory is proven
  unreachable, add it to `AUDIT_ALLOWLIST` in `scripts/check-audit.mjs` with a `reason` and an ISO `reviewBy` date;
  expired entries fail CI automatically.
- **Licence check (`pnpm run check:licenses` / `scripts/check-licenses.mjs`):** Checks every installed production
  package against an MIT-compatible SPDX allow list. Recorded exceptions (`khroma`, `elkjs`, Next.js's optional
  server-side `@img/sharp*` native binaries, and the owner-approved `LGPL-3.0` exception for `libheif-js` served
  unmodified and separately under `/heic/`, documented in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)) are
  recorded in `LICENSE_EXCEPTIONS` with their reasons. If a new dependency fails this check, do not add an exception
  without owner approval.
- **Pinned GitHub Actions and permissions:** Every `uses:` reference in `.github/workflows/*.yml` is pinned to a full
  40-character commit hash with a trailing version comment, and workflows declare minimal `permissions:` at the top.
- **CodeQL (`.github/workflows/codeql.yml`):** Runs GitHub CodeQL static analysis for JavaScript and TypeScript on
  pushes to `main`, pull requests, and weekly on Monday mornings.
- **Release age (`pnpm-workspace.yaml`):** `minimumReleaseAge: 4320` tells pnpm 11 to refuse package versions published
  less than 3 days (4,320 minutes) ago during resolution. For an urgent security patch published more recently, add the
  specific `<pkg>@<version>` temporarily to `minimumReleaseAgeExclude` and remove it once the window passes.
- **Install scripts (`allowBuilds` in `pnpm-workspace.yaml`):** pnpm blocks lifecycle build scripts by default. Only
  three packages are listed:
  - `esbuild: true` — downloads/links the platform binary needed by Vitest and build tooling.
  - `tesseract.js: false` — explicitly disabled because its postinstall is only an optional fundraising message; the
    prebuilt OCR runtime needs no build script.
  - `unrs-resolver: true` — installs the native module resolution binary used by ESLint (`eslint-plugin-import`).

## Comparison sources

Comparison claims in `apps/web/src/content/comparisons.ts` link to competitor pages and must stay true and within
183 days (`apps/web/tests/comparisons.test.ts`). To check whether cited pages still contain the key phrases behind each
claim, run the manual checker on your own machine:

```bash
node scripts/check-comparison-sources.mjs
node scripts/check-comparison-sources.mjs --competitor ilovepdf
node scripts/check-comparison-sources.mjs --json
```

Run it by hand only — never import it from the site and never run it in CI. It deduplicates fetches per `sourceUrl`
and prints `OK`, `MISSING` (phrases not found in the stripped page text), `ERROR` (HTTP error or timeout), or `SKIP`
(internal Toolwright claims and "Not stated on their site" rows). It exits `1` when any claim is `MISSING` or `ERROR`;
review any flagged row in a browser before updating `comparisons.ts`.

## Monitoring ideas

The app intentionally has no telemetry. For uptime, a simple external check on `/` and `/api/requests` is enough. Build-time and bundle-size regressions can be watched with `next build` output in CI.
