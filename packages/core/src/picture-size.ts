/** The size of a picture, from the start of its file. Nothing is decoded, so a picture that is too big costs no memory. */

import { detectImageKind } from "./image-meta";

export interface JpegInfo {
  width: number;
  height: number;
  components: number;
  progressive: boolean;
}

/** Reads the start-of-frame marker. Returns `null` when the bytes are not a JPEG with a readable header. */
export function readJpegInfo(data: Uint8Array): JpegInfo | null {
  const at = (i: number) => data[i] ?? 0;
  if (data.length < 4 || at(0) !== 0xff || at(1) !== 0xd8) return null;
  let i = 2;
  while (i + 4 <= data.length) {
    if (at(i) !== 0xff) {
      i++;
      continue;
    }
    const marker = at(i + 1);
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = (at(i + 2) << 8) | at(i + 3);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (i + 10 > data.length) return null;
      return { height: (at(i + 5) << 8) | at(i + 6), width: (at(i + 7) << 8) | at(i + 8), components: at(i + 9), progressive: marker === 0xc2 };
    }
    i += 2 + length;
  }
  return null;
}

/**
 * Width and height in pixels, before any turning by the EXIF orientation. `head` is the start of the file. Returns `null`
 * for a format it does not know, and when the size comes later in the file: a JPEG can start with a long colour profile.
 */
export function pictureSize(head: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const known = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : null);
  const ascii = (at: number) => String.fromCharCode(...head.subarray(at, at + 4));
  switch (detectImageKind(head)) {
    case "jpeg": {
      const info = readJpegInfo(head);
      return info && known(info.width, info.height);
    }
    case "png":
      return head.length >= 24 && ascii(12) === "IHDR" ? known(view.getUint32(16), view.getUint32(20)) : null;
    case "gif":
      return head.length >= 10 ? known(view.getUint16(6, true), view.getUint16(8, true)) : null;
    case "bmp": {
      if (head.length < 26) return null;
      const oldHeader = view.getUint32(14, true) === 12;
      // A negative height means that the rows go from top to bottom.
      return oldHeader ? known(view.getUint16(18, true), view.getUint16(20, true)) : known(view.getInt32(18, true), Math.abs(view.getInt32(22, true)));
    }
    case "webp": {
      if (head.length < 30) return null;
      const kind = ascii(12);
      const uint24 = (at: number) => view.getUint16(at, true) | (head[at + 2]! << 16);
      if (kind === "VP8X") return known(uint24(24) + 1, uint24(27) + 1);
      if (kind === "VP8 ") return known(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
      if (kind === "VP8L") {
        const bits = view.getUint32(21, true);
        return known((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
      }
      return null;
    }
    default:
      return null;
  }
}
