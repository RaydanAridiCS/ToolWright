# 031 Arabic and Hebrew text in the PDF tools

Status: waiting on owner: check the Arabic output by hand

Progress (2026-12-14): research in `docs/research/rtl-pdf-text.md`; the shared layer (`packages/core/src/bidi-text.ts`,
`rtl-script.ts` and the `rightToLeft` option in `pdf-text.ts`) and all four tools are done: `pdf-watermark`,
`edit-pdf` (new text boxes; editing existing right-to-left lines is refused with a message), `fill-pdf-form` (typed
text and text field values) and `markdown-to-pdf` (right-to-left paragraphs, lists, quotes and tables; each line is put
in display order as a whole across bold, links and code). Word to PDF still refuses Arabic and Hebrew. Waiting on the
owner: check the Arabic output by hand (sample PDFs in `test-results/rtl-samples/`, which a Playwright run deletes;
`packages/core/tests/markdown-to-pdf.test.ts` writes the Markdown one again). Hebrew is marked as not yet reviewed in
the copy. Found while testing: bold Arabic can copy out of PDF.js with a stray space inside a word (see the research
doc's limits).

## Why

Edit PDF, Watermark, Fill PDF Form and Markdown to PDF write Latin, Cyrillic and Greek only; Arabic, Hebrew and other
scripts are refused or unsupported (`docs/roadmap.md`, and the FAQ in each tool's `meta.ts`). The OCR tools already
read Arabic. A person who can read their scanned Arabic document but cannot type a name onto it has half a tool.

## What to build

1. **Research first, and write it in the pull request.** Writing right-to-left text into a PDF needs three things
   pdf-lib does not do alone: bidirectional ordering, Arabic letter shaping (joining forms and ligatures), and a font
   that covers the script. Compare the options, with sizes and licences: a JavaScript shaping library, a WebAssembly
   shaper (which would have to live under a scoped path like `/ocr/`), or shaping through the font's own tables.
   Pages may not run WebAssembly, so a worker is required for that route.
2. **Fonts.** Self-host a font for each script through the existing loader in
   `packages/tools/src/shared/pdf-fonts.ts`, loaded only when the text needs it, and subset on embed so files stay
   small.
3. **One shared text layer** in `packages/core` (pure, tested): detect the script of a string, order it for display,
   shape it, and measure it. All four tools call this layer; no tool gets its own copy.
4. **Tools, in this order:** `pdf-watermark`, `edit-pdf` (new text boxes; editing existing right-to-left lines can
   come later and the page must say so), `fill-pdf-form` (values in fields), `markdown-to-pdf` (right-to-left
   paragraphs, lists and tables; it refuses these documents today in `packages/core/src/markdown-to-pdf.ts`).
5. **Copy.** Update each tool's FAQ and `docs/roadmap.md` to say exactly what now works and what does not (mixed
   direction lines, diacritics, numerals).

## Rules

- Correctness is checked by a person who reads the script. For Arabic the owner can check; for Hebrew find a reader
  or ship it marked as not yet reviewed.
- Text must be real text in the PDF (selectable, searchable, copies in the right order), not an image of text.
- Chinese, Japanese, Korean and Indic scripts are out of scope here; do not claim them.

## Done when

- Unit tests with fixed strings cover joining forms, a mixed Arabic and English line, and numerals, compared against
  expected glyph order.
- An Arabic watermark, text box, form value and Markdown document each produce a PDF whose text copies out correctly
  in a desktop PDF reader, checked by hand.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass.
