# 010 Four guides for PDF and image jobs

Status: done (2026-12-11)

## Why

There are 7 guides, all from 2026-10-31, and they link to about 14 of the 151 tools. Guides are the pages that can earn
links and answer "how do I" searches that a tool page cannot. `docs/roadmap.md` already lists guides worth writing.

## What to build

Add four guides to `apps/web/src/content/guides.ts`, following "Adding a guide" in `docs/seo.md`:

1. **How to sign a PDF without uploading it** (tools: `sign-pdf`, `fill-pdf-form`, `protect-pdf`). Include what a
   drawn signature is and is not: it is a visual mark, not a certificate-based digital signature.
2. **PDF to JPG: which DPI to pick** (tools: `pdf-to-images`, `image-compressor`). A table of DPI against use (screen,
   email, print) with resulting pixel sizes for an A4 page.
3. **How to redact a PDF properly** (tools: `redact-pdf`, `sanitize-pdf`, `pdf-metadata-editor`). Why a black
   rectangle drawn on top is not redaction, and how to check the result by searching and copying text.
4. **Remove location data from a photo before sharing it** (tools: `exif-remover`, `exif-viewer`). What EXIF holds,
   which apps strip it and which do not (only where this can be sourced), how to check.

For each guide: run every step on the real tool before writing it, and link to the tools with descriptive sentences.

## Rules

- Every statement about a tool is checked against the tool. Every statement about another product has a source link or
  is left out.
- Guide 3 must not promise more than Redact PDF does. If task 042 (the redaction review) is not done yet, say only what
  has been verified.
- Real `published` and `updated` dates. At least 350 words and three sections each (tests enforce this).
- No banned words (see `docs/design-language.md`); no competitor is named negatively.

## Done when

- Four guides are live, in the sitemap, linked from the tools they list and from `/guides`.
- `apps/web/tests/seo.test.ts` and `e2e/seo.spec.ts` pass, along with lint, typecheck and the axe spec.
