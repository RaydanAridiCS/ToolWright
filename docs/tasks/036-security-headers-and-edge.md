# 036 Security headers and edge settings

Status: waiting on owner: confirm CDN edge settings checklist in docs/maintainers.md (app headers, security.txt, privacy note, deploy check and tests done 2026-12-11)

Owner: agent, owner confirms the edge settings

## Why

The app sets a good set of headers in `apps/web/next.config.ts`, but a read on 2026-12-11 found that
`Strict-Transport-Security` and `Cross-Origin-Resource-Policy` are not set anywhere in the repository, there is no
`security.txt`, and the settings of the CDN in front of the site are described in prose only, so nobody can tell
whether the live site matches.

## What to build

1. **Measure first.** Request the live home page headers (`curl -sI https://toolwright.com`) and record which
   security headers arrive and which layer sets them. Do the same for one tool page, `/ocr/worker.min.js` and
   `/api/health`.
2. **HSTS.** Add `Strict-Transport-Security: max-age=31536000` to the production headers in
   `apps/web/next.config.ts`. `includeSubDomains` is the owner's decision (every subdomain must serve HTTPS first),
   and `preload` is not added in this task: it is hard to undo.
3. **`Cross-Origin-Resource-Policy: same-origin`** on all responses, after checking that social card images and
   icons still load for link-preview crawlers (they fetch images directly, which this header does not block, but test
   it with the user agents in `e2e/seo.spec.ts`).
4. **`/.well-known/security.txt`** with `Contact` (the private advisory link from `SECURITY.md`), `Policy`,
   `Preferred-Languages`, `Canonical`, and an `Expires` date generated at build time one year ahead.
5. **Write the edge settings down** in `docs/maintainers.md` as a checklist the owner can compare with the CDN
   dashboard: TLS mode, minimum TLS version, HTTP to HTTPS redirect, which headers the edge adds, caching rules,
   and bot settings that could block link-preview crawlers.
6. **Privacy page.** `apps/web/src/app/privacy/page.tsx` mentions server logs but not that a CDN sits in front and
   also sees requests. Add one honest sentence naming it.
7. Extend `apps/web/tests/config.test.ts` and `e2e/privacy.spec.ts` for the new headers, and
   `scripts/check-deploy.mjs` so the live check reports them.

## Rules

- Do not weaken any existing header. Do not add wildcard sources.
- The agent does not change CDN or DNS settings; it writes the checklist and the owner applies it.
- Only GET and HEAD requests against the live site.

## Done when

- The production build sends both new headers and serves `security.txt`; tests cover them.
- `docs/maintainers.md` has the edge checklist and the owner has ticked it against the dashboard.
- Lint, typecheck, unit tests and e2e pass.
