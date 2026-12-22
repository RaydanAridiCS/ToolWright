/**
 * The parts of a ZIP file that go around its files. The files themselves are never read here, so a page can put a ZIP
 * together from `Blob`s without loading them: header, file, header, file, list at the end.
 */

export interface FramedFile {
  /** File name with `/` between folders. */
  name: string;
  size: number;
  /** CRC-32 of the content, from `crc32.ts`. */
  crc: number;
  /** Only for a file that is compressed (deflate): the size it has in the archive. */
  packedSize?: number;
}

export interface ZipFrame {
  /** Returns what goes before the content of this file. Call it once for each file, in the order of the archive. */
  add: (file: FramedFile) => Uint8Array<ArrayBuffer>;
  /** Returns what goes after the last file. */
  end: () => Uint8Array<ArrayBuffer>;
}

const MAX_BYTES = 0xffffffff;
const MAX_FILES = 0xffff;
/** Bit 11 of the flags: the name is UTF-8. */
const UTF8_NAME = 0x0800;

export function openZipFrame(date = new Date()): ZipFrame {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((Math.max(0, date.getFullYear() - 1980) & 0x7f) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const encoder = new TextEncoder();
  const list: Uint8Array<ArrayBuffer>[] = [];
  let listBytes = 0;
  /** Where the next header goes in the archive. */
  let fileAt = 0;

  return {
    add({ name: given, size, crc, packedSize }) {
      const name = encoder.encode(given);
      const stored = packedSize ?? size;
      const after = fileAt + 30 + name.length + stored;
      if (after + listBytes + 46 + name.length + 22 > MAX_BYTES || list.length >= MAX_FILES) throw new Error("Together the files are too big for one ZIP. Download them one by one.");
      /** Version, flags, method, time, date, checksum, both sizes and the name length. The same in both places. */
      const common = (view: DataView, at: number) => {
        view.setUint16(at, 20, true);
        view.setUint16(at + 2, UTF8_NAME, true);
        view.setUint16(at + 4, packedSize === undefined ? 0 : 8, true);
        view.setUint16(at + 6, time, true);
        view.setUint16(at + 8, day, true);
        view.setUint32(at + 10, crc, true);
        view.setUint32(at + 14, stored, true);
        view.setUint32(at + 18, size, true);
        view.setUint16(at + 22, name.length, true);
      };
      const header = new Uint8Array(30 + name.length);
      const headerView = new DataView(header.buffer);
      headerView.setUint32(0, 0x04034b50, true);
      common(headerView, 4);
      header.set(name, 30);

      const listed = new Uint8Array(46 + name.length);
      const listedView = new DataView(listed.buffer);
      listedView.setUint32(0, 0x02014b50, true);
      listedView.setUint16(4, 20, true);
      common(listedView, 6);
      listedView.setUint32(42, fileAt, true);
      listed.set(name, 46);
      list.push(listed);
      listBytes += listed.length;
      fileAt = after;
      return header;
    },
    end() {
      const end = new Uint8Array(listBytes + 22);
      let at = 0;
      for (const listed of list) {
        end.set(listed, at);
        at += listed.length;
      }
      const view = new DataView(end.buffer);
      view.setUint32(at, 0x06054b50, true);
      view.setUint16(at + 8, list.length, true);
      view.setUint16(at + 10, list.length, true);
      view.setUint32(at + 12, listBytes, true);
      view.setUint32(at + 16, fileAt, true);
      return end;
    },
  };
}
