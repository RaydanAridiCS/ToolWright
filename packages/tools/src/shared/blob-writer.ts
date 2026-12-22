const MB = 1024 * 1024;

export interface BlobWriter {
  /** Copies `chunk`, so the caller may use its memory again. */
  write: (chunk: Uint8Array) => void;
  /** Moves everything written so far to the end of another writer, and is empty again. */
  moveTo: (target: BlobWriter) => void;
  append: (blob: Blob) => void;
  finish: (type: string) => Blob;
}

/**
 * Collects a big result in parts that go into a `Blob` as soon as they are full, so the page or worker never holds more
 * than one part of it. The browser keeps `Blob`s outside of the page's own memory.
 */
export function createBlobWriter(partBytes = 4 * MB): BlobWriter {
  let part: Uint8Array<ArrayBuffer> | null = null;
  let used = 0;
  let done: Blob[] = [];
  const flush = () => {
    if (part && used > 0) done.push(new Blob([part.subarray(0, used)]));
    used = 0;
  };
  return {
    write(chunk) {
      part ??= new Uint8Array(partBytes);
      for (let at = 0; at < chunk.length; ) {
        const fits = Math.min(chunk.length - at, part.length - used);
        part.set(chunk.subarray(at, at + fits), used);
        used += fits;
        at += fits;
        if (used === part.length) flush();
      }
    },
    append(blob) {
      flush();
      done.push(blob);
    },
    moveTo(target) {
      for (const blob of done) target.append(blob);
      if (part && used > 0) target.write(part.subarray(0, used));
      done = [];
      used = 0;
    },
    finish(type) {
      flush();
      const blob = new Blob(done, { type });
      done = [];
      return blob;
    },
  };
}
