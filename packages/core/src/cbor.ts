/**
 * A reader for CBOR (RFC 8949), the binary form Content Credentials are written in. Maps become plain objects with text
 * keys, byte strings stay bytes, and a date tag gives its text. It has limits, because the data comes from a file.
 */

export type CborValue = null | undefined | boolean | number | bigint | string | Uint8Array | CborValue[] | { [key: string]: CborValue };

const MAX_DEPTH = 40;
const MAX_ITEMS = 100_000;

export function decodeCbor(bytes: Uint8Array): CborValue {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder();
  let at = 0;
  let items = 0;

  const need = (n: number) => {
    if (n > bytes.length - at) throw new Error("The CBOR data ends too early.");
  };
  const argument = (info: number): number | bigint => {
    if (info < 24) return info;
    const size = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : info === 27 ? 8 : 0;
    if (!size) throw new Error("The CBOR data is not valid.");
    need(size);
    const start = at;
    at += size;
    if (size === 1) return view.getUint8(start);
    if (size === 2) return view.getUint16(start);
    if (size === 4) return view.getUint32(start);
    const big = view.getBigUint64(start);
    return big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : big;
  };
  const length = (info: number) => {
    const n = Number(argument(info));
    need(n); // every item takes at least one byte, so this also stops an invented length
    return n;
  };
  const BREAK = Symbol("break");

  const value = (depth: number): CborValue | typeof BREAK => {
    if (depth > MAX_DEPTH || ++items > MAX_ITEMS) throw new Error("The CBOR data is nested too deeply or too large.");
    need(1);
    const head = bytes[at++]!;
    const major = head >> 5;
    const info = head & 31;
    const open = info === 31;
    const read = (): CborValue => {
      const v = value(depth + 1);
      if (v === BREAK) throw new Error("The CBOR data is not valid.");
      return v as CborValue;
    };

    if (major === 0) return argument(info);
    if (major === 1) {
      const n = argument(info);
      return typeof n === "bigint" ? -1n - n : -1 - n;
    }
    if (major === 2 || major === 3) {
      let raw: Uint8Array;
      if (open) {
        const parts: Uint8Array[] = [];
        for (;;) {
          need(1);
          const next = bytes[at++]!;
          if (next === 0xff) break;
          if (next >> 5 !== major) throw new Error("The CBOR data is not valid.");
          const n = length(next & 31);
          parts.push(bytes.subarray(at, at + n));
          at += n;
        }
        raw = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
        let to = 0;
        for (const p of parts) {
          raw.set(p, to);
          to += p.length;
        }
      } else {
        const n = length(info);
        raw = bytes.subarray(at, at + n);
        at += n;
      }
      return major === 2 ? raw : text.decode(raw);
    }
    if (major === 4) {
      const out: CborValue[] = [];
      const n = open ? Infinity : length(info);
      while (out.length < n) {
        const v = value(depth + 1);
        if (v === BREAK) {
          if (open) break;
          throw new Error("The CBOR data is not valid.");
        }
        out.push(v as CborValue);
      }
      return out;
    }
    if (major === 5) {
      // No prototype, so a key such as "__proto__" is only a key.
      const out = Object.create(null) as Record<string, CborValue>;
      const n = open ? Infinity : length(info);
      for (let i = 0; i < n; i++) {
        const k = value(depth + 1);
        if (k === BREAK) {
          if (open) break;
          throw new Error("The CBOR data is not valid.");
        }
        out[typeof k === "string" ? k : k instanceof Uint8Array ? "(bytes)" : String(k)] = read();
      }
      return out;
    }
    if (major === 6) {
      argument(info); // the tag number: the value inside is what counts here
      return read();
    }
    if (open) return BREAK;
    if (info === 20 || info === 21) return info === 21;
    if (info === 22) return null;
    if (info === 25 || info === 26 || info === 27) {
      const size = info === 25 ? 2 : info === 26 ? 4 : 8;
      need(size);
      const start = at;
      at += size;
      if (size === 4) return view.getFloat32(start);
      if (size === 8) return view.getFloat64(start);
      const half = view.getUint16(start);
      const exponent = (half >> 10) & 31;
      const fraction = half & 1023;
      const size2 = exponent === 0 ? fraction * 2 ** -24 : exponent === 31 ? (fraction ? NaN : Infinity) : (1 + fraction / 1024) * 2 ** (exponent - 15);
      return half >> 15 ? -size2 : size2;
    }
    if (info === 24) argument(info);
    return undefined;
  };

  const out = value(0);
  if (out === BREAK) throw new Error("The CBOR data is not valid.");
  return out as CborValue;
}
