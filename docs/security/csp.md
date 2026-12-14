# Content security policy: why `script-src` still has `'unsafe-inline'`

The policy lives in `apps/web/next.config.ts` and is tested by `apps/web/tests/config.test.ts` and
`e2e/privacy.spec.ts`. In production it sends `script-src 'self' 'unsafe-inline'`. Task 037 tried to remove
`'unsafe-inline'` without giving up statically generated pages. It could not be done with the installed framework, so
the policy is unchanged. This page records what was measured on 2026-12-14 so the question is not reopened blind.

Setup: Next.js 16.4.5 with Turbopack (the version in `apps/web/package.json`), production build (`pnpm run build`),
`next start` on a local port, Chromium from Playwright 1.64. The documentation read was the copy shipped with the
installed version, `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`. Every experiment was done
on the working tree and reverted; none of it is committed.

## Result in one paragraph

Next.js puts each page's React Server Components payload into the HTML as inline `<script>` blocks, and that content is
different on every page. A static header cannot list their hashes, and a nonce needs the HTML to be rendered per
request. With the theme script hashed and the framework's script files covered by subresource integrity, pages still
failed to hydrate under `script-src 'self'`. A nonce through the proxy worked, but only after every page became dynamic:
the server response got slower and the pages became uncacheable at a CDN. The ship rule in task 037 (pages stay
static, no flash of the wrong theme, end-to-end suite passes) cannot be met, and moving to per-request rendering is the
owner's decision, so `'unsafe-inline'` stays.

## 1. Inline scripts in the production build

Counted across the 212 prerendered HTML files in `apps/web/.next/server/app`:

| Inline script | Where it comes from | Per page | Same on every page? |
| --- | --- | --- | --- |
| Theme script, 224 bytes | `THEME_INIT_SCRIPT` in `apps/web/src/components/theme-toggle.tsx`, rendered in `layout.tsx` | 1 (211 pages) | Yes: one hash for the whole site, it only changes if the script text changes |
| `(self.__next_f=self.__next_f\|\|[]).push([0])` | Next.js, starts the RSC payload queue | 1 | Yes |
| `<script id="_R_">` Turbopack bootstrap, lists the chunk files | Next.js / Turbopack | 1 | Same on every page of one build; changes when the chunk names change, so on most builds |
| `self.__next_f.push([1,"..."])` RSC payload | Next.js, the page's server-rendered React tree | 1 to 20, median 3 | No: 731 scripts, 731 different hashes, 12.8 MB in total |
| `<script type="application/ld+json">` | `apps/web/src/components/json-ld.tsx` | 1 (210 pages) | No, but see below |

JSON-LD is a data block, not a script the browser runs. A report-only policy of `script-src 'self'` on pages with
JSON-LD reported every other inline script but no JSON-LD block, so these need no hash.

Client-side navigation does not add inline scripts: the next page's payload is fetched as a `.rsc` file, and its code
is loaded as external files.

## 2. Hashes for the static scripts, with subresource integrity

Tried: `experimental.sri: { algorithm: "sha256" }` in `next.config.ts` (the docs call it experimental and say it works
with static output in the App Router), and a policy of `script-src 'self'` plus the hashes of the two static framework
scripts above. The theme script was external in this build (option 3).

Measured:

- The build stayed static (the route list was the same as before; only the three API routes are dynamic).
  Subresource integrity worked with Turbopack: 1,272 external script tags received an `integrity` attribute.
- The RSC payload scripts stayed inline, with the same 731 different hashes. Subresource integrity only covers files.
- Under the enforced policy every page tested (`/`, `/privacy`, a guide, `/tools/json-formatter`) reported 1 to 5
  blocked inline scripts and did not hydrate: the theme button did nothing, the JSON formatter's input could not be
  filled within 30 seconds, and React threw minified error 412 on three of the four pages.
- Before that build, the same test on the normal build with only the theme script's hash added gave the same result:
  3 to 7 blocked scripts per page and no hydration.

A static header from `next.config.ts` is set per route pattern before the HTML exists, so it cannot carry per-page
hashes. Subresource integrity adds a check on the framework's files; it does not remove the need for
`'unsafe-inline'`.

Not tried: rewriting the build output afterwards to put a per-page `<meta http-equiv="Content-Security-Policy">` with
that page's payload hashes into each HTML file. Next.js does not support it, it would have to run in the container build
too, and it would break whenever the framework changes how it writes the payload. It is listed here only so it is a
known idea, not a measured one.

## 3. Theme script as an external file

Tried: the same script served as `/theme-init.js` and loaded with a plain `<script src>` in `<head>` (blocking, not
`async`).

Flash check: Playwright stored the theme (`dark`, `system` with the OS in dark mode, and `light`), throttled the
connection to 150 ms latency and 200 kB/s, and recorded on every animation frame after `<body>` existed whether
`<html>` had the `dark` class. On `/`, `/tools/json-formatter` and `/privacy`, 30 of 30 frames had the right theme in
all three cases, for both the inline and the external script. The check does catch a flash: with the theme script
removed from the HTML, 30 of 30 frames were wrong for the dark and system cases.

Cost: first contentful paint, 5 runs each, 150 ms latency, 10 Mbit/s, cache disabled, against the local server:

| Page | Inline theme script (median) | External theme script (median) |
| --- | --- | --- |
| `/` | 616 ms | 664 ms |
| `/tools/json-formatter` | 612 ms | 676 ms |

The external file works without a flash but costs one blocking request (about 50 to 60 ms here; not measured over
HTTP/2 or through the CDN). On its own it removes one inline script and leaves the RSC payload scripts, so it does not
help unless the payload problem is solved. It was not shipped.

## 4. A nonce through the proxy

Tried: `apps/web/src/proxy.ts` as in the Next.js guide (a fresh nonce per request,
`script-src 'self' 'nonce-…' 'strict-dynamic'`, `connect-src 'self'` and the rest of the current policy unchanged, no
`'unsafe-inline'`), first on its own, then with `await connection()` in the root layout and the nonce added to the
theme script.

Proxy only, pages still prerendered: the header carried a nonce but the cached HTML did not, so the browser blocked
every script on every page tested, including the framework's own files (with `'strict-dynamic'`, `'self'` no longer
allows them). The site did not work.

Proxy plus `connection()`: the build reported every page route as dynamic (`ƒ`) except `/changelog`, which sets
`dynamic = "force-static"`; its HTML carried no nonce, so it would be blocked as in the proxy-only test (it was not
opened in the browser). 210 of 212 HTML pages were no longer prerendered. In the
browser, `/`, `/privacy`, a guide, `/tools`, `/tools/json-formatter`, Markdown Preview, SVG Sanitizer and the Mermaid
editor all worked with no violations, apart from SVG Sanitizer blocking the `onload` handler in the hostile test SVG,
which is the policy doing its job.

Server response time, 100 sequential requests after 5 warm-up requests, same machine, no network in between:

| Page | Static (current) median / p95 | Proxy, still static, median / p95 | Proxy and dynamic, median / p95 |
| --- | --- | --- | --- |
| `/` | 4.5 / 6.4 ms | 5.9 / 9.6 ms | 15.7 / 23.6 ms |
| `/tools/json-formatter` | 3.0 / 4.1 ms | 4.0 / 5.2 ms | 10.9 / 18.1 ms |
| `/privacy` | 2.3 / 3.0 ms | 3.1 / 4.8 ms | 11.3 / 15.4 ms |

Caching: the static pages are sent with `Cache-Control: s-maxage=31536000` and served from the prerender cache
(`x-nextjs-cache: HIT`). The dynamic pages were sent with
`Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`, so a CDN would pass every page view to the
server. What that costs at the real CDN and under real traffic was not measured; the numbers above are a single local
process with no load.

This is the only option that removed `'unsafe-inline'`. It trades static rendering and CDN caching for it, which task
037 says needs the owner's agreement, so it was not shipped.

## 5. Trusted Types

Tried: `require-trusted-types-for 'script'` in a report-only header (added in the browser by Playwright, so no build
was needed) on `/`, `/privacy`, a guide, `/tools` with a client-side navigation, `/tools/json-formatter`, Markdown
Preview with text typed in, SVG Sanitizer with an SVG pasted in, and the Mermaid editor drawing its first diagram.

What would break:

- **The framework's chunk loader** sets `script.src` on every page (`HTMLScriptElement src`, from the Turbopack runtime
  chunk), from 3 times on a simple page to more than 20 on the Mermaid editor. Next.js would need a Trusted Types
  policy for its own loader.
- **React's `dangerouslySetInnerHTML`**: Markdown Preview's output (14 reports while typing) and, during client-side
  navigation, the JSON-LD block and an empty `<script>` (React's own rendering).
- **Mermaid** writes its generated style into an element with `innerHTML`.

DOMPurify can return Trusted Types values, but React, Next.js and Mermaid would all need changes or a permissive
default policy, which would defeat the point. It is not shipped.

The same run also reported the SVG Sanitizer's hostile test SVG under `script-src-attr` while DOMPurify was parsing it.
A separate check against the normal build with the current policy (which allows inline handlers) confirmed the handler
never ran: no dialog, the page variable it set stayed undefined, and the cleaned output had no `onload`.

## 6. `style-src 'unsafe-inline'`

It stays; removing it was not tried. It does not fall out for free: in the production build, 12 of the 212 HTML pages
have `style="…"` attributes in the server HTML (20 on the home page) and one has a `<style>` element, and with static
pages there is no nonce for styles either. Libraries that set styles at run time were not inventoried. Inline styles
cannot run script, so the risk it leaves is CSS injection inside the page, not script execution.

## What would change the answer

- Next.js supporting per-page hashes for its inline payload in static output, or moving the payload out of inline
  scripts.
- The owner deciding that per-request rendering and the loss of CDN caching are worth it (option 4). In that case
  `/changelog` must drop `force-static`, `apps/web/tests/config.test.ts` and `e2e/privacy.spec.ts` must check for the
  nonce, and response time and CDN cost should be measured on the real host first.

Until then the defences that do not depend on this policy stay in place: untrusted Markdown, SVG and HTML are
sanitized with DOMPurify (`packages/tools/src/shared/markdown-sanitize.ts`, `svg-sanitize.ts`), and `connect-src
'self'` keeps an injected script from sending data to another host.
