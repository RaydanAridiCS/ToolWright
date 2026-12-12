import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PBKDF2_ITERATIONS,
  ENCRYPT_LIMITS,
  HEADER_BYTES,
  assessPasswordStrength,
  buildChunkAad,
  decryptBytes,
  decryptText,
  decryptedFilename,
  deriveChunkNonce,
  encryptBytes,
  encryptText,
  inspectEncryptedHeader,
} from "../src/encrypt-file";

// Use the minimum valid iteration count in unit tests so crypto tests stay fast while exercising real PBKDF2.
const FAST_ITERS = ENCRYPT_LIMITS.minIterations;

/**
 * Independent TWENC v1 encryptor using Node's `node:crypto` following docs/encryption-format.md.
 * Proves the format specification is self-contained and interoperable.
 */
function independentNodeEncrypt(plaintext: Buffer, password: string, chunkSize = 4096, iterations = FAST_ITERS): Buffer {
  const salt = randomBytes(16);
  const baseNonce = randomBytes(12);
  const header = Buffer.alloc(44);
  header.write("TWENC", 0, "ascii");
  header[5] = 1; // version
  header[6] = 1; // PBKDF2-HMAC-SHA-256
  header[7] = 1; // AES-256-GCM
  header.writeUInt32BE(iterations, 8);
  header.writeUInt32BE(chunkSize, 12);
  salt.copy(header, 16);
  baseNonce.copy(header, 32);

  const key = pbkdf2Sync(Buffer.from(password, "utf8"), salt, iterations, 32, "sha256");
  const totalChunks = Math.max(1, Math.ceil(plaintext.length / chunkSize));
  const out: Buffer[] = [header];

  for (let i = 0; i < totalChunks; i++) {
    const chunk = plaintext.subarray(i * chunkSize, Math.min((i + 1) * chunkSize, plaintext.length));
    const isFinal = i === totalChunks - 1;
    const nonce = Buffer.from(baseNonce);
    const idx = BigInt(i);
    const hi = Number((idx >> 32n) & 0xffffffffn);
    const lo = Number(idx & 0xffffffffn);
    nonce.writeUInt32BE((nonce.readUInt32BE(4) ^ hi) >>> 0, 4);
    nonce.writeUInt32BE((nonce.readUInt32BE(8) ^ lo) >>> 0, 8);

    const aad = Buffer.alloc(53);
    header.copy(aad, 0);
    aad.writeBigUInt64BE(idx, 44);
    aad[52] = isFinal ? 1 : 0;

    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(aad);
    const ct = Buffer.concat([cipher.update(chunk), cipher.final()]);
    const tag = cipher.getAuthTag();
    const sealed = Buffer.concat([ct, tag]);
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(sealed.length, 0);
    out.push(lenBuf, sealed);
  }
  return Buffer.concat(out);
}

/** Independent TWENC v1 decryptor using Node's `node:crypto` following docs/encryption-format.md. */
function independentNodeDecrypt(encrypted: Buffer, password: string): Buffer {
  const header = encrypted.subarray(0, 44);
  expect(header.subarray(0, 5).toString("ascii")).toBe("TWENC");
  const iterations = header.readUInt32BE(8);
  const salt = header.subarray(16, 32);
  const baseNonce = header.subarray(32, 44);
  const key = pbkdf2Sync(Buffer.from(password, "utf8"), salt, iterations, 32, "sha256");

  const parts: Buffer[] = [];
  let offset = 44;
  let i = 0;
  while (offset < encrypted.length) {
    const sealedLen = encrypted.readUInt32BE(offset);
    offset += 4;
    const sealed = encrypted.subarray(offset, offset + sealedLen);
    offset += sealedLen;
    const isFinal = offset === encrypted.length;

    const nonce = Buffer.from(baseNonce);
    const idx = BigInt(i);
    nonce.writeUInt32BE((nonce.readUInt32BE(4) ^ Number((idx >> 32n) & 0xffffffffn)) >>> 0, 4);
    nonce.writeUInt32BE((nonce.readUInt32BE(8) ^ Number(idx & 0xffffffffn)) >>> 0, 8);

    const aad = Buffer.alloc(53);
    header.copy(aad, 0);
    aad.writeBigUInt64BE(idx, 44);
    aad[52] = isFinal ? 1 : 0;

    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAAD(aad);
    decipher.setAuthTag(sealed.subarray(sealed.length - 16));
    parts.push(Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]));
    i++;
  }
  return Buffer.concat(parts);
}

describe("encrypt-file (TWENC v1 Web Crypto)", () => {
  it("round-trips empty data, text with Unicode, and multi-chunk binary files", async () => {
    const emptyEnc = await encryptBytes(new Uint8Array(), "correct horse battery staple", { iterations: FAST_ITERS });
    const emptyDec = await decryptBytes(emptyEnc, "correct horse battery staple");
    expect(emptyDec.length).toBe(0);

    const message = "Confidential note 🔒 — café naïve 日本語\nLine 2";
    const armored = await encryptText(message, "my-strong-passphrase-2026", { iterations: FAST_ITERS });
    expect(armored).toContain("-----BEGIN TOOLWRIGHT ENCRYPTED MESSAGE-----");
    expect(armored).toContain("-----END TOOLWRIGHT ENCRYPTED MESSAGE-----");
    expect(await decryptText(armored, "my-strong-passphrase-2026")).toBe(message);

    // Multi-chunk binary file (3.5 chunks at 4096 bytes/chunk = 14,336 + 500 bytes).
    const payload = new Uint8Array(14_836);
    for (let i = 0; i < payload.length; i++) payload[i] = (i * 73 + 19) & 0xff;
    const encrypted = await encryptBytes(payload, "multi-chunk-secret", { chunkSize: 4096, iterations: FAST_ITERS });
    const header = inspectEncryptedHeader(encrypted);
    expect(header.version).toBe(1);
    expect(header.iterations).toBe(FAST_ITERS);
    expect(header.chunkSize).toBe(4096);

    const decrypted = await decryptBytes(encrypted, "multi-chunk-secret");
    expect(Buffer.from(decrypted).equals(Buffer.from(payload))).toBe(true);
  });

  it("interoperates byte-for-byte with an independent node:crypto implementation in both directions", async () => {
    const payload = Buffer.alloc(10_500);
    for (let i = 0; i < payload.length; i++) payload[i] = (i * 29) & 0xff;
    const password = "independent-cross-check-passphrase";

    // 1. Independent node:crypto encrypt -> our Web Crypto decryptBytes.
    const nodeCipher = independentNodeEncrypt(payload, password, 4096, FAST_ITERS);
    const decryptedByOurs = await decryptBytes(new Uint8Array(nodeCipher), password);
    expect(Buffer.from(decryptedByOurs).equals(payload)).toBe(true);

    // 2. Our Web Crypto encryptBytes -> independent node:crypto decrypt.
    const ourCipher = await encryptBytes(new Uint8Array(payload), password, { chunkSize: 4096, iterations: FAST_ITERS });
    const decryptedByNode = independentNodeDecrypt(Buffer.from(ourCipher), password);
    expect(decryptedByNode.equals(payload)).toBe(true);
  });

  it("uses fresh random salt and nonce for every encryption (randomized ciphertext)", async () => {
    const plain = new TextEncoder().encode("identical input");
    const a = await encryptBytes(plain, "same-password-1234", { iterations: FAST_ITERS });
    const b = await encryptBytes(plain, "same-password-1234", { iterations: FAST_ITERS });
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(Buffer.from(inspectEncryptedHeader(a).salt).equals(Buffer.from(inspectEncryptedHeader(b).salt))).toBe(false);
    expect(
      Buffer.from(inspectEncryptedHeader(a).baseNonce).equals(Buffer.from(inspectEncryptedHeader(b).baseNonce)),
    ).toBe(false);
  });

  it("fails cleanly on wrong password, bit flips, chunk swapping, truncation and trailing bytes", async () => {
    const payload = new Uint8Array(9_000);
    for (let i = 0; i < payload.length; i++) payload[i] = i & 0xff;
    const enc = await encryptBytes(payload, "right-password-2026", { chunkSize: 4096, iterations: FAST_ITERS });

    // Wrong password.
    await expect(decryptBytes(enc, "wrong-password-2026")).rejects.toThrow("Wrong password or damaged file.");

    // Flipped byte in ciphertext.
    const flippedCt = enc.slice();
    flippedCt[HEADER_BYTES + 20] = flippedCt[HEADER_BYTES + 20]! ^ 0x01;
    await expect(decryptBytes(flippedCt, "right-password-2026")).rejects.toThrow("Wrong password or damaged file.");

    // Flipped byte in GCM authentication tag at the end.
    const flippedTag = enc.slice();
    flippedTag[flippedTag.length - 1] = flippedTag[flippedTag.length - 1]! ^ 0x80;
    await expect(decryptBytes(flippedTag, "right-password-2026")).rejects.toThrow("Wrong password or damaged file.");

    // Flipped byte in header (salt) — breaks both key derivation and AAD.
    const flippedHeader = enc.slice();
    flippedHeader[20] = flippedHeader[20]! ^ 0x04;
    await expect(decryptBytes(flippedHeader, "right-password-2026")).rejects.toThrow("Wrong password or damaged file.");

    // Truncated: keep header + chunk 0 only (drops chunk 1 and chunk 2). Must fail isFinal AAD check!
    const view = new DataView(enc.buffer, enc.byteOffset, enc.byteLength);
    const chunk0Len = view.getUint32(HEADER_BYTES, false);
    const truncated = enc.slice(0, HEADER_BYTES + 4 + chunk0Len);
    await expect(decryptBytes(truncated, "right-password-2026")).rejects.toThrow("Wrong password or damaged file.");

    // Swapped chunk 0 and chunk 1 (both 4096 + 16 bytes) — must fail chunkIndex AAD and nonce check!
    const chunk1Start = HEADER_BYTES + 4 + chunk0Len;
    const chunk1Len = view.getUint32(chunk1Start, false);
    const swapped = enc.slice();
    swapped.set(enc.subarray(chunk1Start, chunk1Start + 4 + chunk1Len), HEADER_BYTES);
    swapped.set(enc.subarray(HEADER_BYTES, chunk1Start), HEADER_BYTES + 4 + chunk1Len);
    await expect(decryptBytes(swapped, "right-password-2026")).rejects.toThrow("Wrong password or damaged file.");

    // Trailing garbage appended after final chunk.
    const trailing = new Uint8Array(enc.length + 5);
    trailing.set(enc);
    trailing.set([1, 2, 3, 4, 5], enc.length);
    await expect(decryptBytes(trailing, "right-password-2026")).rejects.toThrow("Wrong password or damaged file.");
  });

  it("rejects hostile headers, empty passwords and oversized inputs before running PBKDF2", async () => {
    await expect(encryptBytes(new Uint8Array([1]), "")).rejects.toThrow(/Enter a password/);
    await expect(decryptBytes(new Uint8Array(10), "pw")).rejects.toThrow(/too short/i);
    await expect(decryptBytes(new Uint8Array(100), "pw")).rejects.toThrow(/missing TWENC header/i);

    // Hostile header claiming 0xffffffff iterations must be rejected immediately without hanging!
    const hostile = new Uint8Array(HEADER_BYTES + 24);
    hostile.set([0x54, 0x57, 0x45, 0x4e, 0x43, 1, 1, 1], 0);
    const hv = new DataView(hostile.buffer);
    hv.setUint32(8, 0xffffffff, false);
    hv.setUint32(12, 4096, false);
    const t0 = Date.now();
    await expect(decryptBytes(hostile, "pw")).rejects.toThrow(/Invalid KDF iteration count/);
    expect(Date.now() - t0).toBeLessThan(100);

    expect(DEFAULT_PBKDF2_ITERATIONS).toBe(600_000);
    expect(deriveChunkNonce(new Uint8Array(12), 1)[11]).toBe(1);
    expect(buildChunkAad(new Uint8Array(HEADER_BYTES), 2, true)[HEADER_BYTES + 8]).toBe(1);
  });

  it("assesses password strength locally and derives decrypted filenames cleanly", () => {
    expect(assessPasswordStrength("").level).toBe("empty");
    expect(assessPasswordStrength("abc123").level).toBe("weak");
    expect(assessPasswordStrength("simplepassword").level).toBe("fair");
    expect(assessPasswordStrength("correct-horse-battery-staple").level).toBe("strong");

    expect(decryptedFilename("report.pdf.twenc")).toBe("report.pdf");
    expect(decryptedFilename("archive.bin")).toBe("archive.bin.decrypted");
  });
});
