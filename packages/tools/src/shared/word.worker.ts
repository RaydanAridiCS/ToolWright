/// <reference lib="webworker" />
import { createWordDocument } from "@toolwright/core/pdf-to-word";
import type { WordPage } from "@toolwright/core/word-layout";

self.onmessage = async ({ data }: MessageEvent<{ pages: WordPage[]; title: string; detectTables: boolean }>) => {
  try {
    const result = await createWordDocument(data.pages, { title: data.title, detectTables: data.detectTables });
    self.postMessage({ ok: true, ...result }, [result.data.buffer]);
  } catch (err) { self.postMessage({ ok: false, error: err instanceof Error ? err.message : "The Word document could not be created." }); }
};
