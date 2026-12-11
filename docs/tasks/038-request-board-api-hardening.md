# 038 Request board API: stricter requests and real limits

Status: waiting on owner: create CDN edge rate-limit rule in Cloudflare (app API hardening, daily vote limit, board-health query and tests done 2026-12-11)

Owner: agent, owner sets the edge rule

## Why

The request board is the only part of the site with a server and a database. Its inputs are validated well, but its
limits depend on a token the browser makes for itself, so a script that makes new tokens is not limited, and the
routes accept requests that a browser on the site would never send. The board decides what gets built next, so its
votes should be hard to inflate.

## What to build

1. **Same-origin only.** In `apps/web/src/lib/api.ts`, reject state-changing requests (`POST`, `DELETE`) whose
   `Origin` is present and is not the site, and use `Sec-Fetch-Site` where the browser sends it. Apply it in
   `apps/web/src/app/api/requests/route.ts` and `apps/web/src/app/api/requests/[id]/vote/route.ts`.
2. **JSON only.** Require `Content-Type: application/json` on requests with a body.
3. **Size limit while reading.** `readJson` checks the declared length and then reads the whole body. Read the stream
   with a running counter and stop at the cap.
4. **One place for the token.** Accept the token from the `x-tw-token` header only, not also from the body, so a
   plain HTML form on another site cannot send one.
5. **A vote limit** per token per day in `packages/db/src/service.ts`, next to the existing create limit, with tests.
6. **Rate limiting by network address at the edge, not in the app.** The site promises it stores no IP address, so
   the app must not start keeping them. Write a rate-limit rule for the CDN (path `/api/requests*`, methods `POST`
   and `DELETE`, a low per-minute threshold) into `docs/maintainers.md`; the owner creates it. Document the rule in
   `docs/request-board.md` and mention it on `/privacy` if the CDN keeps counters.
7. **Board health.** A read-only query, documented for the maintainer, that shows bursts of new tokens voting on one
   idea, so inflated votes can be spotted and removed with the tool from task 039.

## Rules

- No CAPTCHA or third-party script: the site loads nothing from other hosts.
- No IP address, user agent or fingerprint is stored by the app, hashed or not.
- Error responses stay generic and do not reveal which check failed beyond what a legitimate client needs.
- Real visitors on the site must notice no change.

## Done when

- `apps/web/tests/api.test.ts` covers: wrong origin, wrong content type, oversized body sent without a length, token
  in body only, and the vote limit.
- The edge rule is written down and the owner has created it and confirmed a normal vote still works.
- Lint, typecheck, unit tests and e2e pass.
