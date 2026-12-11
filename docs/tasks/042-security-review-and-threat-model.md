# 042 Review the tools that make security promises, and write the threat model

Status: todo

## Why

A few tools make a promise the user cannot check by looking: Redact PDF says the content is gone, Sanitize PDF says
hidden data is removed, Protect PDF says the file is encrypted, the password and ID generators say their output is
random. If one of these is wrong, someone shares a file believing it is safe. The parked notes already call for a
security review of Redact PDF. The project also has a `SECURITY.md` but no written threat model, so "is this safe?"
has no single answer.

## What to build

1. **Redact PDF** (`packages/tools/src/tools/redact-pdf/`). For each kind of content under a redaction box, prove
   what the output file contains by parsing it, not by viewing it: text operators, images (the pixels under the box,
   not only a rectangle on top), annotations, form field values, bookmarks, metadata, embedded files, and earlier
   versions kept by incremental saves. Add each case as a unit test on a generated PDF. Fix what leaks; where a
   complete fix is not possible, the tool must say exactly what it does not remove.
2. **Sanitize PDF** (`packages/tools/src/tools/sanitize-pdf/`). The same method for what it claims to strip:
   metadata, scripts, embedded files, links, hidden layers, incremental history.
3. **Protect PDF and Unlock PDF.** Confirm the algorithm and key length the copy states, that the user and owner
   passwords behave as described, and that the copy explains the difference between opening protection and
   permission flags (which readers may ignore).
4. **Randomness.** Search the generators (`password-generator`, `unique-id-generator`, `jwt-generator`, and any tool
   that creates keys, salts or tokens) and confirm every security-relevant value comes from
   `crypto.getRandomValues`, with no `Math.random` and no modulo bias when mapping to a character set. Add tests.
5. **Copy check.** Read the pages of these tools and of `hash-generator`, `jwt-decoder`, `exif-remover` and
   `svg-sanitizer` against the code. `CONTRIBUTING.md` says never overstate security: fix any sentence that does.
6. **Threat model** in `docs/security/threat-model.md`: what the site protects (files and text a visitor puts into a
   tool; the request board's integrity), from whom (a hostile file, a compromised dependency, another site, the
   network, the server operator), what each control is and where it lives in the code, and what is out of scope (a
   compromised device or browser extension). Link it from `SECURITY.md` and `docs/privacy-model.md`.
7. **Service worker.** Review `apps/web/public/sw.js` for what it caches, how an update replaces an old version, and
   whether a bad response could be cached for long; write the result into the threat model.

## Rules

- Findings that are real weaknesses are fixed in this task or reported through the private process in `SECURITY.md`
  before they are written in a public file. Describe fixed issues in the changelog without a recipe for misuse.
- Tests use generated files only.
- If the review needs skills the agent cannot vouch for (cryptography review of Protect PDF), say so in the pull
  request and leave that part marked "needs an outside reader".

## Done when

- Redact PDF and Sanitize PDF each have tests that parse the output and assert the content is absent, for every case
  listed.
- No generator uses `Math.random` for a security value (a test or lint rule enforces it).
- `docs/security/threat-model.md` exists and is linked; any copy that overstated security is corrected.
- Lint, typecheck, unit tests and e2e pass.
