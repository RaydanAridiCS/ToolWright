/// <reference lib="webworker" />
/** Hashes one file off the page. Nothing ever leaves the browser tab. */
import type { HashResult } from "@toolwright/core/hash";
import { errorMessage } from "./format";
import { hashFile } from "./hash-job";

export type HashReply = { type: "progress"; done: number } | { type: "done"; result: HashResult[] } | { type: "error"; message: string };

const scope = self as unknown as { postMessage(message: HashReply): void; onmessage: ((event: MessageEvent<File>) => void) | null };

scope.onmessage = ({ data: file }) => {
  hashFile(file, (done) => scope.postMessage({ type: "progress", done })).then(
    (result) => scope.postMessage({ type: "done", result }),
    (err: unknown) => scope.postMessage({ type: "error", message: errorMessage(err) }),
  );
};
