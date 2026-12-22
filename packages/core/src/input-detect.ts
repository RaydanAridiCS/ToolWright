/**
 * Pure local content detector for the home page's "Drop anything" intake box.
 * Inspects file magic bytes, extensions, MIME types or pasted text without any DOM or network access,
 * and suggests the best matching Toolwright tools.
 */

import { fileKind, kindOfZipEntries, sniffFileKind } from "./file-signatures";
import { scanHiddenCharacters } from "./hidden-character-finder";
import { isDockerfile, isEmailHeaders, isHttpHeaders, readChecksum, readDataUrl, readGraphqlKind, readIpText, readMermaidKind, readUnixTimestamp, readUuid, type DataUrl } from "./text-kinds";

/** The most that is carried to a tool in tab memory. A bigger file is opened in the tool itself. */
export const MAX_HANDOFF_BYTES = 150 * 1024 * 1024;

export type DetectedInputKind =
  | "pdf"
  | "image-raster"
  | "image-gif"
  | "image-heic"
  | "image-svg"
  | "word-docx"
  | "word-legacy-doc"
  | "excel"
  | "powerpoint"
  | "audio"
  | "video"
  | "no-tool-file"
  | "zip"
  | "jwt"
  | "curl"
  | "json"
  | "csv"
  | "subtitles"
  | "xml"
  | "yaml"
  | "toml"
  | "html"
  | "css"
  | "javascript"
  | "sql"
  | "markdown"
  | "url"
  | "color"
  | "cron"
  | "base64"
  | "data-url"
  | "timestamp"
  | "hash"
  | "ip"
  | "uuid"
  | "http-headers"
  | "email-headers"
  | "mermaid"
  | "graphql"
  | "dockerfile"
  | "hidden-characters"
  | "plain-text"
  | "mixed-files"
  | "unknown-file";

export interface SuggestedTool {
  slug: string;
  label: string;
  note: string;
  /** True when clicking opens the tool with the dropped file(s) or the text already in it, carried in tab memory. */
  handoff: boolean;
}

export interface DetectedInput {
  kind: DetectedInputKind;
  /** Short uppercase stamp label, e.g. "PDF", "JPEG IMAGE", "JSON". */
  badge: string;
  /** Plain-English summary of what was detected. */
  summary: string;
  /** Ordered tool recommendations (best match first). Empty when no tool opens this, and then the summary says so. */
  suggestions: SuggestedTool[];
}

export interface DroppedFileProbe {
  name: string;
  type: string;
  size: number;
  /** The start of the file for magic-byte sniffing. 4 KB is enough for every type. */
  head?: Uint8Array;
  /** The names in a ZIP file's list of contents. Office files and e-books are ZIP files, and the names tell them apart. */
  zipEntries?: readonly string[];
  /** Optional UTF-8 text prefix (e.g. first 4 KB) for text/code files. */
  textSample?: string;
}

function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** What this box calls the types it knows. The signatures are shared with the File Type Checker. */
const KIND_OF: Readonly<Record<string, DetectedInputKind>> = {
  pdf: "pdf",
  png: "image-raster", jpeg: "image-raster", bmp: "image-raster", webp: "image-raster", avif: "image-raster",
  gif: "image-gif",
  heic: "image-heic",
  ole: "word-legacy-doc",
  zip: "zip", // also Office files and e-books; the entries inside tell them apart
};

/** Document types built as a ZIP file: what this box calls them, and what to do when no tool opens them. */
const DOCUMENTS: Readonly<Record<string, { kind: DetectedInputKind; label?: string; advice?: string }>> = {
  docx: { kind: "word-docx", label: "Word .docx" },
  xlsx: { kind: "excel" },
  xlsm: { kind: "excel" },
  pptx: { kind: "powerpoint" },
  docm: { kind: "no-tool-file", advice: "Save it as .docx, without the macros, for the Word tools." },
  xlsb: { kind: "no-tool-file", advice: "Save it as .xlsx for Excel to CSV." },
  pptm: { kind: "no-tool-file", advice: "Save it as .pptx, without the macros, for PowerPoint to Markdown." },
  odt: { kind: "no-tool-file", advice: "Save it as .docx in LibreOffice or Word for the Word tools." },
  ods: { kind: "no-tool-file", advice: "Save it as .xlsx in LibreOffice or Excel for Excel to CSV." },
  odp: { kind: "no-tool-file", advice: "Save it as .pptx in LibreOffice or PowerPoint for PowerPoint to Markdown." },
  epub: { kind: "no-tool-file" },
};
const DOCUMENT_MIME: Readonly<Record<string, string>> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.oasis.opendocument.text": "odt",
  "application/vnd.oasis.opendocument.spreadsheet": "ods",
  "application/vnd.oasis.opendocument.presentation": "odp",
  "application/epub+zip": "epub",
};

/** Sound and video that Audio Trimmer and Video to GIF take, by the id of the type and by the ending. */
const AUDIO_IDS = new Set(["mp3", "wav", "flac", "ogg", "opus", "m4a", "aac"]);
const VIDEO_IDS = new Set(["mp4", "mov", "webm", "ogv"]);
const MEDIA_EXT: Readonly<Record<string, string>> = {
  mp3: "mp3", wav: "wav", wave: "wav", flac: "flac", ogg: "ogg", oga: "ogg", opus: "opus", m4a: "m4a", m4b: "m4a", aac: "aac", weba: "webm",
  mp4: "mp4", m4v: "mp4", mov: "mov", webm: "webm", ogv: "ogv",
};
const AUDIO_EXT = new Set(["mp3", "wav", "wave", "flac", "ogg", "oga", "opus", "m4a", "m4b", "aac", "weba"]);

interface FileGuess {
  kind: DetectedInputKind;
  label: string;
  /** Said in place of the usual sentence. */
  summary?: string;
  suggestions?: SuggestedTool[];
}

/** What a file built as a ZIP really is, by its entries. Without them the name decides, as for a file nobody could read. */
function documentKind(file: DroppedFileProbe, ext: string, mime: string, id: string | undefined): FileGuess | null {
  if (id && id !== "zip") return null;
  const named = Object.hasOwn(DOCUMENTS, ext) ? ext : DOCUMENT_MIME[mime];
  const inside = file.head && file.zipEntries ? kindOfZipEntries(file.zipEntries, file.head).id : undefined;
  const found = inside && Object.hasOwn(DOCUMENTS, inside) ? inside : inside === undefined || file.zipEntries?.includes("[Content_Types].xml") ? named : undefined;
  if (!found) return null;
  const { kind, label = fileKind(found).name, advice } = DOCUMENTS[found]!;
  return { kind, label, ...(kind === "no-tool-file" ? { summary: `This is ${/^[AEIOU]/.test(label) ? "an" : "a"} ${label}. No tool here opens one.${advice ? ` ${advice}` : ""}` } : {}) };
}

function mediaKind(head: Uint8Array | undefined, ext: string, mime: string, id: string | undefined): FileGuess | null {
  // A text can start with "ID3" or "OggS" as well. The real files have bytes there that no text has.
  const real = head && (head[0]! >= 0x80 || head.subarray(0, 64).some((b) => b < 9));
  const found = id ? (real ? id : undefined) : (Object.hasOwn(MEDIA_EXT, ext) ? MEDIA_EXT[ext] : undefined);
  if (found && AUDIO_IDS.has(found)) return { kind: "audio", label: fileKind(found).name };
  if (found && VIDEO_IDS.has(found)) {
    // MP4 and WebM can hold sound alone, and then the ending or the browser says so.
    return AUDIO_EXT.has(ext) || mime.startsWith("audio/") ? { kind: "audio", label: found === "webm" ? "WebM audio" : found === "ogv" ? "Ogg audio" : "M4A audio" } : { kind: "video", label: fileKind(found).name };
  }
  return null;
}

function classifySingleFile(file: DroppedFileProbe): FileGuess {
  const ext = extOf(file.name);
  const mime = (file.type || "").toLowerCase().split(";")[0]?.trim() ?? "";
  const id = file.head && sniffFileKind(file.head)?.id;
  const magic = (id && KIND_OF[id]) ?? null;

  if (magic === "pdf" || mime === "application/pdf" || ext === "pdf") {
    return { kind: "pdf", label: "PDF" };
  }
  if (magic === "image-heic" || mime === "image/heic" || mime === "image/heif" || ext === "heic" || ext === "heif") {
    return { kind: "image-heic", label: "HEIC photo" };
  }
  if (magic === "image-gif" || mime === "image/gif" || ext === "gif") {
    return { kind: "image-gif", label: "GIF image" };
  }
  if (mime === "image/svg+xml" || ext === "svg") {
    return { kind: "image-svg", label: "SVG vector" };
  }
  if (
    magic === "image-raster" ||
    mime === "image/png" || mime === "image/jpeg" || mime === "image/jpg" || mime === "image/webp" || mime === "image/avif" || mime === "image/bmp" ||
    ["png", "jpg", "jpeg", "webp", "avif", "bmp"].includes(ext)
  ) {
    const fmt = ext === "jpg" || ext === "jpeg" || mime === "image/jpeg" ? "JPEG image"
      : ext === "png" || mime === "image/png" ? "PNG image"
      : ext === "webp" || mime === "image/webp" ? "WebP image"
      : ext === "avif" || mime === "image/avif" ? "AVIF image"
      : "Image";
    return { kind: "image-raster", label: fmt };
  }
  const media = mediaKind(file.head, ext, mime, id);
  if (media) return media;
  const document = documentKind(file, ext, mime, id);
  if (document) return document;
  if (ext === "docx" && magic !== "zip") {
    return { kind: "word-docx", label: "Word .docx" };
  }
  if (ext === "doc" && (magic === "word-legacy-doc" || mime === "application/msword" || magic !== "zip")) {
    return { kind: "word-legacy-doc", label: "Legacy Word .doc" };
  }
  if (magic === "zip" || ext === "zip" || mime === "application/zip" || mime === "application/x-zip-compressed") {
    return { kind: "zip", label: "ZIP archive" };
  }

  // Code and structured text files by extension
  if (ext === "json" || mime === "application/json") return { kind: "json", label: "JSON" };
  if (ext === "csv" || ext === "tsv" || mime === "text/csv") return { kind: "csv", label: "CSV" };
  if (ext === "srt" || ext === "vtt" || mime === "text/vtt") return { kind: "subtitles", label: "Subtitles" };
  if (ext === "xml" || mime === "application/xml" || mime === "text/xml") return { kind: "xml", label: "XML" };
  if (ext === "yaml" || ext === "yml") return { kind: "yaml", label: "YAML" };
  if (ext === "toml") return { kind: "toml", label: "TOML" };
  if (ext === "html" || ext === "htm" || mime === "text/html") return { kind: "html", label: "HTML" };
  if (ext === "css" || mime === "text/css") return { kind: "css", label: "CSS" };
  if (["js", "mjs", "cjs", "jsx", "ts", "tsx"].includes(ext)) return { kind: "javascript", label: "JavaScript" };
  if (ext === "sql") return { kind: "sql", label: "SQL" };
  if (ext === "md" || ext === "markdown" || ext === "mdown") return { kind: "markdown", label: "Markdown" };
  if (ext === "graphql" || ext === "gql") return { kind: "graphql", label: "GraphQL" };
  if (ext === "mmd" || ext === "mermaid") return { kind: "mermaid", label: "Mermaid diagram" };
  if (ext === "eml" || mime === "message/rfc822") return { kind: "email-headers", label: "Email" };
  if (ext === "dockerfile" || /^dockerfile(?:\.|$)/i.test(file.name)) return { kind: "dockerfile", label: "Dockerfile" };

  // Fallback to sniffing UTF-8 text content if provided
  // A letter can be cut in two at the end of the sample. Damage anywhere else means that this is no text.
  const sample = file.textSample?.replace(/\uFFFD{1,3}$/, "");
  if (sample && !sample.includes("\0") && !sample.includes("\uFFFD")) {
    const textGuess = detectPastedText(sample);
    if (textGuess) {
      const suggestions = textGuess.suggestions.map((s) => ({ ...s, handoff: false }));
      return { kind: textGuess.kind, label: textGuess.badge, suggestions, ...(suggestions.length === 0 ? { summary: textGuess.summary } : {}) };
    }
  }

  if (ext === "txt" || mime.startsWith("text/")) return { kind: "plain-text", label: "Text file" };
  return { kind: "unknown-file", label: ext ? `.${ext.toUpperCase()} file` : "File" };
}

/** Tools that take one file of their kind at a time. Several files can only be packed together. */
function oneAtATime(tool: SuggestedTool, count: number, what: string): SuggestedTool[] {
  if (count === 1) return [tool, { slug: "zip-files", label: "Zip Files", note: "Pack into a ZIP archive", handoff: true }];
  return [
    { slug: "zip-files", label: "Zip Files", note: `Bundle all ${count} files into one ZIP`, handoff: true },
    { ...tool, note: `Takes one ${what} at a time`, handoff: false },
  ];
}

function suggestionsForFileKind(kind: DetectedInputKind, count: number): SuggestedTool[] {
  const multi = count > 1;
  switch (kind) {
    case "pdf":
      return multi
        ? [
            { slug: "merge-pdf", label: "Merge PDF", note: `Combine all ${count} PDFs into one document`, handoff: true },
            { slug: "compress-pdf", label: "Compress PDF", note: "Shrink PDF file size or hit a target size", handoff: true },
            { slug: "pdf-organizer", label: "PDF Page Organizer", note: "Reorder, rotate or remove pages visually", handoff: true },
            { slug: "zip-files", label: "Zip Files", note: `Bundle all ${count} PDFs into a ZIP archive`, handoff: true },
          ]
        : [
            { slug: "compress-pdf", label: "Compress PDF", note: "Shrink file size or compress to a target MB", handoff: true },
            { slug: "merge-pdf", label: "Merge PDF", note: "Combine with other PDFs or pick pages", handoff: true },
            { slug: "split-pdf", label: "Split PDF", note: "Split by pages, bookmarks or file size", handoff: true },
            { slug: "pdf-to-word", label: "PDF to Word", note: "Convert PDF text to editable .docx", handoff: true },
            { slug: "pdf-to-excel", label: "PDF to Excel & CSV", note: "Extract aligned tables to .xlsx or CSV", handoff: true },
            { slug: "sign-pdf", label: "Sign PDF", note: "Draw or type a signature onto the page", handoff: true },
          ];
    case "image-raster":
      return multi
        ? [
            { slug: "image-compressor", label: "Image Compressor", note: `Compress all ${count} images at once`, handoff: true },
            { slug: "image-converter", label: "Image Converter", note: "Convert batch to JPG, PNG or WebP", handoff: true },
            { slug: "image-resizer", label: "Image Resizer", note: "Resize all images to exact dimensions", handoff: true },
            { slug: "watermark-image", label: "Watermark & Add Text", note: "Stamp text or a logo onto the batch", handoff: true },
            { slug: "combine-images", label: "Combine Images", note: "Side by side, in a grid or as one long picture", handoff: true },
            { slug: "images-to-pdf", label: "Images to PDF", note: "Combine images into one PDF document", handoff: false },
            { slug: "photo-to-scanned-pdf", label: "Photo to Scanned PDF", note: "Straighten photos of paper into one PDF", handoff: true },
          ]
        : [
            { slug: "image-compressor", label: "Image Compressor", note: "Shrink size with live quality preview", handoff: true },
            { slug: "image-converter", label: "Image Converter", note: "Convert between JPG, PNG and WebP", handoff: true },
            { slug: "image-crop", label: "Crop & Rotate Image", note: "Crop, rotate, flip or make a round cut", handoff: true },
            { slug: "hide-part-of-image", label: "Hide Parts of an Image", note: "Cover names, numbers or faces before sharing", handoff: true },
            { slug: "exif-remover", label: "EXIF Remover", note: "Strip GPS location and camera metadata", handoff: true },
            { slug: "qr-code-scanner", label: "QR Code Scanner", note: "Decode any QR code inside the image", handoff: true },
            { slug: "image-to-text", label: "Image to Text (OCR)", note: "Copy printed text from the image", handoff: true },
          ];
    case "image-gif":
      return [
        { slug: "gif-editor", label: "GIF Editor", note: "Trim, crop, resize or change frame speed", handoff: true },
        { slug: "image-compressor", label: "Image Compressor", note: "Convert or reduce image size", handoff: true },
        { slug: "image-converter", label: "Image Converter", note: "Export a frame as PNG, JPG or WebP", handoff: true },
      ];
    case "image-heic":
      return [
        { slug: "heic-to-jpg", label: "HEIC to JPG", note: "Convert iPhone HEIC photos to JPG or PNG", handoff: true },
        { slug: "zip-files", label: "Zip Files", note: "Pack files into a ZIP archive", handoff: true },
      ];
    case "image-svg":
      return [
        { slug: "svg-optimizer", label: "SVG Optimizer", note: "Minify SVG paths and strip bloat", handoff: true },
        { slug: "svg-to-png", label: "SVG to PNG", note: "Render crisp PNGs at any resolution", handoff: true },
        { slug: "svg-sanitizer", label: "SVG Sanitizer", note: "Strip scripts and unsafe handlers", handoff: true },
        { slug: "svg-recolor", label: "SVG Recolor", note: "Swap fills and strokes across the icon", handoff: true },
        { slug: "svg-to-react", label: "SVG to React", note: "Generate a clean JSX/TSX component", handoff: true },
      ];
    case "word-docx":
      return [
        { slug: "word-to-pdf", label: "Word to PDF", note: "Convert .docx to clean, selectable PDF", handoff: true },
        { slug: "word-to-markdown", label: "Word to Markdown", note: "Turn .docx into clean Markdown for AI", handoff: false },
        { slug: "zip-files", label: "Zip Files", note: "Pack into a ZIP archive", handoff: true },
      ];
    case "word-legacy-doc":
      return [
        { slug: "word-to-pdf", label: "Word to PDF", note: "Save as .docx first — pre-2007 .doc is not supported", handoff: false },
        { slug: "zip-files", label: "Zip Files", note: "Compress into a ZIP archive", handoff: true },
        { slug: "encrypt-file", label: "Encrypt & Decrypt File", note: "Lock the file with AES-256-GCM", handoff: false },
      ];
    case "excel":
      return oneAtATime({ slug: "excel-to-csv", label: "Excel to CSV, TSV & JSON", note: "Save its sheets as CSV, TSV or JSON", handoff: true }, count, "workbook");
    case "powerpoint":
      return oneAtATime({ slug: "powerpoint-to-markdown", label: "PowerPoint to Markdown", note: "Turn slides and speaker notes into Markdown", handoff: true }, count, "presentation");
    case "audio":
      return oneAtATime({ slug: "audio-trimmer", label: "Audio Trimmer & WAV Converter", note: "Cut it, change the volume and save it as WAV", handoff: true }, count, "recording");
    case "video":
      return oneAtATime({ slug: "video-to-gif", label: "Video to GIF", note: "Make a GIF from a part of it, if your browser can play it", handoff: true }, count, "video");
    case "zip":
      return [
        { slug: "unzip-files", label: "Unzip Files", note: "Inspect contents and extract safely", handoff: true },
        { slug: "encrypt-file", label: "Encrypt & Decrypt File", note: "Password-encrypt the archive locally", handoff: false },
      ];
    case "mixed-files":
    case "no-tool-file":
    case "unknown-file":
      return [
        { slug: "zip-files", label: "Zip Files", note: multi ? `Bundle all ${count} files into one ZIP` : "Compress into a ZIP archive", handoff: true },
        { slug: "encrypt-file", label: "Encrypt & Decrypt File", note: "Password-encrypt with AES-256-GCM", handoff: false },
        { slug: "hash-generator", label: "Hash Generator", note: "Compute SHA-256 or SHA-512 checksums", handoff: false },
      ];
    default:
      // Most text tools take text that is carried to them, not a dropped file, so a file is opened in the tool itself.
      return suggestionsForTextKind(kind).map((s) => ({ ...s, handoff: s.slug === "csv-viewer" || s.slug === "subtitle-converter" }));
  }
}

function suggestionsForTextKind(kind: DetectedInputKind): SuggestedTool[] {
  switch (kind) {
    case "jwt":
      return [
        { slug: "jwt-decoder", label: "JWT Decoder", note: "Inspect header, payload and expiry locally", handoff: true },
        { slug: "base64-encoder", label: "Base64 Encoder & Decoder", note: "Decode raw Base64URL segments", handoff: false },
      ];
    case "curl":
      return [
        { slug: "curl-to-fetch", label: "cURL to Fetch", note: "Turn cURL flags into clean JS fetch()", handoff: true },
        { slug: "url-parser", label: "URL Parser", note: "Break down the request URL parameters", handoff: true },
      ];
    case "json":
      return [
        { slug: "json-formatter", label: "JSON Formatter", note: "Pretty-print, validate or minify JSON", handoff: true },
        { slug: "json-csv-converter", label: "JSON ↔ CSV Converter", note: "Convert JSON arrays to CSV spreadsheets", handoff: true },
        { slug: "json-yaml-converter", label: "JSON ↔ YAML Converter", note: "Convert JSON into clean YAML", handoff: true },
        { slug: "json-to-typescript", label: "JSON to TypeScript", note: "Generate TypeScript interfaces", handoff: true },
        { slug: "toml-validator", label: "TOML Validator", note: "Convert JSON objects to TOML", handoff: true },
      ];
    case "subtitles":
      return [{ slug: "subtitle-converter", label: "Subtitle Converter and Shifter", note: "Convert SRT and WebVTT, and move the times", handoff: true }];
    case "csv":
      return [
        { slug: "csv-viewer", label: "CSV Viewer and Cleaner", note: "Sort, filter and clean the rows", handoff: true },
        { slug: "json-csv-converter", label: "JSON ↔ CSV Converter", note: "Convert CSV rows into JSON objects", handoff: true },
        { slug: "csv-to-markdown", label: "CSV to Markdown Table", note: "Turn CSV into a Markdown table", handoff: true },
        { slug: "csv-delimiter-converter", label: "CSV Delimiter Converter", note: "Switch between comma, semicolon and tab", handoff: true },
      ];
    case "image-svg":
      return [
        { slug: "svg-optimizer", label: "SVG Optimizer", note: "Minify SVG markup cleanly", handoff: true },
        { slug: "svg-sanitizer", label: "SVG Sanitizer", note: "Strip scripts and unsafe handlers", handoff: true },
        { slug: "svg-to-png", label: "SVG to PNG", note: "Render SVG to crisp PNG", handoff: true },
        { slug: "svg-to-react", label: "SVG to React", note: "Convert SVG into JSX/TSX", handoff: true },
      ];
    case "html":
      return [
        { slug: "html-formatter", label: "HTML Formatter & Minifier", note: "Format or minify HTML safely", handoff: true },
        { slug: "html-to-markdown", label: "HTML to Markdown", note: "Convert HTML markup into clean Markdown", handoff: true },
      ];
    case "xml":
      return [
        { slug: "xml-formatter", label: "XML Formatter", note: "Format, minify, validate or convert to JSON", handoff: true },
      ];
    case "css":
      return [
        { slug: "css-formatter", label: "CSS Formatter & Minifier", note: "Beautify or minify stylesheets", handoff: true },
      ];
    case "javascript":
      return [
        { slug: "javascript-formatter", label: "JavaScript Formatter & Minifier", note: "Format or minify JS with Terser", handoff: true },
      ];
    case "sql":
      return [
        { slug: "sql-formatter", label: "SQL Formatter", note: "Indent queries across SQL dialects", handoff: true },
      ];
    case "toml":
      return [
        { slug: "toml-validator", label: "TOML Validator", note: "Validate TOML and convert to JSON", handoff: true },
      ];
    case "yaml":
      return [
        { slug: "yaml-validator", label: "YAML Validator", note: "Check syntax and flag YAML pitfalls", handoff: true },
        { slug: "json-yaml-converter", label: "JSON ↔ YAML Converter", note: "Convert YAML to formatted JSON", handoff: true },
      ];
    case "markdown":
      return [
        { slug: "markdown-to-pdf", label: "Markdown to PDF", note: "Turn Markdown into a selectable PDF", handoff: true },
        { slug: "markdown-to-word", label: "Markdown to Word", note: "Export Markdown as an editable .docx", handoff: true },
        { slug: "markdown-preview", label: "Markdown Preview", note: "Preview rendered Markdown side by side", handoff: true },
      ];
    case "url":
      return [
        { slug: "url-parser", label: "URL Parser", note: "Inspect protocol, host and query params", handoff: true },
        { slug: "url-cleaner", label: "URL Cleaner", note: "Strip tracking parameters (utm_, fbclid)", handoff: true },
        { slug: "suspicious-link-checker", label: "Suspicious Link Checker", note: "See where it goes and the tricks in it, without opening it", handoff: true },
        { slug: "qr-code-generator", label: "QR Code Generator", note: "Turn this link into a scannable QR code", handoff: true },
      ];
    case "color":
      return [
        { slug: "color-converter", label: "Color Converter", note: "Convert between HEX, RGB, HSL and OKLCH", handoff: true },
        { slug: "contrast-checker", label: "Contrast Checker", note: "Check WCAG AA/AAA text contrast", handoff: true },
        { slug: "palette-generator", label: "Palette Generator", note: "Build matching shades and harmonies", handoff: true },
      ];
    case "cron":
      return [
        { slug: "cron-explainer", label: "Cron Explainer", note: "Read the schedule in plain English", handoff: true },
      ];
    case "base64":
      return [
        { slug: "base64-encoder", label: "Base64 Encoder & Decoder", note: "Decode or encode Base64 text", handoff: true },
        { slug: "hash-generator", label: "Hash Generator", note: "Compute SHA-256 and other digests", handoff: true },
      ];
    case "timestamp":
      return [
        { slug: "timestamp-converter", label: "Unix Timestamp Converter", note: "Read it as a date in any time zone", handoff: true },
      ];
    case "hash":
      return [
        { slug: "hash-generator", label: "Hash Generator", note: "Check whether a file or text has this checksum", handoff: true },
      ];
    case "ip":
      return [
        { slug: "subnet-calculator", label: "IP & Subnet Calculator", note: "Show the network, its mask and its addresses", handoff: true },
      ];
    case "http-headers":
      return [
        { slug: "http-header-explainer", label: "HTTP Header Explainer", note: "Say what each header does and what is missing", handoff: true },
      ];
    case "email-headers":
      return [
        { slug: "email-header-analyzer", label: "Email Header Analyzer", note: "Show the route and the SPF, DKIM and DMARC results", handoff: true },
      ];
    case "mermaid":
      return [
        { slug: "mermaid-editor", label: "Mermaid Diagram Editor", note: "Draw it and save it as SVG or PNG", handoff: true },
      ];
    case "graphql":
      return [
        { slug: "graphql-formatter", label: "GraphQL Formatter", note: "Format or minify it", handoff: true },
        { slug: "graphql-validator", label: "GraphQL Query Validator", note: "Check a query, alone or against a schema", handoff: true },
      ];
    case "dockerfile":
      return [
        { slug: "dockerfile-linter", label: "Dockerfile Linter", note: "Find mistakes and what makes the image big or unsafe", handoff: true },
      ];
    case "data-url":
      return [
        { slug: "image-to-base64", label: "Image to Base64 & Data URI", note: "Turn it back into a picture to save", handoff: true },
      ];
    case "uuid":
      return [];
    default:
      return [
        ...(kind === "hidden-characters" ? [HIDDEN_FINDER] : []),
        { slug: "word-counter", label: "Word Counter", note: "Count words, characters and reading time", handoff: true },
        { slug: "clean-text-for-ai", label: "Clean Text for AI", note: "Strip formatting noise and count tokens", handoff: true },
        { slug: "case-converter", label: "Case Converter", note: "Switch between camelCase, Title Case and more", handoff: true },
        { slug: "text-diff", label: "Text Diff", note: "Compare two blocks of text line by line", handoff: true },
      ];
  }
}

const HIDDEN_FINDER: SuggestedTool = { slug: "hidden-character-finder", label: "Hidden Character Finder", note: "Show the characters in it that nobody sees, and remove them", handoff: true };

/** What several files of one kind are called when their types differ. */
const SHARED_LABEL: Partial<Record<DetectedInputKind, string>> = { audio: "Audio", video: "Video" };

/** Detect the type of one or more dropped files and return ordered tool recommendations. */
export function detectDroppedFiles(files: readonly DroppedFileProbe[]): DetectedInput | null {
  if (files.length === 0) return null;

  const classified = files.map((f) => classifySingleFile(f));
  const first = classified[0]!;
  const sameLabel = classified.every((c) => c.label === first.label);
  // Files that no tool opens have nothing in common but that.
  const allSameKind = classified.every((c) => c.kind === first.kind) && (first.kind !== "no-tool-file" || sameLabel);
  const label = sameLabel ? first.label : (SHARED_LABEL[first.kind] ?? first.label);
  const tooBig = (first.kind === "audio" || first.kind === "video") && files.reduce((sum, f) => sum + f.size, 0) > MAX_HANDOFF_BYTES;
  const suggest = (kind: DetectedInputKind) => suggestionsForFileKind(kind, files.length).map((s) => (tooBig ? { ...s, handoff: false } : s));

  if (files.length === 1) {
    const suggestions = first.suggestions ?? suggest(first.kind);
    const hasHandoff = suggestions.some((s) => s.handoff);
    return {
      kind: first.kind,
      badge: first.label.toUpperCase(),
      summary: first.summary ??
        (first.kind === "word-legacy-doc"
          ? "Pre-2007 .doc files cannot be converted directly. Save as .docx in Word or LibreOffice first."
          : hasHandoff
            ? `Detected ${first.label}. Pick a tool — your file opens already loaded.`
            : `Detected ${first.label}. Pick a matching tool to open.`),
      suggestions,
    };
  }

  if (allSameKind) {
    const suggestions = suggest(first.kind);
    const hasHandoff = suggestions.some((s) => s.handoff);
    return {
      kind: first.kind,
      badge: `${label.toUpperCase()} · ${files.length} FILES`,
      summary: first.kind === "no-tool-file"
        ? `Detected ${files.length} files of the type ${label}. No tool here opens them, but they can be packed or encrypted.`
        : hasHandoff
          ? `Detected ${files.length} ${label} files. Pick a tool — they open already loaded.`
          : `Detected ${files.length} ${label} files. Pick a matching tool.`,
      suggestions,
    };
  }

  // Mixed image formats (e.g. PNG + JPG + GIF) still count as an image batch.
  const allImages = classified.every((c) => c.kind === "image-raster" || c.kind === "image-gif");
  if (allImages) {
    return {
      kind: "image-raster",
      badge: `IMAGES · ${files.length} FILES`,
      summary: `Detected ${files.length} image files. Pick a batch image tool — they open already loaded.`,
      suggestions: suggestionsForFileKind("image-raster", files.length),
    };
  }

  return {
    kind: "mixed-files",
    badge: `MIXED · ${files.length} FILES`,
    summary: `Detected ${files.length} files of different types. Bundle them into a ZIP archive or encrypt them locally.`,
    suggestions: suggestionsForFileKind("mixed-files", files.length),
  };
}

/**
 * The part of the text a suggested tool works on. That is all of it, except for the address in a cURL command, the
 * digest in a line of a checksum file, and what stands behind the comma of a "data:" address.
 */
export function textForTool(kind: DetectedInputKind, slug: string, raw: string): string {
  if (kind === "curl" && slug === "url-parser") return /https?:\/\/[^\s"'`\\]+/i.exec(raw)?.[0] ?? "";
  if (kind === "hash") return readChecksum(raw)?.digest ?? raw;
  if (kind === "data-url" && slug !== "image-to-base64") return readDataUrl(raw)?.payload ?? raw;
  return raw;
}

function describeDataUrl({ mime, base64 }: DataUrl): Pick<DetectedInput, "summary" | "suggestions"> {
  const start = `Looks like a data: link that holds ${mime} itself`;
  if (!base64) return { summary: `${start}, written with percent signs. Decode it to read the text.`, suggestions: [{ slug: "url-encoder", label: "URL Encoder & Decoder", note: "Decode what stands behind the comma", handoff: true }] };
  if (mime.startsWith("image/")) return { summary: `${start}. Turn it back into a picture.`, suggestions: suggestionsForTextKind("data-url") };
  if (/^text\/|[/+](?:json|xml|javascript|yaml)$/.test(mime)) return { summary: `${start}, as Base64. Decode it to read the text.`, suggestions: [{ slug: "base64-encoder", label: "Base64 Encode & Decode", note: "Decode what stands behind the comma", handoff: true }] };
  return { summary: `${start}, as Base64. No tool here turns it back into a file.`, suggestions: [] };
}

/** Characters that take no room or change the order. Unusual spaces and mixed alphabets are common in normal texts. */
const UNSEEN = new Set(["zero-width", "direction", "tag", "variation", "control"]);
/** Only the start of a very long text is searched for hidden characters, so typing stays quick. */
const HIDDEN_SEARCH_CHARS = 100_000;

/** Detect what kind of text/code/token was pasted and recommend matching tools. */
export function detectPastedText(raw: string): DetectedInput | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const found = guessText(trimmed);
  const hidden = scanHiddenCharacters(trimmed.slice(0, HIDDEN_SEARCH_CHARS)).findings.find((f) => UNSEEN.has(f.group));
  if (!hidden) return found;
  if (found.kind !== "plain-text") return { ...found, suggestions: [...found.suggestions, HIDDEN_FINDER] };
  return {
    kind: "hidden-characters",
    badge: "HIDDEN CHARACTERS",
    summary: `Text with characters that nobody sees, such as ${hidden.name}. Find and remove them, or go on with the text as it is.`,
    suggestions: suggestionsForTextKind("hidden-characters"),
  };
}

function guessText(trimmed: string): DetectedInput {

  // 1. JWT: three base64url segments starting with eyJ
  if (/^eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*$/.test(trimmed)) {
    return {
      kind: "jwt",
      badge: "JWT TOKEN",
      summary: "Looks like a JSON Web Token. Inspect its header and claims locally without sending it anywhere.",
      suggestions: suggestionsForTextKind("jwt"),
    };
  }

  // Subtitles: the first line of WebVTT, or a line with two times and an arrow near the top
  if (/^WEBVTT(?:\s|$)/.test(trimmed) || /^(?:.*\r?\n){0,4}\s*(?:\d{1,3}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(?:\d{1,3}:)?\d{1,2}:\d{2}[.,]\d{1,3}/.test(trimmed.slice(0, 2000))) {
    return {
      kind: "subtitles",
      badge: "SUBTITLES",
      summary: "Looks like subtitles with times. Convert them between SRT and WebVTT, or move the times.",
      suggestions: suggestionsForTextKind("subtitles"),
    };
  }

  // 2. cURL command
  if (/^curl\s+/i.test(trimmed)) {
    return {
      kind: "curl",
      badge: "CURL COMMAND",
      summary: "Looks like a cURL command. Convert it into JavaScript fetch() or inspect the URL.",
      suggestions: suggestionsForTextKind("curl"),
    };
  }

  const dataUrl = readDataUrl(trimmed);
  if (dataUrl) return { kind: "data-url", badge: "DATA LINK", ...describeDataUrl(dataUrl) };

  // 3. Single URL
  if (/^https?:\/\/\S+$/i.test(trimmed) && !/\s/.test(trimmed)) {
    return {
      kind: "url",
      badge: "URL",
      summary: "Looks like a web address. Inspect parameters, strip trackers or generate a QR code.",
      suggestions: suggestionsForTextKind("url"),
    };
  }

  // One value: an ID, a checksum, a moment or an address
  const uuid = readUuid(trimmed);
  if (uuid) {
    const what = typeof uuid.version === "number" ? `a UUID, version ${uuid.version}` : `the ${uuid.version === "nil" ? "nil UUID, which is all zeros" : "max UUID, which is all f"}`;
    return {
      kind: "uuid",
      badge: "UUID",
      summary: `Looks like ${what}${uuid.utc ? `, made on ${uuid.utc}` : ""}. No tool here reads more out of one. The UUID, ULID & NanoID Generator makes new ones.`,
      suggestions: suggestionsForTextKind("uuid"),
    };
  }
  const checksum = readChecksum(trimmed);
  if (checksum) {
    return {
      kind: "hash",
      badge: "CHECKSUM",
      summary: `${checksum.digest.length} hex digits, the length of ${checksum.algorithm.startsWith("S") ? "a" : "an"} ${checksum.algorithm} checksum. Check whether a file or a text has it.`,
      suggestions: suggestionsForTextKind("hash"),
    };
  }
  const timestamp = readUnixTimestamp(trimmed);
  if (timestamp) {
    return {
      kind: "timestamp",
      badge: "UNIX TIMESTAMP",
      summary: `Looks like a Unix timestamp in ${timestamp.unit}: ${timestamp.utc}.`,
      suggestions: suggestionsForTextKind("timestamp"),
    };
  }
  const ip = readIpText(trimmed);
  if (ip) {
    return {
      kind: "ip",
      badge: ip.shape === "address" ? "IP ADDRESS" : ip.shape === "network" ? "IP NETWORK" : "IP RANGE",
      summary: `Looks like an IPv${ip.version} ${ip.shape === "range" ? "address range. Turn it into networks" : `${ip.shape}. See its network, mask and kind`}.`,
      suggestions: suggestionsForTextKind("ip"),
    };
  }

  // 4. Single colour value (HEX, RGB, HSL, OKLCH)
  if (
    /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed) ||
    /^(?:rgba?|hsla?|oklch)\([^)]+\)$/i.test(trimmed)
  ) {
    return {
      kind: "color",
      badge: "COLOR",
      summary: "Looks like a CSS colour value. Convert formats, check contrast or build a palette.",
      suggestions: suggestionsForTextKind("color"),
    };
  }

  // 5. Cron expression (5 space-separated cron fields)
  if (/^(?:[*0-9/,-]+ ){4}[*0-9/,-]+$/.test(trimmed) && /[*/,-]/.test(trimmed)) {
    return {
      kind: "cron",
      badge: "CRON",
      summary: "Looks like a 5-field cron schedule. Translate it into plain English and preview next runs.",
      suggestions: suggestionsForTextKind("cron"),
    };
  }

  // 6. Valid JSON object or array
  if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        return {
          kind: "json",
          badge: "JSON",
          summary: "Valid JSON detected. Format, validate or convert it to CSV, YAML, TOML or TypeScript.",
          suggestions: suggestionsForTextKind("json"),
        };
      }
    } catch {
      // Fall through to JS/CSS/other checks
    }
  }

  // Headers and code that can have markup, colons or braces in them, so they come before those
  if (isEmailHeaders(trimmed)) {
    return {
      kind: "email-headers",
      badge: "EMAIL HEADERS",
      summary: "Looks like the headers of an email. See its route and what the receiving server recorded about the sender.",
      suggestions: suggestionsForTextKind("email-headers"),
    };
  }
  if (isHttpHeaders(trimmed)) {
    return {
      kind: "http-headers",
      badge: "HTTP HEADERS",
      summary: "Looks like HTTP headers. Read what each one does.",
      suggestions: suggestionsForTextKind("http-headers"),
    };
  }
  const diagram = readMermaidKind(trimmed);
  if (diagram) {
    return {
      kind: "mermaid",
      badge: "MERMAID",
      summary: `Looks like a Mermaid diagram: ${diagram}. Draw it and save it as SVG or PNG.`,
      suggestions: suggestionsForTextKind("mermaid"),
    };
  }
  if (isDockerfile(trimmed)) {
    return {
      kind: "dockerfile",
      badge: "DOCKERFILE",
      summary: "Looks like a Dockerfile. Check it for common mistakes.",
      suggestions: suggestionsForTextKind("dockerfile"),
    };
  }
  const graphql = readGraphqlKind(trimmed);
  if (graphql) {
    const suggestions = suggestionsForTextKind("graphql");
    return {
      kind: "graphql",
      badge: "GRAPHQL",
      summary: graphql === "query" ? "Looks like GraphQL. Format it, or check it against a schema." : "Looks like a GraphQL schema. Format it.",
      // The validator checks queries. A schema alone is only its second box.
      suggestions: graphql === "query" ? suggestions : suggestions.filter((s) => s.slug !== "graphql-validator"),
    };
  }

  // 7. SVG / HTML / XML markup
  if (/<svg[\s>]/i.test(trimmed) && /<\/svg>/i.test(trimmed)) {
    return {
      kind: "image-svg",
      badge: "SVG MARKUP",
      summary: "Looks like SVG markup. Optimize, sanitize, recolor, export to PNG or convert to React.",
      suggestions: suggestionsForTextKind("image-svg"),
    };
  }
  if (/^<!doctype\s+html/i.test(trimmed) || /<(?:html|head|body|div|section|article|main|header|footer|table|form|p)\b[^>]*>/i.test(trimmed)) {
    return {
      kind: "html",
      badge: "HTML",
      summary: "Looks like HTML markup. Format, minify or convert it into clean Markdown.",
      suggestions: suggestionsForTextKind("html"),
    };
  }
  if (/^<\?xml\b/i.test(trimmed) || (/^<([A-Za-z_][\w:.-]*)\b[^>]*>[\s\S]*<\/\1>\s*$/.test(trimmed))) {
    return {
      kind: "xml",
      badge: "XML",
      summary: "Looks like XML. Format, validate or convert it to JSON.",
      suggestions: suggestionsForTextKind("xml"),
    };
  }

  // 8. SQL
  if (/^\s*(?:SELECT\b[\s\S]+\bFROM\b|INSERT\s+INTO\b|UPDATE\b[\s\S]+\bSET\b|CREATE\s+TABLE\b|DELETE\s+FROM\b|WITH\b[\s\S]+\bAS\s*\()/i.test(trimmed)) {
    return {
      kind: "sql",
      badge: "SQL",
      summary: "Looks like a SQL query. Format and indent it locally.",
      suggestions: suggestionsForTextKind("sql"),
    };
  }

  // 9. CSS (selector { property: value; })
  if (/[.#@a-zA-Z0-9_\-*:[="'\s,>+~\]]+\{\s*[a-z-]+\s*:\s*[^;{}]+;/m.test(trimmed) && !/\b(?:function|const|let|var|import|export)\b/.test(trimmed)) {
    return {
      kind: "css",
      badge: "CSS",
      summary: "Looks like CSS rules. Beautify or minify the stylesheet locally.",
      suggestions: suggestionsForTextKind("css"),
    };
  }

  // 10. JavaScript / TypeScript
  if (/^\s*(?:import\s+.+\s+from\s+|export\s+(?:default\s+)?(?:function|const|class|interface|type)\s+|(?:async\s+)?function\s+\w+\s*\(|const\s+\w+\s*=|let\s+\w+\s*=)/m.test(trimmed)) {
    return {
      kind: "javascript",
      badge: "JAVASCRIPT",
      summary: "Looks like JavaScript or TypeScript. Format or minify it in a local worker.",
      suggestions: suggestionsForTextKind("javascript"),
    };
  }

  // 11. TOML ([table] + key = value)
  if (/^\s*\[[A-Za-z0-9_.-]+\]\s*$/m.test(trimmed) && /^\s*[A-Za-z0-9_"-]+\s*=\s*.+$/m.test(trimmed)) {
    return {
      kind: "toml",
      badge: "TOML",
      summary: "Looks like TOML configuration. Validate it or convert between TOML and JSON.",
      suggestions: suggestionsForTextKind("toml"),
    };
  }

  // 12. CSV / TSV (at least 2 non-empty lines with matching delimiter counts >= 2)
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length >= 2) {
    for (const delim of [",", "\t", ";"] as const) {
      const counts = lines.slice(0, 6).map((l) => l.split(delim).length);
      if (counts[0]! >= 2 && counts.every((c) => c === counts[0])) {
        return {
          kind: "csv",
          badge: delim === "\t" ? "TSV" : "CSV",
          summary: `Looks like ${lines.length} rows of delimited data. Convert to JSON, Markdown or change delimiters.`,
          suggestions: suggestionsForTextKind("csv"),
        };
      }
    }
  }

  // 13. YAML (multiple `key: value` lines)
  if (lines.length >= 2 && lines.filter((l) => /^\s*(?:-\s+)?[A-Za-z0-9_.-]+\s*:\s*\S*/.test(l)).length >= 2) {
    return {
      kind: "yaml",
      badge: "YAML",
      summary: "Looks like YAML. Validate syntax or convert between YAML and JSON.",
      suggestions: suggestionsForTextKind("yaml"),
    };
  }

  // 14. Markdown (headings, lists, emphasis, links or code fences)
  if (
    /^#{1,6}\s+\S/m.test(trimmed) ||
    /```[\s\S]*```/.test(trimmed) ||
    (/\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(trimmed)) ||
    (lines.length >= 2 && lines.filter((l) => /^\s*(?:[-*+]|\d+\.)\s+\S/.test(l)).length >= 2)
  ) {
    return {
      kind: "markdown",
      badge: "MARKDOWN",
      summary: "Looks like Markdown. Export it as a PDF or Word document, or preview it live.",
      suggestions: suggestionsForTextKind("markdown"),
    };
  }

  // 15. Base64 string (single token, length >= 16, multiple of 4)
  if (/^[A-Za-z0-9+/]{16,}={0,2}$/.test(trimmed) && trimmed.length % 4 === 0) {
    return {
      kind: "base64",
      badge: "BASE64",
      summary: "Looks like Base64-encoded data. Decode or inspect it locally.",
      suggestions: suggestionsForTextKind("base64"),
    };
  }

  return {
    kind: "plain-text",
    badge: "TEXT",
    summary: "Plain text detected. Count words, clean formatting for AI, change case or compare diffs.",
    suggestions: suggestionsForTextKind("plain-text"),
  };
}
