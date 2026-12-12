/// <reference lib="webworker" />
/**
 * Shared Web Worker for HTML Formatter, CSS Formatter and JavaScript Formatter.
 * Loads Prettier standalone, CSSO and Terser once on demand, off the main thread.
 * Pasted source code stays inside this worker and never leaves the browser.
 */
import { transformCode } from "@toolwright/core/code-format-engine";
import type { CodeFormatOptions, CodeLanguage } from "@toolwright/core/code-format";

export interface CodeFormatWorkerRequest {
  id: number;
  language: CodeLanguage;
  input: string;
  options: CodeFormatOptions;
}

export type CodeFormatWorkerReply =
  | { id: number; ok: true; output: string }
  | { id: number; ok: false; message: string };

const scope = self as unknown as {
  postMessage(message: CodeFormatWorkerReply): void;
  onmessage: ((event: MessageEvent<CodeFormatWorkerRequest>) => void) | null;
};

scope.onmessage = async (event) => {
  const { id, language, input, options } = event.data;
  try {
    const output = await transformCode(language, input, options);
    scope.postMessage({ id, ok: true, output });
  } catch (err) {
    const message = err instanceof Error && err.message ? err.message : "Could not process the code.";
    scope.postMessage({ id, ok: false, message });
  }
};
