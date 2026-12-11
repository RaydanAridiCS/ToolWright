# 007 Thin tool pages: more real questions, missing next steps

Status: done (2026-12-11)

## Why

Twelve tools have only one or two FAQ entries, and several of them are the most searched tools on the site. Four tools
have no "next step" link. These pages give search and answer engines little to quote.

Counted on 2026-12-11:

- **1 FAQ:** `base64-encoder`, `contrast-checker`, `timestamp-converter`.
- **2 FAQs:** `exif-remover`, `hash-generator`, `image-compressor`, `json-formatter`, `jwt-decoder`,
  `password-generator`, `qr-code-generator`, `unique-id-generator`, `word-counter`.
- **No `nextStep`:** `bmi-calculator`, `chmod-calculator`, `dockerfile-linter`, `graphql-formatter`.

## What to build

1. For each of the twelve tools, bring the FAQ in `packages/tools/src/tools/<slug>/meta.ts` to at least four entries.
   Use the secondary queries already researched in `packages/tools/src/seo/keyword-map.ts` as the source of questions
   (for example "is base64 encryption?", "what is a good JSON indent?", "does a QR code expire?").
2. Open each tool and check every answer against what the tool does. State limits honestly (size caps, formats,
   what is not supported).
3. Add a `nextStep` to the four tools that lack one.
4. Raise the floor in `packages/tools/tests/seo.test.ts`: at least 3 FAQ entries for every tool, at least 4 for tools
   with `popular: true`. Fix any other tool the stricter test catches.
5. Run `pnpm run docs:tools` and `pnpm run docs:seo`.

## Rules

- Follow "Writing the copy" in `docs/seo.md`: real questions, answers of one to three sentences, no keyword stuffing,
  no claim the tool cannot honour.
- Do not pad. A question nobody would ask is worse than no question.
- No design change; the page already renders any number of FAQ entries.

## Done when

- No tool has fewer than 3 FAQ entries, popular tools have at least 4, and every tool has a `nextStep`.
- `pnpm run lint`, `pnpm run typecheck`, `pnpm test` and the e2e SEO spec pass.
