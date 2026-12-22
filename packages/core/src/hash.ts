/** Hashing and checksums. SHA family and HMAC use Web Crypto; MD5 and CRC32 are implemented here. */

import { crc32 as crc32Bytes } from "./crc32";
import { bytesToBase64, utf8ToBytes } from "./encoding";

export type ShaAlgorithm = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

export const SHA_ALGORITHMS: readonly ShaAlgorithm[] = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Web Crypto wants a plain ArrayBuffer-backed view.
const asBuffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;

export async function sha(algorithm: ShaAlgorithm, data: Uint8Array | string): Promise<Uint8Array> {
  const bytes = typeof data === "string" ? utf8ToBytes(data) : data;
  // The browser copies the bytes itself, so a second copy here would only cost memory.
  return new Uint8Array(await crypto.subtle.digest(algorithm, bytes as Uint8Array<ArrayBuffer>));
}

export async function hmac(algorithm: ShaAlgorithm, key: string, data: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey("raw", asBuffer(utf8ToBytes(key)), { name: "HMAC", hash: algorithm }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, asBuffer(utf8ToBytes(data))));
}

const MD5_K = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32));

const rotate = (x: number, by: number) => (x << by) | (x >>> (32 - by));

/** Works the blocks of 64 bytes from `start` up to `end` into `state`. */
function md5Blocks(state: Int32Array, data: Uint8Array, start: number, end: number) {
  const m = new Int32Array(16);
  const k = MD5_K;
  let a = state[0]!;
  let b = state[1]!;
  let c = state[2]!;
  let d = state[3]!;
  for (let at = start; at < end; at += 64) {
    for (let i = 0, p = at; i < 16; i++, p += 4) m[i] = data[p]! | (data[p + 1]! << 8) | (data[p + 2]! << 16) | (data[p + 3]! << 24);
    const [a0, b0, c0, d0] = [a, b, c, d];
    for (let i = 0; i < 16; i += 4) {
      a = (b + rotate((a + ((b & c) | (~b & d)) + m[i]! + k[i]!) | 0, 7)) | 0;
      d = (a + rotate((d + ((a & b) | (~a & c)) + m[i + 1]! + k[i + 1]!) | 0, 12)) | 0;
      c = (d + rotate((c + ((d & a) | (~d & b)) + m[i + 2]! + k[i + 2]!) | 0, 17)) | 0;
      b = (c + rotate((b + ((c & d) | (~c & a)) + m[i + 3]! + k[i + 3]!) | 0, 22)) | 0;
    }
    for (let i = 16; i < 32; i += 4) {
      a = (b + rotate((a + ((d & b) | (~d & c)) + m[(5 * i + 1) & 15]! + k[i]!) | 0, 5)) | 0;
      d = (a + rotate((d + ((c & a) | (~c & b)) + m[(5 * i + 6) & 15]! + k[i + 1]!) | 0, 9)) | 0;
      c = (d + rotate((c + ((b & d) | (~b & a)) + m[(5 * i + 11) & 15]! + k[i + 2]!) | 0, 14)) | 0;
      b = (c + rotate((b + ((a & c) | (~a & d)) + m[(5 * i) & 15]! + k[i + 3]!) | 0, 20)) | 0;
    }
    for (let i = 32; i < 48; i += 4) {
      a = (b + rotate((a + (b ^ c ^ d) + m[(3 * i + 5) & 15]! + k[i]!) | 0, 4)) | 0;
      d = (a + rotate((d + (a ^ b ^ c) + m[(3 * i + 8) & 15]! + k[i + 1]!) | 0, 11)) | 0;
      c = (d + rotate((c + (d ^ a ^ b) + m[(3 * i + 11) & 15]! + k[i + 2]!) | 0, 16)) | 0;
      b = (c + rotate((b + (c ^ d ^ a) + m[(3 * i + 14) & 15]! + k[i + 3]!) | 0, 23)) | 0;
    }
    for (let i = 48; i < 64; i += 4) {
      a = (b + rotate((a + (c ^ (b | ~d)) + m[(7 * i) & 15]! + k[i]!) | 0, 6)) | 0;
      d = (a + rotate((d + (b ^ (a | ~c)) + m[(7 * i + 7) & 15]! + k[i + 1]!) | 0, 10)) | 0;
      c = (d + rotate((c + (a ^ (d | ~b)) + m[(7 * i + 14) & 15]! + k[i + 2]!) | 0, 15)) | 0;
      b = (c + rotate((b + (d ^ (c | ~a)) + m[(7 * i + 5) & 15]! + k[i + 3]!) | 0, 21)) | 0;
    }
    a = (a + a0) | 0;
    b = (b + b0) | 0;
    c = (c + c0) | 0;
    d = (d + d0) | 0;
  }
  state.set([a, b, c, d]);
}

/** MD5 of data that comes in parts. MD5 is broken for security; use it only for checksums. */
export function createMd5(): { update: (part: Uint8Array) => void; digest: () => Uint8Array } {
  const state = Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
  // What did not fill a block yet. The second block is for the padding.
  const rest = new Uint8Array(128);
  let kept = 0;
  let length = 0;
  return {
    update(part) {
      length += part.length;
      let at = 0;
      if (kept > 0) {
        at = Math.min(64 - kept, part.length);
        rest.set(part.subarray(0, at), kept);
        kept += at;
        if (kept < 64) return;
        md5Blocks(state, rest, 0, 64);
      }
      const end = part.length - ((part.length - at) % 64);
      md5Blocks(state, part, at, end);
      rest.set(part.subarray(end));
      kept = part.length - end;
    },
    digest() {
      const padded = kept < 56 ? 64 : 128;
      rest.fill(0, kept);
      rest[kept] = 0x80;
      const view = new DataView(rest.buffer);
      view.setUint32(padded - 8, (length * 8) >>> 0, true);
      view.setUint32(padded - 4, Math.floor((length * 8) / 2 ** 32), true);
      md5Blocks(state, rest, 0, padded);
      const out = new Uint8Array(16);
      state.forEach((word, i) => new DataView(out.buffer).setInt32(i * 4, word, true));
      return out;
    },
  };
}

/** MD5 digest as raw bytes. MD5 is broken for security; use it only for checksums. */
export function md5Bytes(data: Uint8Array): Uint8Array {
  const md5 = createMd5();
  md5.update(data);
  return md5.digest();
}

export function md5(data: Uint8Array | string): string {
  return toHex(md5Bytes(typeof data === "string" ? utf8ToBytes(data) : data));
}

/** CRC-32 (IEEE) as an unsigned integer. For data in parts, give the result of the parts so far as `before`. */
export function crc32(data: Uint8Array | string, before = 0): number {
  return crc32Bytes(typeof data === "string" ? utf8ToBytes(data) : data, before);
}

/** Adler-32 checksum as an unsigned integer. */
export function adler32(data: Uint8Array | string): number {
  const bytes = typeof data === "string" ? utf8ToBytes(data) : data;
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

export interface HashResult {
  algorithm: string;
  hex: string;
  base64: string;
}

/**
 * Every supported digest of the same data. MD5 and CRC-32 take it in parts, so they can run while a file is read. The SHA
 * family needs the whole data at the end, because Web Crypto cannot take it in parts.
 */
export function startHashes(): { update: (part: Uint8Array) => void; finish: (whole: Uint8Array, onDigest?: (done: number) => void) => Promise<HashResult[]> } {
  const md5Sum = createMd5();
  let crc = 0;
  return {
    update(part) {
      md5Sum.update(part);
      crc = crc32(part, crc);
    },
    async finish(whole, onDigest) {
      const result = (algorithm: string, digest: Uint8Array): HashResult => ({ algorithm, hex: toHex(digest), base64: bytesToBase64(digest) });
      const results = [result("MD5", md5Sum.digest())];
      for (const algorithm of SHA_ALGORITHMS) {
        results.push(result(algorithm, await sha(algorithm, whole)));
        onDigest?.(results.length - 1);
      }
      return [...results, { algorithm: "CRC-32", hex: crc.toString(16).padStart(8, "0"), base64: "" }];
    },
  };
}

/** Compute every supported digest for the same input. */
export async function hashAll(data: Uint8Array | string): Promise<HashResult[]> {
  const bytes = typeof data === "string" ? utf8ToBytes(data) : data;
  const hashes = startHashes();
  hashes.update(bytes);
  return hashes.finish(bytes);
}
