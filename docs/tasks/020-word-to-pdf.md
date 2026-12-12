# 020 New tool: Word to PDF

Status: done (2026-12-12)

## Why

"word to pdf" is one of the largest document searches, and `docs/roadmap.md` lists it under "No tool yet". The pieces
exist: Word files are already read with Mammoth for Word to Markdown, and Markdown to PDF already lays out headings,
lists, tables and images with pdf-lib.

## What to build

1. **Tool** `word-to-pdf` in the `pdf` category. Input: one or more `.docx` files. Output: one PDF per file.
2. **Pipeline.** Read the document with Mammoth (in the existing word worker under `packages/tools/src/shared/`),
   then lay it out with the engine in `packages/core/src/markdown-to-pdf.ts`. Extend that engine rather than write a
   second one: it needs to take structured content (headings, paragraphs with bold and italic, lists, tables, images,
   page breaks) directly, not only Markdown text.
3. **Options:** page size (A4, Letter), margins, and whether to keep the document's page breaks.
4. **A preview** of the first pages before download, using the existing PDF renderer.
5. **Honest copy.** This reflows the document; it does not reproduce Word's exact layout. Say plainly what is kept
   (text, headings, lists, simple tables, images, links) and what is not (exact fonts, columns, text boxes, headers and
   footers, tracked changes, embedded charts), and say that `.doc` files from before 2007 are not supported.
6. `meta.ts` with all SEO fields, a keyword map entry, and `related` and `nextStep` links to and from `pdf-to-word`,
   `markdown-to-pdf` and `merge-pdf`.

## Rules

- Scripts the layout engine cannot set (it refuses Arabic, Hebrew and others today) must produce a clear message, not
  a broken file. Task 031 widens this later.
- Fixtures are generated in tests, in the style of `packages/tools/tests/fixtures/docx.ts`; no real documents.
- No new heavy dependency. Hand-off to the other PDF tools through `packages/tools/src/shared/pdf-handoff.ts`.

## Done when

- A report with headings, a table, a list and two images converts to a readable PDF with working links, checked by
  hand and by tests on the layout engine in `packages/core`.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass; docs generators are run.
