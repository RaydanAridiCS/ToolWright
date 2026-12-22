/// <reference lib="webworker" />
import { doTextWork, type TextWork, type TextWorkDone } from "./text-work";

const WORK = {
  "ai-writing-signs": () => import("../tools/ai-writing-signs/work"),
  "base64-encoder": () => import("../tools/base64-encoder/work"),
  "clean-text-for-ai": () => import("../tools/clean-text-for-ai/work"),
  "csv-delimiter-converter": () => import("../tools/csv-delimiter-converter/work"),
  "csv-to-markdown": () => import("../tools/csv-to-markdown/work"),
  "graphql-formatter": () => import("../tools/graphql-formatter/work"),
  "hidden-character-finder": () => import("../tools/hidden-character-finder/work"),
  "hide-private-data": () => import("../tools/hide-private-data/work"),
  "json-csv-converter": () => import("../tools/json-csv-converter/work"),
  "json-formatter": () => import("../tools/json-formatter/work"),
  "json-schema-generator": () => import("../tools/json-schema-generator/work"),
  "json-to-markdown": () => import("../tools/json-to-markdown/work"),
  "json-to-typescript": () => import("../tools/json-to-typescript/work"),
  "json-yaml-converter": () => import("../tools/json-yaml-converter/work"),
  "sql-formatter": () => import("../tools/sql-formatter/work"),
  "word-counter": () => import("../tools/word-counter/work"),
  "xml-formatter": () => import("../tools/xml-formatter/work"),
} satisfies Record<string, () => Promise<TextWork>>;

export type TextWorkName = keyof typeof WORK;

export interface TextWorkRequest {
  tool: TextWorkName;
  input: Blob;
  options: unknown;
}

/** "loaded" comes first. A worker that ends without it could not be fetched. */
export type TextWorkReply = "loaded" | { ok: true; done: TextWorkDone } | { ok: false; message: string };

const post = (reply: TextWorkReply) => self.postMessage(reply);

self.onmessage = async ({ data: { tool, input, options } }: MessageEvent<TextWorkRequest>) => {
  let work: TextWork;
  try {
    work = await WORK[tool]();
  } catch {
    return post({ ok: false, message: "" });
  }
  post("loaded");
  try {
    post({ ok: true, done: await doTextWork(work, input, options) });
  } catch (err) {
    post({ ok: false, message: err instanceof Error ? err.message : String(err) });
  }
};
