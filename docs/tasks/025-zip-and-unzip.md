# 025 New tools: Zip files and Unzip files

Status: done (2026-12-12)

## Why

Opening a ZIP on a phone or a locked-down work computer, and zipping a few files to send, are everyday jobs with
steady search demand. The project already ships fflate and a helper in `packages/tools/src/shared/zip.ts`, so the cost
is small. Archives often hold private files, which suits a tool that does not upload.

## What to build

1. **Tool** `unzip-files`: drop a `.zip`, see the file tree with sizes, preview text and images, download one file,
   a selection, or everything. Read the central directory first and extract a file only when asked, so a large
   archive opens fast.
2. **Tool** `zip-files`: drop files or a folder (where the browser allows it), rename entries, choose the compression
   level, download one `.zip`.
3. A new category is not needed if they fit an existing one; if none fits, propose a `files` category in the pull
   request and let the owner decide (`packages/tools/src/categories.ts`).
4. **Safety, in `packages/core` with unit tests:**
   - Reject or flag entries whose declared size or compression ratio is extreme (a "zip bomb"), with a stated cap on
     the total extracted size.
   - Treat entry names as untrusted text: show them as text, strip path traversal (`..`, absolute paths) from
     download names, and never turn a name into HTML.
   - Previews of HTML or SVG entries are shown as text or through `<img>`, never rendered as a document.
5. Password-protected archives: detect them and say they are not supported (or support the common ZipCrypto and AES
   schemes only if fflate does; check, do not assume).
6. `meta.ts` for both, keyword map entries, and `related` links between the two.

## Rules

- Work in a worker for anything large; the page stays responsive and shows progress with a cancel button.
- Honest limits: the maximum archive size depends on device memory; state the tested size.
- Nothing leaves the browser; object URLs are revoked.

## Done when

- A 500-file archive opens and extracts, a crafted over-ratio archive is refused with a clear message, and a
  traversal name is neutralised (all three as tests).
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass; docs generators are run.
