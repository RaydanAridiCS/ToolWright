/**
 * The parts of a ZIP file that go around files which are stored as they are. The files themselves are never read here, so
 * a page can put a ZIP together from `Blob`s without loading them: header, file, header, file, list at the end.
 */

export interface StoredFile {
  /** File name with `/` between folders. */
  name: string;
  size: number;
  /** CRC-32 of the content, from `crc32` in `zip-files.ts`. */
  crc: number;
}

export interface StoredZipFrame {
  /** What goes before each file, in the same order. */
  headers: Uint8Array<ArrayBuffer>[];
  /** What goes after the last file. */
  end: Uint8Array<ArrayBuffer>;
}

const MAX_BYTES = 0xffffffff;
const MAX_FILES = 0xffff;
/** Bit 11 of the flags: the name is UTF-8. */
const UTF8_NAME = 0x0800;

export function storedZipFrame(files: readonly StoredFile[], date = new Date()): StoredZipFrame {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((Math.max(0, date.getFullYear() - 1980) & 0x7f) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const names = files.map((file) => new TextEncoder().encode(file.name));
  const listBytes = names.reduce((sum, name) => sum + 46 + name.length, 0);
  const total = files.reduce((sum, file, i) => sum + 30 + (names[i] as Uint8Array).length + file.size, 0) + listBytes + 22;
  if (total > MAX_BYTES || files.length > MAX_FILES) throw new Error("Together the files are too big for one ZIP. Download them one by one.");

  const headers: Uint8Array<ArrayBuffer>[] = [];
  const end = new Uint8Array(listBytes + 22);
  const list = new DataView(end.buffer);
  let listAt = 0;
  let fileAt = 0;
  files.forEach((file, i) => {
    const name = names[i] as Uint8Array;
    /** Version, flags, method (0, stored), time, date, checksum, both sizes and the name length. The same in both places. */
    const common = (view: DataView, at: number) => {
      view.setUint16(at, 20, true);
      view.setUint16(at + 2, UTF8_NAME, true);
      view.setUint16(at + 4, 0, true);
      view.setUint16(at + 6, time, true);
      view.setUint16(at + 8, day, true);
      view.setUint32(at + 10, file.crc, true);
      view.setUint32(at + 14, file.size, true);
      view.setUint32(at + 18, file.size, true);
      view.setUint16(at + 22, name.length, true);
    };
    const header = new Uint8Array(30 + name.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    common(view, 4);
    header.set(name, 30);
    headers.push(header);

    list.setUint32(listAt, 0x02014b50, true);
    list.setUint16(listAt + 4, 20, true);
    common(list, listAt + 6);
    list.setUint32(listAt + 42, fileAt, true);
    end.set(name, listAt + 46);
    listAt += 46 + name.length;
    fileAt += header.length + file.size;
  });
  list.setUint32(listAt, 0x06054b50, true);
  list.setUint16(listAt + 8, files.length, true);
  list.setUint16(listAt + 10, files.length, true);
  list.setUint32(listAt + 12, listBytes, true);
  list.setUint32(listAt + 16, fileAt, true);
  return { headers, end };
}
