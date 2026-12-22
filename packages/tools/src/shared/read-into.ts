import type { ReadRange } from "@toolwright/core/zip-files";

/** Read into again and again, because new memory for every part of a big file adds up to a second copy of it. */
const READ_BYTES = 4 * 1024 * 1024;

/**
 * Fills `bytes` with a file, part by part. `file.arrayBuffer()` is shorter, but needs memory for the file twice while it
 * reads. If `signal` stops the reading, `bytes` cannot be used any more.
 */
export async function readInto<T extends Uint8Array<ArrayBuffer>>(file: Blob, bytes: T, { onRead, signal }: { onRead?: (done: number) => void; signal?: AbortSignal } = {}): Promise<T> {
  let at = 0;
  onRead?.(0);
  const { next, cancel } = openReader(file.stream());
  for (;;) {
    const part = await next();
    if (signal?.aborted) {
      void cancel().catch(() => undefined);
      letGo(bytes);
      signal.throwIfAborted();
    }
    if (!part) return bytes;
    bytes.set(part, at);
    at += part.length;
    onRead?.(at);
  }
}

/** Reads a file from start to end. `take` gets part after part, and the memory of a part is used again for the next one. */
export async function readParts(file: Blob, take: (part: Uint8Array, done: number) => void): Promise<void> {
  const { next } = openReader(file.stream());
  let done = 0;
  for (let part = await next(); part; part = await next()) {
    done += part.length;
    take(part, done);
  }
}

/**
 * Reads the ranges that are asked for, and some more each time, because thousands of tiny reads that follow each other are
 * slow. The next call may drop the memory of a range.
 */
export function readRanges(file: Blob): ReadRange {
  let block = new Uint8Array(0);
  let from = 0;
  return async (start, end) => {
    if (start < from || end > from + block.length) {
      block = new Uint8Array(await file.slice(start, Math.max(end, start + READ_BYTES)).arrayBuffer());
      from = start;
    }
    return block.subarray(start - from, end - from);
  };
}

function openReader(stream: ReadableStream<Uint8Array<ArrayBuffer>>): { next: () => Promise<Uint8Array | null>; cancel: () => Promise<void> } {
  let reader: ReadableStreamBYOBReader;
  try {
    reader = stream.getReader({ mode: "byob" });
  } catch {
    // A browser that cannot read into given memory.
    const plain = stream.getReader();
    return { next: async () => (await plain.read()).value ?? null, cancel: () => plain.cancel() };
  }
  let memory = new ArrayBuffer(READ_BYTES);
  return {
    next: async () => {
      const { done, value } = await reader.read(new Uint8Array(memory));
      if (done) return null;
      memory = value.buffer;
      return value;
    },
    cancel: () => reader.cancel(),
  };
}

/** Gives memory back at once. Otherwise the browser keeps it until its next clean-up, which can be long after a job. */
export function letGo(bytes: Uint8Array<ArrayBuffer>) {
  const buffer = bytes.buffer as ArrayBuffer & { transfer?: (length: number) => ArrayBuffer };
  buffer.transfer?.(0);
}
