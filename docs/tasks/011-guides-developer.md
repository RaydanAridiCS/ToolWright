# 011 Four guides for developer tools

Status: done (2026-12-11)

## Why

The developer category has 34 tools and one guide (CIDR notation). Developers search for explanations and cheat sheets
far more than for "tool" pages, and they link to good ones from READMEs, wikis and answers.

## What to build

Add four guides to `apps/web/src/content/guides.ts`, following "Adding a guide" in `docs/seo.md`:

1. **How to read a JWT safely** (tools: `jwt-decoder`, `jwt-generator`, `base64-encoder`). The three parts, why
   decoding is not verifying, which claims to check, why pasting a production token into a site that uploads it is a
   risk, and how to confirm this one does not.
2. **Regex cheat sheet for JavaScript** (tool: `regex-tester`). A reference table of syntax the JavaScript engine
   supports, with flags, named groups and lookbehind, and ten worked patterns. Every pattern is run in the tester
   first.
3. **Cron syntax with examples** (tool: `cron-explainer`). The five fields, the common mistakes (day-of-month and
   day-of-week together, time zones), and a table of twenty schedules.
4. **Base64 explained** (tools: `base64-encoder`, `image-to-base64`, `url-encoder`). What it is for, why it is not
   encryption, the size overhead, URL-safe Base64, and data URIs.

## Rules

- Every example is run in the matching tool and the output pasted from it, not written from memory.
- Where behaviour differs between engines or cron implementations, say which one the tool follows.
- Real dates, at least 350 words and three sections each (tests enforce this). No banned words.

## Done when

- Four guides are live, in the sitemap, linked from the tools they list and from `/guides`.
- `apps/web/tests/seo.test.ts` and `e2e/seo.spec.ts` pass, along with lint, typecheck and the axe spec.
