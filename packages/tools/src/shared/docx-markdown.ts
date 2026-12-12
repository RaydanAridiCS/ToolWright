import { checkArchiveSafety, FileLimitError } from "@toolwright/core/file-limits";
import { htmlToMarkdown } from "@toolwright/core/html-to-markdown";
import { checkDocxFile, summarizeWarnings, tidyWordMarkdown } from "@toolwright/core/word-to-markdown";

/**
 * Word (.docx) to Markdown. Mammoth (about 90 KB gzipped, with its zip reader) turns the document into clean HTML,
 * loaded only when someone converts; the site's own HTML to Markdown converter does the rest.
 */

export interface DocxMarkdownResult {
  /** The clean HTML Mammoth made, used as the "before" token count. */
  html: string;
  markdown: string;
  images: number;
  warnings: string[];
}

// Word's Title and Subtitle styles are not headings by default.
const STYLE_MAP = ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh"];

/** `name` is only used to recognise old .doc files. */
export async function docxToMarkdown(name: string, buffer: ArrayBuffer, options: { links: boolean }): Promise<DocxMarkdownResult> {
  checkDocxFile(name, buffer.byteLength, new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength)));
  try {
    checkArchiveSafety(new Uint8Array(buffer), "docx");
  } catch (err) {
    if (err instanceof FileLimitError) throw err;
    throw new Error("This Word document could not be read. It may be damaged or password-protected. Open it in Word, save a copy as .docx, and try again.");
  }
  const { default: mammoth } = await import("mammoth");
  let images = 0;
  // Pictures are counted and left out: inlined as base64 they would cost far more tokens than the text.
  const convertImage = mammoth.images.imgElement(async () => { images++; return { src: "" }; });
  let result: Awaited<ReturnType<typeof mammoth.convertToHtml>>;
  try {
    result = await mammoth.convertToHtml({ arrayBuffer: buffer }, { styleMap: STYLE_MAP, convertImage, externalFileAccess: false });
  } catch {
    throw new Error("This Word document could not be read. It may be damaged or password-protected. Open it in Word, save a copy as .docx, and try again.");
  }
  const markdown = tidyWordMarkdown(htmlToMarkdown(result.value, { links: options.links, images: false }));
  return { html: result.value, markdown, images, warnings: summarizeWarnings(result.messages.map((message) => message.message)) };
}
