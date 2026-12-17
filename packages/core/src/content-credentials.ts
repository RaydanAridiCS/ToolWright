/**
 * Finding Content Credentials (C2PA) in an image. They are one block of JUMBF boxes, the "manifest store", and the
 * C2PA technical specification 2.4 (https://spec.c2pa.org, appendix A.3, read 2026-12-17) says where it sits:
 *   A.3.1  JPEG: in one or more consecutive APP11 segments, cut up as JPEG XT boxes
 *   A.3.2  PNG: in a chunk of type "caBX"
 *   A.3.7  WebP and other RIFF files: in a chunk with the identifier "C2PA"
 * This only locates the block. It does not check the signature inside it.
 */

/** How the block is named in the list of what was found in a file. */
export const CONTENT_CREDENTIALS = "Content Credentials (origin and edit history)";

export const PNG_C2PA_CHUNK = "caBX";
export const WEBP_C2PA_CHUNK = "C2PA";

/** JUMBF type of a manifest store: 63327061-0011-0010-8000-00AA00389B71 (specification 2.4, section 11.1.4.2). */
const STORE_TYPE = [0x63, 0x32, 0x70, 0x61, 0x00, 0x11, 0x00, 0x10, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71];

const tag = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));

/** True when the bytes start with a JUMBF superbox whose description says it is a C2PA manifest store. */
export function isManifestStore(box: Uint8Array): boolean {
  // 4 bytes length, "jumb", 4 bytes length, "jumd", 16 bytes type.
  if (box.length < 32 || tag(box, 4) !== "jumb" || tag(box, 12) !== "jumd") return false;
  return STORE_TYPE.every((byte, i) => box[16 + i] === byte);
}

export interface JpegBoxPart {
  /** Parts of one box share this number. */
  instance: number;
  sequence: number;
  /** The box from its length field on. Every part repeats the 8 bytes of length and type. */
  box: Uint8Array;
}

/** Reads the payload of an APP11 segment as part of a JPEG XT box, or null when it is something else. */
export function readJpegBoxPart(payload: Uint8Array): JpegBoxPart | null {
  if (payload.length < 16 || payload[0] !== 0x4a || payload[1] !== 0x50) return null; // "JP"
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  return { instance: view.getUint16(2), sequence: view.getUint32(4), box: payload.subarray(8) };
}
