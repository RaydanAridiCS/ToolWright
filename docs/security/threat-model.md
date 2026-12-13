# Threat model

What Toolwright protects, from whom, how, and where each control lives in the code. It is written to be checked: every
control names the file that implements it and the test that would fail if it stopped working. Where something cannot be
vouched for, it says so and marks it **needs an outside reader**.

Related: [privacy-model.md](../privacy-model.md) (the "your input never leaves the browser" promise and how to verify
it), [hostile-files.md](hostile-files.md) (limits and timeouts for every file parser), [SECURITY.md](../../SECURITY.md)
(how to report a problem).

## What the site protects

| Asset | Where it lives | Why it matters |
| --- | --- | --- |
| Text and files a visitor puts into a tool | The visitor's browser tab, in memory | Often private: contracts, IDs, tokens, passwords, photos. |
| Results the visitor shares afterwards | The file or text a tool produces | A person shares a "redacted" or "sanitized" file believing it is safe. If the tool's promise is wrong, the damage happens later and elsewhere. |
| The request board's integrity | `packages/db`, `apps/web/src/app/api/requests` | The only server-side data: idea text and a one-way hash of an anonymous browser code. It must not be spammed, forged or leaked. |
| The code the visitor runs | The deployed site | Anyone who can change the site's scripts can read what the visitor types. |

## Who we defend against

| Threat | What they could do | What stops it | What is left |
| --- | --- | --- | --- |
| **A hostile file** (zip bomb, lying header, deeply nested PDF or XML, active SVG, HTML in Markdown) | Freeze or crash the tab, or run script in the page. | Size, page, pixel, entry and nesting limits checked before parsing, worker timeouts, SVG and Markdown shown through `<img>` or DOMPurify: [hostile-files.md](hostile-files.md). `packages/core/src/file-limits.ts`, `packages/tools/src/shared/worker-watchdog.ts`, `packages/tools/tests/hostile-files.test.ts`. | A browser's own decoders (images, video) are trusted. A file that is within every limit can still be slow on a weak device. |
| **A compromised dependency** | Read what a tool is given, or send it somewhere. | The content security policy blocks `fetch`, XHR, WebSocket, beacons, scripts, images and fonts to other origins (`connect-src 'self'` and the rest, `apps/web/next.config.ts`; `e2e/privacy.spec.ts` fails on any outside request). A committed lockfile, a production audit that fails the build on high findings (`scripts/check-audit.mjs`), a licence check (`scripts/check-licenses.mjs`), pinned GitHub Actions and Dependabot (`.github/`). Heavy libraries load only in the tool that needs them (`packages/tools/tests/bundle-isolation.test.ts`). | The policy does not stop the page from sending data to **this site**: a compromised script could post it to the request board API. That route validates its input (a title up to 120 characters, a description up to 1,000, no links in the title) and is rate limited, so it is a poor channel but not a closed one. It also does not stop a top-level navigation to another site. `'unsafe-inline'` is still allowed for scripts (task 037). |
| **Another website** | Embed the site, read its storage, or make the visitor's browser call the API. | `frame-ancestors 'none'` and `X-Frame-Options: DENY`; the browser's same-origin rules for storage; `assertSameOrigin` on every API write (`apps/web/src/lib/api.ts`); no cookies, so there is no session to ride. | Nothing specific to this site. |
| **The network** | Read or change what is sent between the visitor and the site. | HTTPS only (`upgrade-insecure-requests` and a `Strict-Transport-Security` header, both set in `apps/web/next.config.ts`). Tool input is never sent at all. | The CDN edge settings are the owner's to confirm (task 036, [maintainers.md](../maintainers.md)). A visitor on a network that breaks HTTPS is outside what the site can fix. |
| **The server operator** | Serve different scripts to some visitors, or read the server's logs. | Nothing technical stops the operator from changing the site: a web page is code the operator sends on every visit. What limits the harm is that the code is open source, that the tests pin the behaviour, and that the server holds nothing a tool was given. The app stores no IP addresses; hosting logs are the host's. | **A visitor cannot prove today's scripts are the published ones.** There is no signed or reproducible build to check against. |
| **The visitor's own mistakes** | Share a link or file that carries private data. | Tools that take secrets keep them out of the address bar (checked by the canary test in `e2e/privacy.spec.ts`). Share links are opt-in and visible. Copy says what a tool does not do. | A shared link holds what it was made from. |

## Controls and where they live

| Control | Code | Checked by |
| --- | --- | --- |
| Content security policy and the other security headers | `apps/web/next.config.ts` | `apps/web/tests/config.test.ts`, `e2e/privacy.spec.ts` |
| No request carries tool input; no outside request | Every tool; the only `fetch` is the request board client and the service worker | `e2e/privacy.spec.ts`, each tool's own spec |
| Shareable state in the URL fragment, never secrets | `packages/ui` (`useShareableState`) | Canary test in `e2e/privacy.spec.ts` |
| Limits and timeouts for hostile files | `packages/core/src/file-limits.ts`, `packages/tools/src/shared/worker-watchdog.ts` | `packages/core/tests`, `packages/tools/tests/hostile-files.test.ts` |
| Safe rendering of SVG, Markdown and HTML | `packages/tools/src/shared/svg-sanitize.ts`, `markdown-sanitize.ts`, `svg-preview.tsx` | `packages/tools/tests/svg-sanitize.test.ts`, `hostile-files.test.ts` |
| Secrets and ids come from `crypto.getRandomValues`, never `Math.random` | `packages/core/src/password.ts`, `ids.ts`, `pdf-crypto.ts`, `encrypt-file.ts` | `packages/core/tests/randomness.test.ts` (see below) |
| Request board: validated input, hashed anonymous token, same-origin writes, rate limits | `packages/db/src/service.ts`, `apps/web/src/lib/api.ts`, the CDN edge rule | `apps/web/tests/api.test.ts`, `packages/db` tests |
| Supply chain | `.github/`, `scripts/check-audit.mjs`, `scripts/check-licenses.mjs`, `pnpm-lock.yaml` | CI |

## Tools that make a promise the visitor cannot check by looking

For each: the promise, what proves it, and what the tool does not do. "Proves" means a test that parses the output file,
not one that looks at it.

### Redact PDF: "the covered text is removed from the file"

- **How it works.** Every page with a box is drawn as a picture with the black painted into the pixels, and the page is
  rebuilt from that picture alone (`packages/core/src/redact-pdf.ts`). Pages without a box are copied as they were.
- **Proven by `packages/core/tests/redact-pdf.test.ts`**, on generated files, by reading the saved file's bytes, its
  objects and its decoded streams for each kind of content under a box: page text and its fonts, the picture drawn under
  the box, notes, attached files (on the page and on the document), form values, bookmarks, document properties, XMP, and
  an earlier saved version of a page. The same test first shows that every marker is present in the source file, so the
  check can fail. The pixels under a box are checked to be black in `e2e/redact-pdf.spec.ts`.
- **A weakness was found and fixed in this review.** In some files, content from a redacted page could still be present
  in the saved file. Redacted pages, and the notes and fields on them, are now emptied in the working copy before any page
  is copied, and a test covers it. The [changelog](../../CHANGELOG.md) records the fix. People who redacted a file with an
  earlier version and need it to stay private should redact it again.
- **It does not remove:** anything on a page without a box, including that page's links, notes and form fields; a word
  that appears where nobody put a box; text inside a picture or a scan (draw boxes by hand). The positions found by search
  are estimates, so every box has to be looked at. A digital signature does not survive. The page says all of this.
- **Needs an outside reader:** PDFs from other producers. The tests use files made with pdf-lib. A person with a corpus of
  real-world PDFs (tagged, linearized, with optional content, portfolios) should try to find text left behind.

### Sanitize PDF: "hidden data is removed"

- **How it works.** `packages/core/src/pdf-sanitize.ts` removes what is chosen from the loaded file, drops every object
  nothing refers to, and writes the file again, so earlier saved versions are not carried over.
- **Proven by `packages/core/tests/pdf-sanitize.test.ts`**: scripts (document, open action, page) and launch actions, attached files (name tree, page attachments, associated files), document properties, XMP, private
  application data, camera data inside photos, content on hidden layers, thumbnails, comments, web links, form fields, and
  the words of an earlier saved version that a real appended update leaves in the file's bytes.
- **It does not remove:** anything that shows on the page, including white text and text under other content; bookmarks
  and page labels; and, unless asked, comments, form fields and web links. It is not redaction. The page says so.

### Protect PDF and Unlock PDF: "encrypted with AES-256"

- **How it works.** `packages/core/src/pdf-crypto.ts` writes the PDF standard security handler, revision 6 (AES-256, PDF
  2.0), with a random file key, random salts and random IVs. It reads revisions 2 to 6 (RC4 40 and 128 bit, AES-128,
  AES-256).
- **Proven by `packages/core/tests/pdf-crypto.test.ts`:** files made by pypdf in every revision open with the right
  passwords here; a file made here opens in PDF.js only with the right password; no title, text or link is readable in the
  encrypted bytes; the owner password also opens the file; a random owner password is made when none is given; and the
  same password for both is refused when restrictions are set.
- **Opening protection and permission flags are different things.** A password to open stops anyone without it. Print,
  copy and edit flags are a request that readers may ignore: the content is readable by anyone who can open the file. The
  copy says this.
- **Not hidden:** the file's existence, size, page count and structure. The copy says this.
- **Needs an outside reader:** the cryptographic construction. What is checked is that it interoperates with other software
  in both directions. That is not a cryptographic review. Open questions for a reviewer: the hash of revision 6
  (algorithm 2.B), the use of NFKC as a stand-in for SASLprep on passwords, timing behaviour, and the guard against reusing
  the owner and user password.

### Password, ID, JWT and file-encryption generators: "random"

- **The rule** (`packages/core/tests/randomness.test.ts`): `Math.random` is not a secret source. It may be used for a value
  nobody relies on being unguessable, and each use is listed in that test with its file, its count and its reason: filler
  text, the order of shuffled lines, a React list key, an on-screen row id, a seed that only makes a shape repeatable. Any
  new use in an unlisted file, or one more in a listed file, fails the test. Files that make a password, key, salt, nonce,
  token or id must not contain `Math.random` at all.
- **Run with `Math.random` switched off:** the test runs every generator (password, passphrase, UUID v4 and v7, ULID,
  NanoID, PDF owner password, PDF protection, text and file encryption) with `Math.random` throwing, and checks that
  `crypto.getRandomValues` was called.
- **No modulo bias:** mapping bytes onto a set of characters goes through rejection sampling. The test feeds every byte
  value once and requires every character to come out equally often, and shows that the naive `byte % size` is not.
- **A defect was found and fixed in this review:** the PDF owner password made when none is given mapped bytes onto 56
  characters with a remainder, which made some characters slightly likelier. It now uses the same rejection sampling.
- **Stated limits:** the password generator's "each set appears once" rule makes characters in small sets slightly likelier
  and its entropy figure slightly high; the page says so. An ID is not a secret.
- **Encrypt & Decrypt File or Text** is included in these checks (its salt and nonce come from `getRandomValues`, and the
  copy was read against the code), but **its status stays "waiting on owner: outside cryptography review". Nothing in this
  document says its cryptography was reviewed.** Design and format: [encryption-format.md](../encryption-format.md).

### EXIF Remover, SVG Sanitizer, hash and JWT tools

- **EXIF Remover** removes the segments and chunks listed on its page (`packages/core/src/image-meta.ts`); the list was
  corrected against the code in this review. It copies the picture bytes unchanged.
- **SVG Sanitizer** uses DOMPurify with extra rules (`packages/tools/src/shared/svg-sanitize.ts`). Its page calls it a first
  line of defence and tells the reader to sanitize on the server too. **Needs an outside reader:** a bypass corpus.
- **Hash Generator** and **JWT Decoder** make no security promise beyond "nothing leaves the tab". The decoder's page says
  that a valid signature is not a valid token (the check ignores `exp` and `nbf`). A signature check now accepts a token
  pasted with its `Bearer ` prefix, as decoding does.

## Service worker (`apps/web/public/sw.js`)

Reviewed on 2026-12-13.

- **What it caches.** Same-origin `GET` requests only. `/api/` and every other method are never touched. Page
  navigations are network-first and a successful answer is stored in `toolwright-pages-v1`; the offline page is stored on
  install. Build assets (`/_next/static/`, `/pdfjs/`, and any `.js`, `.css`, font, image, manifest or `.wasm` file) are
  cache-first in `toolwright-static-v1`. Page cache keys are URLs without the fragment, so what a visitor typed, which lives
  after the `#`, is never in a cache key. The cached pages are the site's public pages.
- **How an update replaces an old version.** `/sw.js` is served with `Cache-Control: no-cache`, so a new script is picked up
  on the next visit. It installs, calls `skipWaiting()` and `clients.claim()`, and on activation deletes every
  `toolwright-` cache whose name is not the current one. Names carry `CACHE_VERSION`, so a bump replaces everything.
- **Could a bad response be cached for a long time? Yes, in one case.** Only `response.ok` answers are stored, so an error
  page is not kept. An answer with status 200 and the wrong body (an HTML error page returned for a script, or a cut-off
  file) would be kept: assets are cache-first and are never revalidated, so it stays until `CACHE_VERSION` is bumped. Pages
  are network-first and heal on the next good load. Content-hashed `/_next/static/` files are safe in practice because an
  update uses new names. Files that are **not** hashed (`/pdfjs/`, `/ocr/`, `/heic/`, fonts, the manifest) stay until the
  version is bumped by hand, which the file's own header says must happen when `pdfjs-dist` is upgraded. Nothing enforces it.
- **Two smaller findings.** Nothing prunes old hashed files inside the static cache, so it grows with each deployment until
  a version bump. A navigation that was redirected is stored under its original address.
- **Decision for the owner.** None of these leaks data. The least intrusive hardening is to skip caching an asset answer
  whose content type is `text/html`, to not store redirected navigations, and to add a test that fails when `pdfjs-dist`
  changes without a `CACHE_VERSION` bump. They were not made because they change caching behaviour and the task asked for a
  review.

## Out of scope

- A compromised device, a malicious browser extension or a hostile browser. Any of them can read the page, and no website
  can prevent it.
- The visitor choosing a weak password or sharing a link on purpose.
- Side channels in the browser's own cryptography and decoders, which are trusted.
- Legal or compliance claims. Nothing here says a tool meets a standard.

## Needs an outside reader

1. The construction in Protect PDF and Unlock PDF (see above).
2. All of Encrypt & Decrypt File or Text (task 028, waiting on the owner).
3. Redact PDF against PDFs from other producers.
4. SVG Sanitizer against a bypass corpus.
5. The CDN edge settings (task 036) and the request board's edge rate-limit rule (task 038), which live outside the repo.

## Review log

| Date | What was reviewed | Result |
| --- | --- | --- |
| 2026-12-13 | Redact PDF, Sanitize PDF, Protect and Unlock PDF, the generators, copy of nine tools, the service worker | One content leak in Redact PDF and one biased random mapping in Protect PDF, both fixed with tests. Copy corrected on Password Generator, Unique ID Generator, JWT Generator, Protect PDF, Redact PDF and Sanitize PDF. Service worker findings above. |
