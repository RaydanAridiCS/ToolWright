/**
 * Builds small images that carry Content Credentials (C2PA), so the tests need no real photos.
 * The boxes follow the C2PA technical specification 2.4: section 11.1.4 (manifest store) and appendix A.3 (embedding).
 * The signature box holds invented bytes: nothing here could pass a signature check.
 */

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n: number) => [(n >>> 8) & 255, n & 255];

/** A box: length, four-letter type, content. */
export const box = (type: string, content: number[]): number[] => [...be32(content.length + 8), ...ascii(type), ...content];

/** A JUMBF superbox: a description box (type and label) followed by its content boxes. */
export const superbox = (type: string, label: string, ...content: number[][]): number[] =>
  box("jumb", [...box("jumd", [...ascii(type), 0x00, 0x11, 0x00, 0x10, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71, 0x03, ...ascii(label), 0]), ...content.flat()]);

/** A manifest store with one manifest of `size` filler bytes. */
export function plainStore(size = 32): number[] {
  return superbox("c2pa", "c2pa", superbox("c2ma", "urn:c2pa:F9168C5E-CEB2-4FAA-B6BF-329BF39FA1E4", box("free", new Array<number>(size).fill(0x5a))));
}

const SCAN = [0xff, 0xda, 0x00, 0x04, 0x01, 0x00, 0x12, 0x34, 0x56, 0xff, 0xd9];
const jpegSegment = (marker: number, payload: number[]) => [0xff, marker, ...be16(payload.length + 2), ...payload];

/** Cuts a box into APP11 segments the way JPEG XT does: every part repeats the box's length and type. */
export function app11Segments(store: number[], instance = 1, partSize = 65_000): number[][] {
  const head = store.slice(0, 8);
  const segments: number[][] = [];
  for (let at = 8, n = 1; at < store.length; at += partSize, n++) {
    segments.push(jpegSegment(0xeb, [...ascii("JP"), ...be16(instance), ...be32(n), ...head, ...store.slice(at, at + partSize)]));
  }
  return segments;
}

/** A JPEG with the given segments between JFIF and the picture data. The picture data is invented. */
export function jpegWith(...segments: number[][]): Uint8Array {
  return Uint8Array.from([0xff, 0xd8, ...jpegSegment(0xe0, [...ascii("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]), ...segments.flat(), ...jpegSegment(0xdb, new Array<number>(65).fill(1)), ...SCAN]);
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: number[]) => (bytes.reduce((c, b) => (CRC[(c ^ b) & 255] as number) ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
export const pngChunk = (type: string, data: number[] = []) => [...be32(data.length), ...ascii(type), ...data, ...be32(crc32([...ascii(type), ...data]))];

/** A real 1 x 1 PNG with the given chunks before the picture data. */
export function pngWith(...chunks: number[][]): Uint8Array {
  return Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...pngChunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
    ...chunks.flat(),
    ...pngChunk("IDAT", [0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0xf0, 0x1f, 0x00, 0x05, 0x00, 0x01, 0xff]),
    ...pngChunk("IEND"),
  ]);
}

export const riffChunk = (type: string, data: number[]) => [...ascii(type), ...be32(data.length).reverse(), ...data, ...(data.length % 2 ? [0] : [])];

/** A WebP container with the given chunks after the (invented) picture data. */
export function webpWith(...chunks: number[][]): Uint8Array {
  const body = [...ascii("WEBP"), ...riffChunk("VP8X", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...riffChunk("VP8 ", [1, 2, 3, 4, 5]), ...chunks.flat()];
  return Uint8Array.from([...ascii("RIFF"), ...be32(body.length).reverse(), ...body]);
}
