# 037 Content security policy: try to drop `'unsafe-inline'` from scripts

Status: done (2026-12-14)

## Why

The policy in `apps/web/next.config.ts` allows `script-src 'self' 'unsafe-inline'`. With inline scripts allowed, an
HTML injection bug anywhere would become script execution, and the tools handle a lot of untrusted content (Markdown,
SVG, PDF text). `docs/roadmap.md` lists a nonce-based policy as open. The catch: in Next.js a nonce needs every page
to be rendered per request, which would give up the static pages that make the site fast. So this is an investigation
with a clear rule for when to ship.

## What to build

1. **List every inline script** the production build emits (the theme script in `apps/web/src/app/layout.tsx`, the
   JSON-LD blocks, and the framework's own hydration scripts) and say which are static and which change per page.
2. **Test the options on a branch**, in this order, and record what happened in `docs/security/csp.md`:
   - Hashes for the static inline scripts, with the framework's scripts covered by its subresource integrity option
     if the installed Next.js version supports it with static output. Read the current Next.js documentation for the
     installed version rather than relying on memory.
   - Moving the theme script to an external file loaded early, and checking for a flash of the wrong theme.
   - A nonce through middleware, measured: does every page become dynamic, and what happens to response time and
     caching at the CDN?
3. **Ship only if** pages stay statically generated, there is no flash of the wrong theme, and the e2e suite passes.
   Otherwise keep the current policy and leave the written findings, so the question is not reopened blind.
4. **Trusted Types.** Try `require-trusted-types-for 'script'` in report-only mode locally and list what breaks
   (DOMPurify can return trusted values; React and the libraries may not comply). Record the result; do not ship it
   unless it is clean.
5. **`style-src 'unsafe-inline'`** stays unless it falls out for free; say why in the document.

## Rules

- Never trade static rendering for the nonce without the owner agreeing; that is a performance and cost decision.
- The policy must stay free of wildcard hosts, and `connect-src 'self'` does not change.
- JSON-LD blocks are data, not scripts the browser runs, but they are still `<script>` elements: confirm how the
  policy treats `application/ld+json` before deciding they need a hash.

## Done when

- `docs/security/csp.md` records each option with what was measured.
- Either the policy no longer has `'unsafe-inline'` in `script-src`, with `apps/web/tests/config.test.ts` and
  `e2e/privacy.spec.ts` updated and passing, or the document explains why it stays and `docs/roadmap.md` says so.
