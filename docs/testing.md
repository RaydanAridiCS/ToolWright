# Testing

Toolwright's promise is about trust, so the test suite is part of the product. It has four layers; each answers a different question.

| Layer | Tool | Question it answers | Location |
| --- | --- | --- | --- |
| Logic | Vitest (Node) | Is every function correct, including edge cases and bad input? | `packages/core/tests` |
| Data | Vitest + PGlite | Do both repository implementations satisfy the same contract, on a real Postgres engine? | `packages/db/tests` |
| UI | Vitest + Testing Library (jsdom) | Do components behave, does every tool mount, is the registry consistent? | `packages/ui/tests`, `packages/tools/tests`, `apps/web/tests` |
| End to end | Playwright + axe | Does the *built site* keep its privacy promise, work with real files, stay accessible and work offline? | `e2e/` |

## Running tests

```bash
pnpm test                  # all unit/component tests once
pnpm run test:watch        # watch mode
pnpm run test:coverage     # with a V8 coverage report (text summary + html in ./coverage)
pnpm dlx vitest run --project core               # one project: core | db | ui
pnpm dlx vitest run packages/core/tests/hash.test.ts   # one file
pnpm dlx vitest run -t "md5"                     # by test name

pnpm dlx playwright install chromium             # once
pnpm run e2e                                 # builds the site, starts it, runs all specs
pnpm dlx playwright test e2e/privacy.spec.ts     # one spec
pnpm dlx playwright test --ui                    # interactive runner
pnpm dlx playwright show-report                  # open the last HTML report
E2E_BASE_URL=http://localhost:3000 pnpm run e2e   # test an already-running server
```

The e2e suite runs against the **production build** (`next build && next start`) because that is what users get: the real security headers, the service worker and static rendering.

## Layer 1: logic tests (`packages/core/tests`)

These are the most numerous and the cheapest. Principles:

- **Use authoritative vectors.** RFC test vectors for MD5/SHA/HMAC/Base64/CRC-32, the jwt.io sample token, published amortization figures, WCAG contrast ratios, etc. If a standard has test vectors, use them.
- **Test the boundaries.** MD5's 55/56/64-byte padding boundaries, UTF-8 and emoji, empty input, leap days, DST transitions, month-end clamping.
- **Test failure.** Every function that can throw has a test for the message users will see.
- **Make randomness deterministic.** Inject a fake random source; also test statistical properties (e.g. every character class appears, no modulo bias). `packages/core/tests/randomness.test.ts` runs every generator with `Math.random` switched off and lists the few places where `Math.random` is allowed.
- **Round-trip properties.** `decode(encode(x)) === x` over many values; `fromRoman(toRoman(n)) === n`; converting every unit to every other and back.
- **Binary fixtures are built in the test.** The image-metadata and PDF tests construct minimal JPEG/PNG/WebP files and PDFs programmatically, so there are no binary blobs in the repo.
- **GIF fixtures come from a different encoder.** `scripts/make-gif-fixtures.mjs` (sharp/libvips) writes the files in `packages/core/tests/fixtures/gif/`, so the decoder is checked against GIFs it did not produce. Run the script only to regenerate them.
- **Hostile and extreme inputs have tests.** The SVG sanitizer is tested with script, `on*` handlers, `foreignObject`, obfuscated `javascript:` links, external hrefs, CSS `@import`/`url()` and animation that targets `href` (`packages/tools/tests/svg-sanitize.test.ts`, run in jsdom). The XML reader is tested with 50,000-deep nesting and the optimizer with 4,000 elements (those two slow tests have explicit 60 s timeouts so a busy full run does not flake).
- **Generated code is compiled.** The SVG to React tests transpile the output with the TypeScript compiler, so invalid JSX or TSX fails.
- **`e2e/svg-gif.spec.ts`** drives the 11 SVG and GIF tools in the production build: workers under the real security policy, downloads (file name and first bytes: `PNG`, `GIF89a`, `PK`) and no request leaving the site. It uses `process.cwd()` for fixture paths, because Playwright loads specs as CommonJS and `import.meta` is not available.
- **Readers that did not write the output.** The PDF to Text tests open the PDF fixtures with PDF.js itself (its Node build, `pdfjs-dist/legacy/build/pdf.mjs`, with `useWasm: false`; close the document with the loading task's `destroy()`). The barcode tests decode Code 128 and Interleaved 2 of 5 with their own small decoders and compare the Code 128 symbol count with a separate exhaustive search. The module strings for EAN-13, UPC-A, EAN-8 and Code 39 were also compared by hand, outside the repository, with python-barcode, and pictures of every type were decoded with ZXing-C++ (see owner note 05); that check is not part of `pnpm test`.
- **Property tests use a seeded generator, not a library.** Crop boxes stay inside the picture, keep their shape and use whole pixels for every handle and drag size; a range turned into CIDR blocks covers exactly that range with no neighbours that could merge; merging a list covers exactly what went in (checked against a bitmap); IPv6 addresses round-trip through both the short and full forms.
- **Real XML.** `packages/core/tests/fixtures/xml/` holds files written by NetBeans and IntelliJ IDEA, and samples from the Atom RFC, a W3C SOAP note and the RSS 2.0 specification. The tests also feed in a billion-laughs file, an external-entity file and a 50,000-deep file.
- **`e2e/more-tools.spec.ts`** drives the six tools from this round in the production build: it checks the downloads (file name, first bytes and the real pixel size read from the PNG and JPEG headers), that no request leaves the site, and runs the axe scan on each tool after a file is open, not only on the empty page.

## Layer 2: database tests (`packages/db/tests`)

`repository.test.ts` defines one **contract suite** (`describe.each`) that runs against both `InMemoryToolRequestRepository` and `DrizzleToolRequestRepository`. The Drizzle variant runs on [PGlite](https://pglite.dev), a real Postgres compiled to WASM, and applies the *generated SQL migrations*, so schema, constraints and queries are exercised for real, with no external database. Add new behaviour to the contract suite and both implementations must pass.

`service.test.ts` covers validation, duplicate handling, rate limiting (with an injected clock) and anonymous-identity hashing.

`health.test.ts` covers how a database failure is classified (unreachable, rejected, not migrated, unknown; including errors wrapped by Drizzle and Node's lists of failed attempts) and that `checkDatabase` never throws or leaks the connection string.

## Layer 3: UI tests

- `packages/ui/tests` — primitives and `TransformTool` (typing, async transforms, errors, options, share links, file input, generators); `design-primitives.test.tsx` covers `Plate`, `StatusLine`, `ResultSlab`, `Alert`, `Badge`, `Stat` and the marker states, and `long-text.test.tsx` covers texts that are too long for a box.
- `apps/web/tests/design-rules.test.ts` — the "no slop" scan: no gradients, blur or glow, gradient text, oversized radius, padded pills, purple/indigo/violet or orange, or marketing filler anywhere in source, and the home hero keeps its structure (no eyebrow chip above the headline).
- `apps/web/tests/tokens.test.ts` — parses `globals.css` and checks every text pair against WCAG AA in both themes (ink on marker ≥ 7:1, control borders and focus ring ≥ 3:1), warm paper, sharp radius and visible hard shadows.
- `apps/web/tests/home.test.tsx` — `HeroBench` lists the PDF and image tools, loads the real tool for a tab, keeps visited tabs mounted and links to the full page; `use-outside-requests` classifies same-origin, cross-origin and `data:`/`blob:` entries correctly and reports "…" before measuring.
- `packages/tools/tests/registry.test.ts` — every tool's metadata is well formed; slugs match folders; `related` links resolve; the generated registry is up to date; copy never mentions self-hosting; search ranks sensibly (every tool is findable by its own name).
- `packages/tools/tests/seo.test.ts` — the search copy of every tool: title 25-47 characters without the brand and with the primary keyword, description 110-160, answer 80-320 with the keyword, unique primary keywords, titles and descriptions, a FAQ and 3 steps everywhere, valid next steps, no banned design words, self-hosting copy or invented ratings; and the category intros (100-200 words).
- `packages/tools/tests/keyword-map.test.ts` — the keyword map covers every tool, its primary matches the tool's, 5-15 unique secondary queries, and no tool lists another tool's primary query (no cannibalisation).
- `apps/web/tests/seo.test.ts` — parses the JSON-LD builders (required WebApplication fields, price 0, FAQ and HowTo equal to the visible text, breadcrumbs, ItemList, Organization, WebSite, Article dates), the guides (length bands, true dates, real tools, 350+ words), the crawler policy and its switch, `robots.txt`, and `llms.txt` / `llms-full.txt`. `indexnow.test.ts` covers the IndexNow script's pure parts.
- `apps/web/tests/pdf-size-pages.test.ts` — the tables and every number in the text of the PDF paper-size pages (scale, empty strips, what is cut off, text sizes), checked against `resizePlacement` and `SHEET_SIZES`.
- `apps/web/tests/health.test.ts` — `/api/health` in demo mode and against a dead database (503, named state, no secrets), and that a database outage on `/api/requests` is a 503 `unavailable` with `Retry-After`, not a 500.
- `apps/web/tests/check-deploy.test.ts` — the helpers behind `pnpm run check:deploy`: meta-tag and PNG parsing, outside-script detection, and that the policy next.config.ts really sends passes the script's own policy check.
- `packages/tools/tests/smoke.test.tsx` — **every tool mounts** without errors, plus behaviour tests for representative tools (calculators, formatters, chmod, reference tables).

Tips:

- Query by role/label (`getByRole`, `getByLabelText`) — the same way assistive tech does. If you can't, the UI probably needs a label.
- Use `waitFor`/`findBy*` rather than fixed sleeps; `TransformTool` debounces by ~120 ms.
- jsdom has no canvas or `File.text()` in some versions; code uses helpers (`readFileText`) with fallbacks, and canvas-heavy flows are covered in Playwright.

## Layer 4: end-to-end tests (`e2e/`)

| Spec | What it proves |
| --- | --- |
| `privacy.spec.ts` | CSP and security headers present; the browser **blocks** a real cross-origin `fetch`; visiting **all tools** makes zero third-party requests; typed canary text never appears in any request; the URL hash is never sent; no cookies are set. |
| `files.spec.ts` | Real browser workflows with downloads: merge/split/extract/delete/rotate/number/watermark PDFs, images → PDF, metadata stripping, image compress/resize/convert (+ZIP), lossless EXIF removal, with no uploads. |
| `tools.spec.ts` | Catalogue search/filter/deep links, SEO metadata and JSON-LD, shareable hash state restored in a second tab, clipboard, generators, calculators, QR downloads, favorites and recents. |
| `requests.spec.ts` | Request board end to end: submit, vote, un-vote, duplicates, validation, API errors, honeypot, the status filter and `/api/health`. The home page ticket (`home.spec.ts`) is checked to really add an idea. |
| `a11y.spec.ts` | axe-core (WCAG 2.0/2.1 A + AA) on ~22 pages in **light and dark** themes, the command palette, focus visibility, reduced motion. |
| `responsive.spec.ts` | No horizontal scroll on key pages at desktop and phone widths; mobile menu; tap-target size. |
| `report.spec.ts` | "Report a problem" from a tool, from an error message and from each crash page, also by keyboard; no tool input and no part of the address after `#` in a report; the page itself sends nothing. |
| `your-data.spec.ts` | Everything the site stores: shown, deleted with Undo, deleted at once with nothing left behind, moved to a second browser with a file; other tabs follow; broken, huge and hostile files change nothing; blocked and full storage. |
| `offline.spec.ts` | A tool keeps working with the network off when it was reached by a link, opened directly on a first visit, or loads a worker on first use; a new worker version clears the old caches; unvisited pages fall back to the offline page; API answers are never saved. |
| `visual.spec.ts` | Optional `@visual` snapshots (home, catalogue, two tools, request board, light and dark). Baselines are per-OS, so they are excluded from the default run and from CI. See [Quality gates](#quality-gates). |
| `home.spec.ts` | Home page (headline, working bench, files known by their content that open in the suggested tool, network ledger reads 0, "Try to make it leak" is blocked, no gradient/blur in computed styles), command palette (keyboard and pointer), theme switching, static pages, 404, sitemap/robots/manifest. |
| `more-tools.spec.ts` | Crop, Rotate & Flip, PDF to Images, PDF to Text, XML Formatter, IP & Subnet Calculator and Barcode Generator in the production build: downloads with correct bytes and sizes, the EXIF turn of a photo, ZIP contents read back with fflate, keyboard use of the crop box, errors in words, no outside requests, and an axe scan of each tool with content on screen. |
| `hide-part-of-image.spec.ts` | Compares every pixel of the saved PNG with the original: covered ones have the cover's color, all others are unchanged, and no text, date or EXIF part is left. Also large pixels, an upright phone photo, drawing by mouse, touch and keyboard, several pictures in a ZIP, and covering a line found by text recognition. |
| `photo-to-scanned-pdf.spec.ts` | A drawn page photographed at a known angle comes out straight to within two pixels, without the table or the shadow; four photos make one PDF in the chosen order and go on to Searchable PDF; black and white is stored with one bit for each pixel; corners by mouse, touch and keyboard; and photos without clear edges. |
| `passport-photo-maker.spec.ts` | Measures the saved photo: pixels, resolution in the file and head height on paper at 300 and 600 dpi; the size of every photo inside the PDF sheet; a source and a date for each size; a file size limit; and the warnings for too little space and for an empty corner. |
| `combine-images.spec.ts` | Reads pixels from the saved picture: exact places, order, space and background in a row, a column and a grid; transparency; an upright phone photo; three scrolled screenshots joined with every line there once; and a result that is too large for a browser, or for this device. |
| `pdf-size-pages.spec.ts` | Each PDF paper-size page under `/convert` keeps its paper chosen after a file is opened and saves pages of exactly that size, portrait and landscape, with no outside request; the pages link to each other; no sideways scroll at 360 px. |
| `seo.spec.ts` | Fetches raw HTML **without running JavaScript** for a sample of tool pages, a category, `/tools`, the home page and a guide, and checks the title (60 characters or fewer, brand once), description, canonical, one H1, the answer paragraph, FAQ and JSON-LD (FAQ and steps in the markup equal the markup's data, no ratings); that every URL in the sitemap answers 200 with a self-canonical and one H1; `robots.txt`, `llms.txt`, `llms-full.txt` and the sitemap dates; the 308 for a trailing slash and for the www host; a real 404; noindex on the API and the offline page; and that the CSP is intact. Also checks link previews: every page in the sitemap names a card that answers 200 as a 1200x630 PNG under 300 KB, and requests that identify as WhatsApp, Facebook, X, LinkedIn, Telegram, Slack and Discord get the tags inside `<head>`, near the top.

Helpers in `e2e/helpers.ts`: `trackRequests(page)` records every request (to assert none leave the origin or contain a canary), `makePng(page)` builds a PNG in the browser, `appAlert(page)` selects app alerts while ignoring Next's route announcer.

### Running the specs in WebKit (Safari's engine)

Off by default. WebKit loads **no scripts** from `http://localhost` against the production build: the site sends
`upgrade-insecure-requests` in its CSP and a `Strict-Transport-Security` header, and WebKit upgrades every script request
to https. Test through a forwarder that drops those two things (tests only, never in front of a public host):

```bash
pnpm run start                                   # the production build, e.g. PORT=3218
node scripts/e2e-forwarder.mjs 3219 3218         # listens on 3219, forwards to 3218
E2E_BROWSERS=webkit E2E_BASE_URL=http://localhost:3219 pnpm exec playwright test --project=webkit --workers=2 e2e/home.spec.ts
```

`E2E_BROWSERS` takes `webkit`, `firefox` or both, and only adds the project; nothing changes without it. Playwright's
WebKit build is not Safari. Known differences, handled in the specs and not in the app:

- No `OffscreenCanvas` in workers (Safari has had it since 16.4), so Compress PDF "Keep text" cannot recompress photos and
  GIF Editor cannot save frames as PNG. Four specs skip, and one spec checks the page says the photos were kept.
- Tab skips links, as Safari does by default; the focus spec checks the first stop and its ring instead.

### Running the specs in Firefox

Off locally by default; CI runs the full `firefox` project via `E2E_BROWSERS=firefox pnpm exec playwright test --project=firefox`.
Known Playwright Firefox harness limits, handled in the specs and not in the app:

- `emulateMedia({ colorScheme: "dark" })` resets across navigation, so the initial `"match system"` dark-theme spec skips in Firefox.
- Untrusted `new ClipboardEvent("paste", { clipboardData })` events lose `clipboardData` in Firefox, so the screenshot paste spec skips and the Markdown Table Generator spec fills cells directly instead.
- `context.setOffline(true)` still reaches `localhost` in Playwright Firefox, so the uncached-page offline fallback spec skips.
- Headless Firefox's `MediaRecorder` + `captureStream` clip records a static frame, so the first `video-to-gif` spec skips the seek-preview and bar-motion checks in Firefox while still checking the plan, encoding, download, axe and object URL cleanup.
- Playwright Firefox drops mouse moves outside the viewport to `(0, 0)`, so the `image-crop` drag-past-edge check stops 80 px past the picture rather than 300 px.

### Writing a privacy-sensitive test

```ts
const tracker = trackRequests(page);
await page.goto("/tools/my-tool");
await page.getByLabel("Input").fill("CANARY-do-not-leak");
await page.waitForTimeout(700); // debounce + hash sync
expect(tracker.containing("CANARY-do-not-leak")).toEqual([]);
expect(tracker.external(baseURL!)).toEqual([]);
```

## Coverage

`pnpm run test:coverage` reports coverage for `packages/*/src` (generated files and barrel `index.ts` files excluded). Coverage is a tool for finding untested code, not a target to game — prefer a test that would catch a real bug over one that merely executes a line. The floor below only stops it from falling.

## Quality gates

Three automatic gates and one manual check. CI runs the first two on every push and pull request; each fails the build.

| Gate | Command | Fails when |
| --- | --- | --- |
| Coverage floor | `pnpm run test:coverage` (the `verify` job) | Statements or lines drop below 70.5%, branches below 80.5% or functions below 64%. The numbers are in `vitest.config.ts`. |
| Size budgets | `pnpm run build` then `pnpm run check:bundle` (the `bundle-size` job) | The JavaScript every page loads grows past its budget, or a tool page's first-load JavaScript does. |
| Visual snapshots | `pnpm run e2e:visual` (local only) | A page no longer matches its baseline. |
| Lab check | A Lighthouse run (manual, below) | Nothing fails automatically. |

### Coverage floor

The floor was set on 2026-12-13, just under what the suite measured: statements and lines 70.81%, branches 81.06%, functions 64.59%. **Raise a number when coverage rises**, so the gain cannot be lost. Lower one only with the reason in the commit message. Do not write a test only to move a number; the floor exists to catch a drop, not to set a target.

### Size budgets

`scripts/check-bundle-size.mjs` reads the production build and checks two numbers, both as gzip bytes:

- **Shared:** the JavaScript every page loads (the chunks in the first load of every route). Budget 177 KB; measured 173.9 KB on 2026-12-17 with 176 tools. The search box loads the catalogue only when it is opened; before that change the shared part was 319.9 KB. Importing `@toolwright/tools` in a component that every page loads brings it back.
- **Tool page:** the chunks of the `/tools/[slug]` route plus the chunks of that tool's own code, which is what loads before the tool is usable. Default budget 235 KB; the largest ordinary tool measured 228.1 KB; the route itself is 184.2 KB. Until 2026-12-17 the image tools loaded the catalogue for the order of their "Continue with" buttons, which made them about 150 KB larger; that order now comes from `image-next.generated.ts`. A library a tool loads later, on demand or in a worker, is not counted.

Tools that load a heavy library as part of their first screen have their own budget in `ALLOW_LIBRARIES` and `ALLOW_TOOLS` at the top of the script, each with a reason. Today that is pdf-lib (45 PDF tools, 395 to 441 KB measured, budget 454 KB) and the SQL Formatter (264.7 KB measured, budget 273 KB). An entry that no tool matches fails the check, so the lists cannot go stale. Every budget is about 3% above the measured value, so the check passes on a clean build and fails on real growth.

When a budget fails:

1. `node scripts/check-bundle-size.mjs --report` lists every tool page. Find what grew: a new static import of a large library is the usual cause. Load it on demand (`import()`) or in a worker, as `packages/tools/tests/bundle-isolation.test.ts` already requires for the libraries it names.
2. If the growth is real and wanted, raise the budget in the same commit and say why. A budget is a guard, not a target: do not split code only to get under it.
3. If the output format has changed after a Next.js upgrade, the script says it could not read the build and fails. Update the parsing in the script; `apps/web/tests/bundle-size.test.ts` shows the shape it expects.

The numbers were measured on Windows. The first run on the CI image may differ slightly; if the check fails on a build that did not change, read the reported sizes in the CI log and adjust the budgets once, with the difference in the commit message. The results stay in the CI log; no outside service is used.

### Visual snapshots stay out of CI

`e2e/visual.spec.ts` takes full-page screenshots and compares them with baselines in `e2e/visual.spec.ts-snapshots/`. Playwright names each baseline for the operating system (`…-win32.png`) because fonts and anti-aliasing differ between systems, and the committed baselines were made on Windows. CI runs Linux, where every screenshot would differ. Running them in CI would need baselines made on the CI image and kept in step with it; that has not been set up, so the check is local.

**When to run it:** after a change to the layout, the design tokens, the fonts or the home, catalogue, tool or request pages, before you commit:

```bash
pnpm run e2e:visual                          # compare (builds and starts the site, like pnpm run e2e)
pnpm run e2e:visual -- --update-snapshots    # after an intended change: rewrite the baselines that differ
```

Look at every image that changed before committing it. Dates that change from day to day are masked with `data-visual-mask`; add the attribute to any new element whose text changes on its own.

### Lab check (manual)

Lighthouse is not a dependency of the project and is not run in CI. Run it from a scratch folder, against the production build, with Chrome installed:

```bash
pnpm run build && PORT=3217 pnpm start   # pick a port nothing else is using
pnpm dlx lighthouse@12.8.2 http://localhost:3217/ --only-categories=performance,accessibility,best-practices,seo
```

Run it for the home page, one tool page (for example `/tools/json-formatter`) and one guide (for example `/guides/how-to-redact-a-pdf-properly`). These are **targets**, chosen as goals, not measurements:

| Page | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| Home | 90 | 95 | 95 | 100 |
| A tool page | 85 | 95 | 95 | 100 |
| A guide | 90 | 95 | 95 | 100 |

Lighthouse in the lab simulates a slow phone on a slow network, so its performance score moves from run to run: run it three times and use the middle score. A score under its target is a reason to look, not a failed build. Record the three numbers in the pull request when a change could affect speed. The commands and the lab-versus-real-users caveat are also in [seo.md](seo.md#checking-a-page).

## When tests fail in CI

1. Reproduce locally with the same command CI uses (`pnpm run lint && pnpm run typecheck && pnpm run test:coverage`, then `pnpm run build && pnpm run check:bundle`, then `pnpm run e2e`).
2. For e2e failures, download the `playwright-report` artifact from the run: it includes traces (`pnpm dlx playwright show-trace trace.zip`) and screenshots.
3. "Generated registry is out of date": run `node scripts/gen-registry.mjs` (and `pnpm run docs:tools`) and commit the result.
