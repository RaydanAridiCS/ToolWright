/**
 * Opening and saving a big PDF without holding it several times in memory. pdf-lib copies every picture and font when it
 * opens a file, again for each new document, and once more into one array for the finished file. With `shareBytes` and
 * `preparePdf` the file is held once, and the finished file leaves in pieces.
 */
import { PDFStream, PDFStreamWriter, type PDFDocument, type PDFObject, type PDFRef } from "pdf-lib";

/**
 * A file's bytes that hand out views in place of copies. pdf-lib cuts the parts out of a file with `slice`.
 *
 * Two rules come with it: never write into a part, and never transfer a part's `buffer`, which is the whole file.
 */
export class SharedBytes extends Uint8Array<ArrayBuffer> {
  override slice(start?: number, end?: number): SharedBytes {
    return this.subarray(start, end) as SharedBytes;
  }
}

/** The same memory, not a copy. */
export const shareBytes = (bytes: Uint8Array): SharedBytes => new SharedBytes(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength);

/** A finished document, ready to be written. */
export interface PreparedPdf {
  /** The exact size of the file in bytes. */
  size: number;
  /**
   * Hands over the file from start to end. The memory of a piece is used again for the next one, so `take` has to copy it
   * before it returns, as a new `Blob` does.
   */
  write(take: (piece: Uint8Array) => void): void;
}

const PIECE_BYTES = 4 * 1024 * 1024;

interface Writable {
  sizeInBytes(): number;
  copyBytesInto(buffer: Uint8Array, offset: number): number;
}

/** What pdf-lib's own writer works out before it writes. The method is protected in its types. */
interface WriterPlan {
  computeBufferSize(): Promise<{ size: number; header: Writable; indirectObjects: [PDFRef, PDFObject][]; trailer: Writable }>;
}

/** Gives the same bytes as `doc.save({ useObjectStreams: true })`. For documents whose form was not opened with `getForm`. */
export async function preparePdf(doc: PDFDocument, pieceBytes = PIECE_BYTES): Promise<PreparedPdf> {
  await doc.flush();
  const writer = PDFStreamWriter.forContext(doc.context, Infinity) as unknown as WriterPlan;
  const { size, header, indirectObjects, trailer } = await writer.computeBufferSize();

  const write = (take: (piece: Uint8Array) => void) => {
    const room = new Uint8Array(Math.min(pieceBytes, size));
    let used = 0;
    const flush = () => {
      if (used > 0) take(room.subarray(0, used));
      used = 0;
    };
    const put = (length: number, copyInto: (buffer: Uint8Array, offset: number) => void) => {
      if (used + length > room.length) flush();
      if (length > room.length) {
        const own = new Uint8Array(length);
        copyInto(own, 0);
        take(own);
        return;
      }
      copyInto(room, used);
      used += length;
    };
    const object = (value: Writable) => put(value.sizeInBytes(), (buffer, offset) => value.copyBytesInto(buffer, offset));
    const text = (value: string) =>
      put(value.length, (buffer, offset) => {
        for (let i = 0; i < value.length; i++) buffer[offset + i] = value.charCodeAt(i);
      });
    const contents = (bytes: Uint8Array) => {
      if (bytes.length <= room.length) return put(bytes.length, (buffer, offset) => buffer.set(bytes, offset));
      flush();
      for (let at = 0; at < bytes.length; at += room.length) take(bytes.subarray(at, at + room.length));
    };

    object(header);
    text("\n\n");
    for (const [ref, value] of indirectObjects) {
      text(`${ref.objectNumber} ${ref.generationNumber} obj\n`);
      if (value instanceof PDFStream) {
        value.updateDict();
        object(value.dict);
        text("\nstream\n");
        contents(value.getContents());
        text("\nendstream");
      } else object(value);
      text("\nendobj\n\n");
    }
    object(trailer);
    flush();
  };
  return { size, write };
}

/** The whole file in one array, for when it is small enough or needed at once. */
export function pdfToBytes(pdf: PreparedPdf): Uint8Array {
  const out = new Uint8Array(pdf.size);
  let at = 0;
  pdf.write((piece) => {
    out.set(piece, at);
    at += piece.length;
  });
  return out;
}
