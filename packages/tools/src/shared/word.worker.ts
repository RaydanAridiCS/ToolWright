/// <reference lib="webworker" />
import { createWordDocument } from "@toolwright/core/pdf-to-word";
import { markdownToWord, type MarkdownWordPageSize } from "@toolwright/core/markdown-to-word";
import type { WordPage } from "@toolwright/core/word-layout";

export type WordJob =
  | { kind: "pdf"; pages: WordPage[]; title: string; detectTables: boolean }
  | { kind: "markdown"; markdown: string; title: string; pageSize: MarkdownWordPageSize };

self.onmessage = async ({ data }: MessageEvent<WordJob>) => {
  try {
    const result = data.kind === "markdown"
      ? await markdownToWord(data.markdown, { title: data.title, pageSize: data.pageSize })
      : await createWordDocument(data.pages, { title: data.title, detectTables: data.detectTables });
    self.postMessage({ ok: true, ...result }, [result.data.buffer]);
  } catch (err) { self.postMessage({ ok: false, error: err instanceof Error ? err.message : "The Word document could not be created." }); }
};
