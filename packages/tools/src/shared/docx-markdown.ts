import { checkArchiveSafety, FileLimitError } from "@toolwright/core/file-limits";
import { htmlToMarkdown } from "@toolwright/core/html-to-markdown";
import { checkDocxFile, summarizeWarnings, tidyWordMarkdown } from "@toolwright/core/word-to-markdown";
import { WORD_PDF_MAX_IMAGES, WORD_PDF_MAX_IMAGE_BYTES, WORD_PDF_STYLE_MAP, type WordImageData } from "@toolwright/core/word-to-pdf";

/**
 * Word (.docx) reader. Mammoth (about 90 KB gzipped, with its zip reader) turns the document into clean HTML,
 * loaded only when someone converts; Word to Markdown and Word to PDF share this single lazy loader.
 */

export interface DocxMarkdownResult {
  /** The clean HTML Mammoth made, used as the "before" token count. */
  html: string;
  markdown: string;
  images: number;
  warnings: string[];
}

export interface DocxPdfSource {
  html: string;
  images: Map<string, WordImageData>;
  skippedImages: number;
  warnings: string[];
}

// Word's Title and Subtitle styles are not headings by default.
const STYLE_MAP = ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh"];
const UNREADABLE_DOCX_ERROR =
  "This Word document could not be read. It may be damaged or password-protected. Open it in Word, save a copy as .docx, and try again.";

function checkDocxBuffer(name: string, buffer: ArrayBuffer): void {
  checkDocxFile(name, buffer.byteLength, new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength)));
  try {
    checkArchiveSafety(new Uint8Array(buffer), "docx");
  } catch (err) {
    if (err instanceof FileLimitError) throw err;
    throw new Error(UNREADABLE_DOCX_ERROR);
  }
}

/** `name` is only used to recognise old .doc files. */
export async function docxToMarkdown(name: string, buffer: ArrayBuffer, options: { links: boolean }): Promise<DocxMarkdownResult> {
  checkDocxBuffer(name, buffer);
  const { default: mammoth } = await import("mammoth");
  let images = 0;
  // Pictures are counted and left out: inlined as base64 they would cost far more tokens than the text.
  const convertImage = mammoth.images.imgElement(async () => { images++; return { src: "" }; });
  let result: Awaited<ReturnType<typeof mammoth.convertToHtml>>;
  try {
    result = await mammoth.convertToHtml({ arrayBuffer: buffer }, { styleMap: STYLE_MAP, convertImage, externalFileAccess: false });
  } catch {
    throw new Error(UNREADABLE_DOCX_ERROR);
  }
  const markdown = tidyWordMarkdown(htmlToMarkdown(result.value, { links: options.links, images: false }));
  return { html: result.value, markdown, images, warnings: summarizeWarnings(result.messages.map((message) => message.message)) };
}

async function toEmbeddableImage(raw: ArrayBuffer, contentType: string): Promise<WordImageData | null> {
  const normalized = contentType.toLowerCase().trim();
  if (normalized === "image/png") return { data: new Uint8Array(raw), mime: "image/png" };
  if (normalized === "image/jpeg" || normalized === "image/jpg") return { data: new Uint8Array(raw), mime: "image/jpeg" };
  if (
    (normalized === "image/webp" || normalized === "image/gif" || normalized === "image/bmp") &&
    typeof createImageBitmap === "function" &&
    typeof OffscreenCanvas !== "undefined"
  ) {
    try {
      const bitmap = await createImageBitmap(new Blob([raw], { type: normalized }));
      try {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0);
        const pngBlob = await canvas.convertToBlob({ type: "image/png" });
        return { data: new Uint8Array(await pngBlob.arrayBuffer()), mime: "image/png" };
      } finally {
        bitmap.close();
      }
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Reads a `.docx` file for Word to PDF conversion: keeps clean semantic HTML, explicit page breaks and
 * embedded PNG/JPEG (or transcoded raster) images, never fetching any external files.
 */
export async function readDocxForPdf(name: string, buffer: ArrayBuffer): Promise<DocxPdfSource> {
  checkDocxBuffer(name, buffer);
  const { default: mammoth } = await import("mammoth");
  const images = new Map<string, WordImageData>();
  let nextImageId = 0;
  let skippedImages = 0;

  const convertImage = mammoth.images.imgElement(async (image) => {
    if (images.size >= WORD_PDF_MAX_IMAGES) {
      skippedImages++;
      return { src: "" };
    }
    try {
      const raw = await image.readAsArrayBuffer();
      if (raw.byteLength === 0 || raw.byteLength > WORD_PDF_MAX_IMAGE_BYTES) {
        skippedImages++;
        return { src: "" };
      }
      const embeddable = await toEmbeddableImage(raw, image.contentType ?? "");
      if (!embeddable) {
        skippedImages++;
        return { src: "" };
      }
      const key = `tw-img://${nextImageId++}`;
      images.set(key, embeddable);
      return { src: key };
    } catch {
      skippedImages++;
      return { src: "" };
    }
  });

  let result: Awaited<ReturnType<typeof mammoth.convertToHtml>>;
  try {
    result = await mammoth.convertToHtml(
      { arrayBuffer: buffer },
      { styleMap: [...WORD_PDF_STYLE_MAP], convertImage, externalFileAccess: false },
    );
  } catch {
    throw new Error(UNREADABLE_DOCX_ERROR);
  }

  return {
    html: result.value,
    images,
    skippedImages,
    warnings: summarizeWarnings(result.messages.map((message) => message.message)),
  };
}
