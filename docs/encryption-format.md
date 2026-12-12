# Toolwright Encrypted File Format (`TWENC` v1)

The **Encrypt & Decrypt File or Text** tool (`/tools/encrypt-file`) uses a small, self-contained binary format built
entirely on standard Web Crypto primitives (**PBKDF2-HMAC-SHA-256** and **AES-256-GCM**). Anyone can write an
independent decryptor from this specification without using Toolwright.

## Cryptographic primitives

- **Key derivation:** PBKDF2 with HMAC-SHA-256, deriving a 256-bit AES key from the UTF-8 password bytes and a random
  16-byte salt. The default iteration count is **600,000** (following the OWASP Password Storage Cheat Sheet
  recommendation for PBKDF2-HMAC-SHA-256). The iteration count is stored in the file header so future versions can
  raise it without breaking older files.
- **Cipher:** AES-256-GCM (authenticated encryption with a 128-bit authentication tag) using a random 96-bit (12-byte)
  base nonce per file.
- **Randomness:** Every encryption generates a fresh salt and base nonce from `crypto.getRandomValues`.

## Binary layout

All multi-byte integers are unsigned **big-endian**.

### 1. Fixed header (44 bytes)

| Offset | Length | Field | Value / Description |
| --- | --- | --- | --- |
| `0` | 5 | Magic | ASCII `TWENC` (`0x54 0x57 0x45 0x4e 0x43`) |
| `5` | 1 | Version | `0x01` |
| `6` | 1 | KDF ID | `0x01` (PBKDF2-HMAC-SHA-256) |
| `7` | 1 | Cipher ID | `0x01` (AES-256-GCM) |
| `8` | 4 | Iterations | `uint32` PBKDF2 iteration count (default `600000`; valid range `100000`–`5000000`) |
| `12` | 4 | Chunk size | `uint32` plaintext bytes per chunk (default `1048576` = 1 MiB; valid range `1024`–`16777216`) |
| `16` | 16 | Salt | 16 random bytes |
| `32` | 12 | Base nonce | 12 random bytes |

### 2. Authenticated chunk stream

Plaintext is split into sequential chunks of at most `chunkSize` bytes, indexed `i = 0, 1, 2, ...`. An empty plaintext
(0 bytes) produces exactly one chunk (`i = 0`, 0 plaintext bytes, 16-byte GCM tag) so empty files are authenticated.

For each chunk `i`:

1. **Per-chunk nonce (12 bytes):** Copy `baseNonce`, then XOR bytes `4..11` with `i` encoded as an unsigned 64-bit
   big-endian integer (`nonce[4 + k] = baseNonce[4 + k] ^ ((i >> (56 - 8*k)) & 0xff)`).
2. **Additional Authenticated Data (53 bytes):**
   `AAD = header[0..43] || uint64_be(i) || isFinal`
   where `isFinal` is `0x01` for the final chunk and `0x00` for all preceding chunks.
   Binding the header, chunk index and final-chunk flag into GCM AAD prevents header tampering, chunk reordering,
   chunk duplication and stream truncation.
3. **Chunk encryption:** `sealed = AES-256-GCM(key, chunkNonce, plaintextChunk, AAD)` producing `ciphertext || tag16`.
4. **Wire framing:**
   - `uint32` big-endian `sealed.length` (must be at least `16` and at most `chunkSize + 16`)
   - `sealed` bytes (`sealed.length` bytes)

When decrypting, the reader processes chunks sequentially. A chunk where the remaining stream ends right after `sealed`
is verified with `isFinal = 0x01`; every earlier chunk is verified with `isFinal = 0x00`. If any chunk fails GCM
authentication or if trailing bytes remain, decryption aborts and no plaintext is returned.

## Text armor

Text mode encrypts the UTF-8 bytes of the message into the exact binary format above, Base64-encodes it, wraps lines at
64 characters, and surrounds it with:

```text
-----BEGIN TOOLWRIGHT ENCRYPTED MESSAGE-----
<base64 payload>
-----END TOOLWRIGHT ENCRYPTED MESSAGE-----
```

When decrypting text, the envelope lines and whitespace are stripped before Base64 decoding.

## Security properties and limits

- **Protects against:** unauthorized reading or undetected modification of the encrypted contents (including flipping
  bits, reordering chunks, tampering with header parameters, or truncating the file), and server-side interception
  (encryption runs in the browser with Web Crypto).
- **Does not protect against:** weak or reused passwords (security depends on password strength; PBKDF2 slows offline
  guessing but cannot rescue a short or common password), lost passwords (nobody can recover them), filename or
  approximate file-size disclosure (neither the original filename nor padding is hidden inside the container),
  compromised devices or browser extensions, or messaging threats requiring forward secrecy or identity verification.
