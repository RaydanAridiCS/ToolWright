# 028 New tool: encrypt and decrypt a file or text with a password

Status: waiting on owner: outside cryptography review before release (2026-12-12)

## Why

People want to protect a file before emailing it or putting it on a shared drive, and searching "encrypt file online"
mostly leads to sites that take the file and the password. A tool that does it in the browser with the standard Web
Crypto API, and is open source so the claim can be checked, fits the brand directly.

## What to build

1. **Tool** `encrypt-file` in the `encoding` category, with two modes: encrypt and decrypt. Input: a file, or text.
2. **Cryptography, in `packages/core` with unit tests:**
   - AES-256-GCM through Web Crypto, with a random salt and nonce from `crypto.getRandomValues` for every operation.
   - The key is derived from the password with a slow key derivation function. Web Crypto offers PBKDF2; choose the
     iteration count from a current published recommendation, cite it in a code comment, and store the count in the
     file header so it can be raised later.
   - A small, documented file format: magic bytes, version, KDF parameters, salt, nonce, ciphertext. Large files are
     processed in chunks, each authenticated, so memory use stays bounded. Describe the format in
     `docs/privacy-model.md` or a new document so anyone can write an independent decryptor.
3. **Decrypt** gives a clear "wrong password or damaged file" message. It never outputs partial plaintext when
   authentication fails.
4. A password strength hint (length based, no dictionary upload) and a link to `password-generator`.
5. `meta.ts` with the tool marked not shareable (nothing from this tool may go into the URL), keyword map entry,
   links to and from `protect-pdf`, `hash-generator`, `password-generator`.

## Rules

- No hand-written cryptographic primitives. Only Web Crypto.
- Honest copy, checked against `CONTRIBUTING.md` ("never overstate security"): the protection is as strong as the
  password; a lost password cannot be recovered by anyone; this is not a replacement for end-to-end encrypted
  messaging; the file name and size are visible unless the tool hides them (state which).
- The password field is never logged, stored or placed in shareable state.
- This task needs a second read by a person who knows cryptography before release. Note that in the pull request.

## Done when

- Round-trip tests pass for text and for a multi-chunk file; a flipped byte and a wrong password both fail cleanly.
- The format document exists, and a test decrypts a fixture written by an independent script that follows it.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass; docs generators are run.
