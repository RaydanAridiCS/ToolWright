# 032 Accuracy sweep: copy and docs that no longer match the code

Status: done (2026-12-11)

## Why

The site's promise is that every sentence is true. A read on 2026-12-11 found places where the code moved on and the
words did not. Wrong FAQ answers are also published as FAQPage markup, so search engines repeat them.

## What to build

1. **Out-of-date FAQs.** `packages/tools/src/tools/compress-pdf/meta.ts` and
   `packages/tools/src/tools/delete-pdf-pages/meta.ts` still say password-protected files are refused. Every PDF tool
   now asks for the password. Fix both, then read the FAQ and steps of **all 34 PDF tools** against the tool and fix
   anything else that is stale.
2. **Roadmap.** `docs/roadmap.md` lists PDF to Word and OCR as not built ("No tool yet", "Still open: OCR"). Both
   exist (`pdf-to-word`, `ocr-pdf`, `image-to-text`). Bring the whole file up to date against the 151 tools in
   `packages/tools/src/registry.generated.ts`.
3. **Dead stubs.** `packages/core/src/mermaid-editor.ts` and `packages/core/src/readability-score.ts` are scaffold
   placeholders that nothing uses (the tools import `mermaid-tools` and `readability`). Confirm with a search, then
   delete them and their tests (`packages/core/tests/mermaid-editor.test.ts`,
   `packages/core/tests/readability-score.test.ts`).
4. **The scaffold.** `scripts/new-tool.mjs` writes that placeholder. Make the generated core test fail until the
   placeholder is replaced, so a stub cannot be merged again.
5. **Pull request template.** `.github/PULL_REQUEST_TEMPLATE.md` says `npm run`; the project uses pnpm.
6. **Slug rename steps** in `docs/seo.md` also say `npm run`; fix them.

## Rules

- Change words only where they are wrong. No rewrites for style.
- When a FAQ answer changes, check the same claim in `apps/web/src/content/guides.ts`.
- If the sweep finds a tool that does not do what its page says, and the page is right about what it should do, open
  a separate task for the bug instead of weakening the copy silently.

## Done when

- Every PDF tool's FAQ and steps have been checked against the running tool, and the pull request lists what changed.
- No file in `packages/core/src` contains the scaffold placeholder.
- `pnpm run lint`, `pnpm run typecheck`, `pnpm test`, `pnpm run docs:tools` and the e2e SEO spec pass.
