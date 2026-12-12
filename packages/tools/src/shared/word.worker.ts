/// <reference lib="webworker" />
import { createWordDocument } from "@toolwright/core/pdf-to-word";
import { markdownToWord, type MarkdownWordPageSize } from "@toolwright/core/markdown-to-word";
import { documentToPdf, type MarkdownPdfPageSize } from "@toolwright/core/markdown-to-pdf";
import { parseWordHtmlToBlocks, WORD_PDF_MARGINS, type WordPdfMarginPreset } from "@toolwright/core/word-to-pdf";
import type { WordPage } from "@toolwright/core/word-layout";
import { readDocxForPdf } from "./docx-markdown";
import { loadPdfFont } from "./pdf-fonts";

export type WordJob =
  | { kind: "pdf"; pages: WordPage[]; title: string; detectTables: boolean }
  | { kind: "markdown"; markdown: string; title: string; pageSize: MarkdownWordPageSize }
  | {
      kind: "docx-to-pdf";
      name: string;
      buffer: ArrayBuffer;
      pageSize: MarkdownPdfPageSize;
      margin: WordPdfMarginPreset;
      keepPageBreaks: boolean;
      pageNumbers: boolean;
    };

export interface WordToPdfWorkerStats {
  pages: number;
  skipped: string[];
  skippedImages: number;
  imageCount: number;
  warnings: string[];
}

self.onmessage = async ({ data }: MessageEvent<WordJob>) => {
  try {
    if (data.kind === "docx-to-pdf") {
      const source = await readDocxForPdf(data.name, data.buffer);
      const parsed = parseWordHtmlToBlocks(source.html, source.images);
      const pdf = await documentToPdf(parsed.blocks, {
        pageSize: data.pageSize,
        margin: WORD_PDF_MARGINS[data.margin],
        keepPageBreaks: data.keepPageBreaks,
        pageNumbers: data.pageNumbers,
        sourceLabel: "The Word document",
        loadFont: loadPdfFont,
      });
      const stats: WordToPdfWorkerStats = {
        pages: pdf.pages,
        skipped: pdf.skipped,
        skippedImages: source.skippedImages + parsed.skippedImages + pdf.skippedImages,
        imageCount: Math.max(0, parsed.imageCount - pdf.skippedImages),
        warnings: source.warnings,
      };
      self.postMessage({ ok: true, data: pdf.data, stats }, [pdf.data.buffer]);
      return;
    }

    const result = data.kind === "markdown"
      ? await markdownToWord(data.markdown, { title: data.title, pageSize: data.pageSize })
      : await createWordDocument(data.pages, { title: data.title, detectTables: data.detectTables });
    self.postMessage({ ok: true, ...result }, [result.data.buffer]);
  } catch (err) {
    self.postMessage({ ok: false, error: err instanceof Error ? err.message : "The document could not be converted." });
  }
};
