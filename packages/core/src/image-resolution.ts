/**
 * Writes the print resolution (dots per inch) into a PNG or JPEG file, and reads it back. Browsers save pictures
 * without one, and a print shop then guesses how large the picture should be. The pixels are not touched.
 */
import { crc32 } from "./hash";

const METRES_PER_INCH = 0.0254;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const isPng = (bytes: Uint8Array) => PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);
const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8;
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const text = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));

/** The JFIF part stands right after the start of the file, when there is one. */
const hasJfif = (bytes: Uint8Array) => bytes.length >= 20 && bytes[2] === 0xff && bytes[3] === 0xe0 && text(bytes, 6, 5) === "JFIF\0";

function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Offset and length of every chunk of a PNG, up to its end. */
function* pngChunks(bytes: Uint8Array): Generator<{ at: number; total: number; type: string }> {
  const view = viewOf(bytes);
  for (let at = 8; at + 12 <= bytes.length; ) {
    const total = 12 + view.getUint32(at);
    if (at + total > bytes.length) return;
    yield { at, total, type: text(bytes, at + 4, 4) };
    at += total;
  }
}

export function setResolution(bytes: Uint8Array, dpi: number): Uint8Array {
  if (!(dpi >= 1 && dpi <= 65_535)) throw new RangeError("The resolution must be between 1 and 65,535 dpi.");
  if (isJpeg(bytes)) {
    if (hasJfif(bytes)) {
      const out = bytes.slice();
      out[13] = 1; // dots per inch
      viewOf(out).setUint16(14, Math.round(dpi));
      viewOf(out).setUint16(16, Math.round(dpi));
      return out;
    }
    const segment = new Uint8Array([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
    viewOf(segment).setUint16(12, Math.round(dpi));
    viewOf(segment).setUint16(14, Math.round(dpi));
    return join(bytes.subarray(0, 2), segment, bytes.subarray(2));
  }
  if (isPng(bytes)) {
    const chunk = new Uint8Array(21);
    const view = viewOf(chunk);
    view.setUint32(0, 9);
    chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
    const perMetre = Math.round(dpi / METRES_PER_INCH);
    view.setUint32(8, perMetre);
    view.setUint32(12, perMetre);
    chunk[16] = 1; // per metre
    view.setUint32(17, crc32(chunk.subarray(4, 17)));
    const parts: Uint8Array[] = [bytes.subarray(0, 8)];
    for (const { at, total, type } of pngChunks(bytes)) {
      if (type !== "pHYs") parts.push(bytes.subarray(at, at + total));
      if (type === "IHDR") parts.push(chunk);
    }
    return join(...parts);
  }
  throw new Error("The resolution can be written into a PNG or JPEG file only.");
}

/** Dots per inch, or null when the file does not say. */
export function readResolution(bytes: Uint8Array): number | null {
  if (isJpeg(bytes) && hasJfif(bytes)) {
    const value = viewOf(bytes).getUint16(14);
    if (bytes[13] === 1) return value;
    return bytes[13] === 2 ? Math.round(value * 2.54) : null;
  }
  if (isPng(bytes)) {
    for (const { at, type } of pngChunks(bytes)) if (type === "pHYs" && bytes[at + 16] === 1) return Math.round(viewOf(bytes).getUint32(at + 8) * METRES_PER_INCH);
  }
  return null;
}
