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
