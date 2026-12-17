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

// ---------------------------------------------------------------------------------------------------------------
// Manifests that say something, and the other labels a picture can carry. Every name in them is invented.

const utf8 = (s: string) => Array.from(new TextEncoder().encode(s));

/** CBOR (RFC 8949) for the few kinds of value a manifest needs. `Tagged` writes a tag, such as 0 for a date. */
export class Tagged {
  constructor(
    readonly tag: number,
    readonly value: unknown,
  ) {}
}
export function cbor(value: unknown): number[] {
  const head = (major: number, n: number) => (n < 24 ? [(major << 5) | n] : n < 256 ? [(major << 5) | 24, n] : n < 65536 ? [(major << 5) | 25, ...be16(n)] : [(major << 5) | 26, ...be32(n)]);
  if (value === null) return [0xf6];
  if (typeof value === "boolean") return [value ? 0xf5 : 0xf4];
  if (typeof value === "number") return value < 0 ? head(1, -1 - value) : head(0, value);
  if (typeof value === "string") return [...head(3, utf8(value).length), ...utf8(value)];
  if (value instanceof Uint8Array) return [...head(2, value.length), ...value];
  if (value instanceof Tagged) return [...head(6, value.tag), ...cbor(value.value)];
  if (Array.isArray(value)) return [...head(4, value.length), ...value.flatMap(cbor)];
  const entries = Object.entries(value as object).filter(([, v]) => v !== undefined);
  return [...head(5, entries.length), ...entries.flatMap(([k, v]) => [...cbor(k), ...cbor(v)])];
}

/** One manifest with a claim and the given assertions, as label and value. */
export function manifest(assertions: Record<string, unknown>, tool: unknown = { name: "Example Studio", version: "2.0" }, id = "urn:c2pa:F9168C5E-CEB2-4FAA-B6BF-329BF39FA1E4"): number[] {
  const claim = { instanceID: "xmp:iid:example", claim_generator_info: tool, signature: "self#jumbf=c2pa.signature", created_assertions: Object.keys(assertions).map((l) => ({ url: `self#jumbf=c2pa.assertions/${l}`, hash: new Uint8Array(32) })) };
  return superbox(
    "c2ma",
    id,
    superbox("c2as", "c2pa.assertions", ...Object.entries(assertions).map(([label, value]) => superbox("cbor", label, box("cbor", cbor(value))))),
    superbox("c2cl", "c2pa.claim.v2", box("cbor", cbor(claim))),
    superbox("c2cs", "c2pa.signature", box("cbor", cbor(new Uint8Array(16)))),
  );
}

export const store = (...manifests: number[][]): number[] => superbox("c2pa", "c2pa", ...manifests);

export const IPTC_SOURCE = "http://cv.iptc.org/newscodes/digitalsourcetype/";

/** A picture made by an image generator, the way the specification's own example shows it. */
export const generatedStore = () =>
  store(manifest({ "c2pa.actions.v2": { actions: [{ action: "c2pa.created", when: new Tagged(0, "2026-12-01T10:00:00Z"), softwareAgent: { name: "Example Image Model", version: "3" }, digitalSourceType: `${IPTC_SOURCE}trainedAlgorithmicMedia` }] } }));

export const xmpPacket = (fields: string, attributes = "") =>
  `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"${attributes}>${fields}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

export const jpegXmp = (packet: string) => jpegSegment(0xe1, [...ascii("http://ns.adobe.com/xap/1.0/\0"), ...utf8(packet)]);
export const pngText = (key: string, value: string) => pngChunk("tEXt", [...ascii(key), 0, ...ascii(value)]);
export const pngXmp = (packet: string) => pngChunk("iTXt", [...ascii("XML:com.adobe.xmp"), 0, 0, 0, 0, 0, ...utf8(packet)]);
export const webpXmp = (packet: string) => riffChunk("XMP ", utf8(packet));

/** A small EXIF block (big-endian) with a software field and a user comment. */
export function exifBlock({ software, comment }: { software?: string; comment?: string }): number[] {
  const soft = software ? [...utf8(software), 0] : [];
  const note = comment ? [...ascii("UNICODE\0"), ...Array.from(comment, (c) => be16(c.charCodeAt(0))).flat()] : [];
  const entry = (id: number, type: number, count: number, value: number[]) => [...be16(id), ...be16(type), ...be32(count), ...value];
  const inline = (data: number[], at: number) => (data.length <= 4 ? [...data, 0, 0, 0, 0].slice(0, 4) : be32(at));
  const entries = (software ? 1 : 0) + (comment ? 1 : 0);
  const main = 8 + 2 + entries * 12 + 4;
  const sub = main + soft.length;
  return [
    ...ascii("MM"), 0, 42, ...be32(8),
    ...be16(entries),
    ...(software ? entry(0x0131, 2, soft.length, inline(soft, main)) : []),
    ...(comment ? entry(0x8769, 4, 1, be32(sub)) : []),
    0, 0, 0, 0,
    ...soft,
    ...(comment ? [...be16(1), ...entry(0x9286, 7, note.length, inline(note, sub + 18)), 0, 0, 0, 0, ...note] : []),
  ];
}
export const jpegExif = (block: number[]) => jpegSegment(0xe1, [...ascii("Exif\0\0"), ...block]);
