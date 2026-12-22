/** Hashes a file. Runs in `hash.worker.ts`, and in tests without a worker. */
import { SHA_ALGORITHMS, startHashes, type HashResult } from "@toolwright/core/hash";
import { readParts } from "./read-into";

/** `onProgress` gets 0 to 1. Reading, with MD5 and CRC-32, takes about as long as the four SHA digests together. */
export async function hashFile(file: Blob, onProgress: (done: number) => void): Promise<HashResult[]> {
  const whole = new Uint8Array(file.size);
  const hashes = startHashes();
  let read = 0;
  await readParts(file, (part, done) => {
    whole.set(part, read);
    hashes.update(part);
    read = done;
    onProgress(done / file.size / 2);
  });
  if (read !== whole.length) throw new Error("The file could not be read to its end. Choose it again.");
  return hashes.finish(whole, (digests) => onProgress(0.5 + digests / SHA_ALGORITHMS.length / 2));
}
