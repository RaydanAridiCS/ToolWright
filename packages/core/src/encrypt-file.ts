/**
 * Password-based authenticated encryption and decryption (TWENC v1) using Web Crypto only.
 * Format specification: docs/encryption-format.md.
 * No React, no DOM, no network.
 */

import type { ReadRange } from "./zip-files";

const MB = 1024 * 1024;

export const ENCRYPT_MAGIC = new Uint8Array([0x54, 0x57, 0x45, 0x4e, 0x43]); // "TWENC"
export const ENCRYPT_VERSION = 1;
export const KDF_PBKDF2_SHA256 = 1;
export const CIPHER_AES_256_GCM = 1;
export const HEADER_BYTES = 44;
export const SALT_BYTES = 16;
export const NONCE_BYTES = 12;
export const GCM_TAG_BYTES = 16;

/**
 * OWASP Password Storage Cheat Sheet (2023+) recommends 600,000 iterations for PBKDF2-HMAC-SHA256.
 * Stored in the 44-byte file header so future releases can increase it without breaking older files.
 */
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;

export const ENCRYPT_LIMITS = {
  minIterations: 100_000,
  maxIterations: 5_000_000,
  minChunkBytes: 1024,
  maxChunkBytes: 16 * MB,
  defaultChunkBytes: 1 * MB,
  maxFileBytes: 1024 * MB,
  /** The format adds a header and 16 bytes to every block, so an encrypted file may be a little larger. */
  maxEncryptedBytes: 1050 * MB,
  maxTextChars: 2_000_000,
} as const;

const ARMOR_BEGIN = "-----BEGIN TOOLWRIGHT ENCRYPTED MESSAGE-----";
const ARMOR_END = "-----END TOOLWRIGHT ENCRYPTED MESSAGE-----";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export class CryptoFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptoFormatError";
  }
}

export interface EncryptedHeader {
  version: number;
  kdfId: number;
  cipherId: number;
  iterations: number;
  chunkSize: number;
  salt: Uint8Array;
  baseNonce: Uint8Array;
}

export interface EncryptOptions {
  /** Plaintext chunk size in bytes. Default 1 MiB. */
  chunkSize?: number;
  /** PBKDF2-HMAC-SHA-256 iteration count. Default 600,000. */
  iterations?: number;
  /** Optional random byte generator (defaults to crypto.getRandomValues). */
  getRandomBytes?: (length: number) => Uint8Array;
  /** Optional progress callback receiving 0..1. */
  onProgress?: (fraction: number) => void;
  /** Stops the work before the next chunk. */
  signal?: AbortSignal;
}

export type DecryptOptions = Pick<EncryptOptions, "onProgress" | "signal">;

/** Gets the output in order. It has to copy or use the bytes at once. */
export type WriteBytes = (bytes: Uint8Array) => void;

export interface PasswordStrength {
  level: "empty" | "weak" | "fair" | "strong";
  label: string;
  hint: string;
}

function getWebCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle || typeof c.getRandomValues !== "function") {
    throw new CryptoFormatError("Web Crypto API is not available in this browser.");
  }
  return c;
}

function defaultRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  getWebCrypto().getRandomValues(out);
  return out;
}

/** Local length and character-variety hint (no dictionary, no network). */
export function assessPasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return {
      level: "empty",
      label: "No password entered",
      hint: "Use at least 16 random characters or 5+ random words.",
    };
  }
  const len = Array.from(password).length;
  let classes = 0;
  if (/[a-z]/.test(password)) classes++;
  if (/[A-Z]/.test(password)) classes++;
  if (/[0-9]/.test(password)) classes++;
  if (/[^A-Za-z0-9]/.test(password)) classes++;

  if (len < 10) {
    return {
      level: "weak",
      label: "Short password",
      hint: "Passwords under 10 characters are vulnerable to offline guessing. Aim for 16+ characters or a 5-word passphrase.",
    };
  }
  if (len < 16 || (len < 20 && classes < 3)) {
    return {
      level: "fair",
      label: "Moderate length",
      hint: "Acceptable for low-risk files, though 16+ random characters or a 5+ word passphrase gives stronger offline resistance.",
    };
  }
  return {
    level: "strong",
    label: "Long password",
    hint: "Good length. Remember that a lost password cannot be recovered by anyone.",
  };
}

/** Derives a per-chunk 96-bit nonce by XORing the lower 64 bits of baseNonce with big-endian chunkIndex. */
export function deriveChunkNonce(baseNonce: Uint8Array, chunkIndex: number): Uint8Array<ArrayBuffer> {
  const nonce = new Uint8Array(NONCE_BYTES);
  nonce.set(baseNonce);
  const view = new DataView(nonce.buffer, nonce.byteOffset, nonce.byteLength);
  const idx = BigInt(chunkIndex);
  const hi = Number((idx >> 32n) & 0xffffffffn);
  const lo = Number(idx & 0xffffffffn);
  view.setUint32(4, (view.getUint32(4, false) ^ hi) >>> 0, false);
  view.setUint32(8, (view.getUint32(8, false) ^ lo) >>> 0, false);
  return nonce;
}

/** Builds the 53-byte AAD binding the header, chunk index, and final-chunk flag. */
export function buildChunkAad(header: Uint8Array, chunkIndex: number, isFinal: boolean): Uint8Array<ArrayBuffer> {
  const aad = new Uint8Array(HEADER_BYTES + 8 + 1);
  aad.set(header.subarray(0, HEADER_BYTES), 0);
  const view = new DataView(aad.buffer, aad.byteOffset, aad.byteLength);
  const idx = BigInt(chunkIndex);
  view.setUint32(HEADER_BYTES, Number((idx >> 32n) & 0xffffffffn), false);
  view.setUint32(HEADER_BYTES + 4, Number(idx & 0xffffffffn), false);
  aad[HEADER_BYTES + 8] = isFinal ? 1 : 0;
  return aad;
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations: number, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const subtle = getWebCrypto().subtle;
  const passwordBytes = utf8Encoder.encode(password);
  const baseKey = await subtle.importKey("raw", passwordBytes, "PBKDF2", false, ["deriveKey"]);
  const saltCopy = new Uint8Array(salt);
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: saltCopy, iterations },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

/** Parses and validates a 44-byte TWENC header without running PBKDF2. */
export function inspectEncryptedHeader(bytes: Uint8Array): EncryptedHeader {
  if (bytes.length < HEADER_BYTES + 4 + GCM_TAG_BYTES) {
    throw new CryptoFormatError("This file is not a valid Toolwright encrypted file (file is too short).");
  }
  for (let i = 0; i < ENCRYPT_MAGIC.length; i++) {
    if (bytes[i] !== ENCRYPT_MAGIC[i]) {
      throw new CryptoFormatError("This file is not a Toolwright encrypted file (missing TWENC header).");
    }
  }
  const version = bytes[5]!;
  if (version !== ENCRYPT_VERSION) {
    throw new CryptoFormatError(`Unsupported encrypted file version (${version}). This tool supports version ${ENCRYPT_VERSION}.`);
  }
  const kdfId = bytes[6]!;
  if (kdfId !== KDF_PBKDF2_SHA256) {
    throw new CryptoFormatError(`Unsupported key derivation algorithm (${kdfId}).`);
  }
  const cipherId = bytes[7]!;
  if (cipherId !== CIPHER_AES_256_GCM) {
    throw new CryptoFormatError(`Unsupported cipher (${cipherId}).`);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const iterations = view.getUint32(8, false);
  if (iterations < ENCRYPT_LIMITS.minIterations || iterations > ENCRYPT_LIMITS.maxIterations) {
    throw new CryptoFormatError(
      `Invalid KDF iteration count (${iterations.toLocaleString("en-US")}). Expected between ${ENCRYPT_LIMITS.minIterations.toLocaleString("en-US")} and ${ENCRYPT_LIMITS.maxIterations.toLocaleString("en-US")}.`,
    );
  }
  const chunkSize = view.getUint32(12, false);
  if (chunkSize < ENCRYPT_LIMITS.minChunkBytes || chunkSize > ENCRYPT_LIMITS.maxChunkBytes) {
    throw new CryptoFormatError(`Invalid chunk size (${chunkSize} bytes) in header.`);
  }

  return {
    version,
    kdfId,
    cipherId,
    iterations,
    chunkSize,
    salt: bytes.slice(16, 16 + SALT_BYTES),
    baseNonce: bytes.slice(32, 32 + NONCE_BYTES),
  };
}

const fromMemory =
  (bytes: Uint8Array): ReadRange =>
  async (start, end) =>
    bytes.subarray(start, end);

/** A file can get shorter while it is read. Then what was read must not pass as the whole. */
async function readExactly(read: ReadRange, start: number, end: number): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = await read(start, end);
  if (bytes.length !== end - start) throw new CryptoFormatError("The file could not be read to its end. Choose it again.");
  return bytes as Uint8Array<ArrayBuffer>;
}

/** Encrypts raw bytes that are in memory. See `encryptFrom`. */
export async function encryptBytes(plaintext: Uint8Array, password: string, options: EncryptOptions = {}): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  await encryptFrom(fromMemory(plaintext), plaintext.length, password, (part) => parts.push(part), options);
  return joinParts(parts);
}

function joinParts(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

/**
 * Encrypts `size` bytes into the TWENC v1 chunk-authenticated container using Web Crypto AES-256-GCM and
 * PBKDF2-HMAC-SHA-256. Reads, encrypts and writes one chunk after the other, so the file never has to fit in memory.
 */
export async function encryptFrom(
  read: ReadRange,
  size: number,
  password: string,
  write: WriteBytes,
  options: EncryptOptions = {},
): Promise<void> {
  if (!password) throw new CryptoFormatError("Enter a password before encrypting.");
  if (size > ENCRYPT_LIMITS.maxFileBytes) {
    throw new CryptoFormatError(`File exceeds the ${Math.round(ENCRYPT_LIMITS.maxFileBytes / MB)} MB browser limit.`);
  }

  const iterations = options.iterations ?? DEFAULT_PBKDF2_ITERATIONS;
  if (
    !Number.isInteger(iterations) ||
    iterations < ENCRYPT_LIMITS.minIterations ||
    iterations > ENCRYPT_LIMITS.maxIterations
  ) {
    throw new CryptoFormatError(
      `Iterations must be an integer between ${ENCRYPT_LIMITS.minIterations.toLocaleString("en-US")} and ${ENCRYPT_LIMITS.maxIterations.toLocaleString("en-US")}.`,
    );
  }

  const chunkSize = options.chunkSize ?? ENCRYPT_LIMITS.defaultChunkBytes;
  if (
    !Number.isInteger(chunkSize) ||
    chunkSize < ENCRYPT_LIMITS.minChunkBytes ||
    chunkSize > ENCRYPT_LIMITS.maxChunkBytes
  ) {
    throw new CryptoFormatError(
      `Chunk size must be between ${ENCRYPT_LIMITS.minChunkBytes} and ${ENCRYPT_LIMITS.maxChunkBytes} bytes.`,
    );
  }

  const randomBytes = options.getRandomBytes ?? defaultRandomBytes;
  const salt = randomBytes(SALT_BYTES);
  const baseNonce = randomBytes(NONCE_BYTES);
  if (salt.length !== SALT_BYTES || baseNonce.length !== NONCE_BYTES) {
    throw new CryptoFormatError("Random byte generator returned an unexpected length.");
  }

  const header = new Uint8Array(HEADER_BYTES);
  header.set(ENCRYPT_MAGIC, 0);
  header[5] = ENCRYPT_VERSION;
  header[6] = KDF_PBKDF2_SHA256;
  header[7] = CIPHER_AES_256_GCM;
  const headerView = new DataView(header.buffer);
  headerView.setUint32(8, iterations, false);
  headerView.setUint32(12, chunkSize, false);
  header.set(salt, 16);
  header.set(baseNonce, 32);

  const key = await deriveAesKey(password, salt, iterations, "encrypt");
  const subtle = getWebCrypto().subtle;

  const totalChunks = Math.max(1, Math.ceil(size / chunkSize));
  write(header);

  for (let i = 0; i < totalChunks; i++) {
    options.signal?.throwIfAborted();
    const start = i * chunkSize;
    const slice = await readExactly(read, start, Math.min(start + chunkSize, size));
    const isFinal = i === totalChunks - 1;
    const nonce = deriveChunkNonce(baseNonce, i);
    const aad = buildChunkAad(header, i, isFinal);

    const sealedBuffer = await subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
      key,
      slice,
    );
    const sealed = new Uint8Array(sealedBuffer);
    const frameLen = new Uint8Array(4);
    new DataView(frameLen.buffer).setUint32(0, sealed.length, false);
    write(frameLen);
    write(sealed);
    options.onProgress?.((i + 1) / totalChunks);
  }
}

/** Decrypts a TWENC v1 container that is in memory. Never returns partial plaintext. See `decryptFrom`. */
export async function decryptBytes(encrypted: Uint8Array, password: string, options: DecryptOptions = {}): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  await decryptFrom(fromMemory(encrypted), encrypted.length, password, (part) => parts.push(part), options);
  return joinParts(parts);
}

/**
 * Decrypts a TWENC v1 container of `size` bytes, one chunk after the other. Verifies every chunk's GCM authentication
 * tag, chunk index, header AAD and final-chunk flag.
 *
 * `write` gets chunks that are verified, but only the last one shows that the file is complete. So whoever collects them
 * must throw them away if this rejects, and must not hand anything to the visitor before it resolves.
 */
export async function decryptFrom(
  read: ReadRange,
  size: number,
  password: string,
  write: WriteBytes,
  options: DecryptOptions = {},
): Promise<void> {
  if (!password) throw new CryptoFormatError("Enter the password to decrypt.");
  if (size > ENCRYPT_LIMITS.maxEncryptedBytes) {
    throw new CryptoFormatError(`File exceeds the ${Math.round(ENCRYPT_LIMITS.maxEncryptedBytes / MB)} MB browser limit.`);
  }

  const start = await readExactly(read, 0, Math.min(size, HEADER_BYTES + 4 + GCM_TAG_BYTES));
  const header = inspectEncryptedHeader(start);
  const rawHeader = start.slice(0, HEADER_BYTES);
  const key = await deriveAesKey(password, header.salt, header.iterations, "decrypt");
  const subtle = getWebCrypto().subtle;

  let offset = HEADER_BYTES;
  let chunkIndex = 0;
  let sawFinal = false;

  while (offset < size) {
    options.signal?.throwIfAborted();
    if (offset + 4 > size) {
      throw new CryptoFormatError("Wrong password or damaged file.");
    }
    const frame = await readExactly(read, offset, offset + 4);
    const sealedLen = new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, false);
    offset += 4;
    if (sealedLen < GCM_TAG_BYTES || sealedLen > header.chunkSize + GCM_TAG_BYTES || offset + sealedLen > size) {
      throw new CryptoFormatError("Wrong password or damaged file.");
    }

    const sealed = await readExactly(read, offset, offset + sealedLen);
    offset += sealedLen;
    const isFinal = offset === size;
    const nonce = deriveChunkNonce(header.baseNonce, chunkIndex);
    const aad = buildChunkAad(rawHeader, chunkIndex, isFinal);

    let plainBuf: ArrayBuffer;
    try {
      plainBuf = await subtle.decrypt(
        { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
        key,
        sealed,
      );
    } catch {
      throw new CryptoFormatError("Wrong password or damaged file.");
    }

    write(new Uint8Array(plainBuf));
    chunkIndex++;
    if (isFinal) sawFinal = true;
    options.onProgress?.(offset / size);
  }

  if (!sawFinal) {
    throw new CryptoFormatError("Wrong password or damaged file.");
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  let binary: string;
  try {
    binary = atob(b64);
  } catch {
    throw new CryptoFormatError("The encrypted text is not valid Base64.");
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function wrapLines(text: string, width = 64): string {
  const lines: string[] = [];
  for (let i = 0; i < text.length; i += width) {
    lines.push(text.slice(i, i + width));
  }
  return lines.join("\n");
}

/** Encrypts UTF-8 text into a Base64 ASCII-armored TWENC v1 message. */
export async function encryptText(plaintext: string, password: string, options: EncryptOptions = {}): Promise<string> {
  if (plaintext.length > ENCRYPT_LIMITS.maxTextChars) {
    throw new CryptoFormatError(`Text exceeds the ${ENCRYPT_LIMITS.maxTextChars.toLocaleString("en-US")}-character limit.`);
  }
  const encrypted = await encryptBytes(utf8Encoder.encode(plaintext), password, options);
  const b64 = wrapLines(bytesToBase64(encrypted), 64);
  return `${ARMOR_BEGIN}\n${b64}\n${ARMOR_END}`;
}

/** Decrypts an ASCII-armored (or raw Base64) TWENC v1 message back to UTF-8 text. */
export async function decryptText(armored: string, password: string, options: DecryptOptions = {}): Promise<string> {
  const trimmed = armored.trim();
  if (!trimmed) throw new CryptoFormatError("Paste an encrypted message to decrypt.");
  if (trimmed.length > ENCRYPT_LIMITS.maxTextChars * 2) {
    throw new CryptoFormatError("Encrypted text exceeds the browser size limit.");
  }

  let body = trimmed;
  if (body.includes(ARMOR_BEGIN) || body.includes(ARMOR_END)) {
    const startIdx = body.indexOf(ARMOR_BEGIN);
    const endIdx = body.indexOf(ARMOR_END);
    if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
      throw new CryptoFormatError("Encrypted message envelope is incomplete.");
    }
    body = body.slice(startIdx + ARMOR_BEGIN.length, endIdx);
  }
  const cleanB64 = body.replace(/\s+/g, "");
  if (!cleanB64) throw new CryptoFormatError("Encrypted message contains no data.");

  const raw = base64ToBytes(cleanB64);
  const plainBytes = await decryptBytes(raw, password, options);
  try {
    return utf8Decoder.decode(plainBytes);
  } catch {
    throw new CryptoFormatError("Decrypted data is not valid UTF-8 text. If this was a binary file, use File mode.");
  }
}

/** Builds a clean decrypted filename by stripping a trailing `.twenc` extension when present. */
export function decryptedFilename(encryptedName: string): string {
  const clean = encryptedName.trim() || "decrypted-file";
  if (clean.toLowerCase().endsWith(".twenc") && clean.length > 6) {
    return clean.slice(0, -6);
  }
  return `${clean}.decrypted`;
}
