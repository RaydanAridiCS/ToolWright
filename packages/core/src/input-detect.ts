/**
 * Pure local content detector for the home page's "Drop anything" intake box.
 * Inspects file magic bytes, extensions, MIME types or pasted text without any DOM or network access,
 * and suggests the best matching Toolwright tools.
 */

export type DetectedInputKind =
  | "pdf"
  | "image-raster"
  | "image-gif"
  | "image-heic"
  | "image-svg"
  | "word-docx"
  | "word-legacy-doc"
  | "zip"
  | "jwt"
  | "curl"
  | "json"
  | "csv"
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
  | "plain-text"
  | "mixed-files"
  | "unknown-file";

export interface SuggestedTool {
  slug: string;
  label: string;
  note: string;
  /** True when clicking opens the tool with the dropped file(s) already loaded in tab memory. */
  handoff: boolean;
}

export interface DetectedInput {
  kind: DetectedInputKind;
  /** Short uppercase stamp label, e.g. "PDF", "JPEG IMAGE", "JSON". */
  badge: string;
  /** Plain-English summary of what was detected. */
  summary: string;
  /** Ordered tool recommendations (best match first). */
  suggestions: SuggestedTool[];
}

export interface DroppedFileProbe {
  name: string;
  type: string;
  size: number;
  /** First 32–64 bytes of the file for magic-byte sniffing. */
  head?: Uint8Array;
  /** Optional UTF-8 text prefix (e.g. first 4 KB) for text/code files. */
  textSample?: string;
}

const ASCII = new TextDecoder("ascii", { fatal: false });

function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function sniffMagic(head?: Uint8Array): DetectedInputKind | null {
  if (!head || head.length < 4) return null;
  // %PDF-
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return "pdf";
  // PNG
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "image-raster";
  // JPEG
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image-raster";
  // GIF87a / GIF89a
  if (head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x38) return "image-gif";
  // BMP
  if (head[0] === 0x42 && head[1] === 0x4d) return "image-raster";
  // WebP: RIFF....WEBP
  if (
    head.length >= 12 &&
    head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
  ) {
    return "image-raster";
  }
  // ISO BMFF (HEIC / HEIF / AVIF): ....ftyp<brand>
  if (head.length >= 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) {
    const brand = ASCII.decode(head.subarray(8, Math.min(head.length, 24))).toLowerCase();
    if (/heic|heix|hevc|hevx|mif1|msf1/.test(brand)) return "image-heic";
    if (/avif|avis/.test(brand)) return "image-raster";
  }
  // Legacy OLE2 Compound Document (.doc / .xls / .ppt)
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) return "word-legacy-doc";
  // ZIP magic (could be .zip or .docx — caller disambiguates by extension)
  if (head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07)) return "zip";

  return null;
}

function classifySingleFile(file: DroppedFileProbe): { kind: DetectedInputKind; label: string } {
  const ext = extOf(file.name);
  const mime = (file.type || "").toLowerCase().split(";")[0]?.trim() ?? "";
  const magic = sniffMagic(file.head);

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
  if (
    ext === "docx" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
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
  if (ext === "xml" || mime === "application/xml" || mime === "text/xml") return { kind: "xml", label: "XML" };
  if (ext === "yaml" || ext === "yml") return { kind: "yaml", label: "YAML" };
  if (ext === "toml") return { kind: "toml", label: "TOML" };
  if (ext === "html" || ext === "htm" || mime === "text/html") return { kind: "html", label: "HTML" };
  if (ext === "css" || mime === "text/css") return { kind: "css", label: "CSS" };
  if (["js", "mjs", "cjs", "jsx", "ts", "tsx"].includes(ext)) return { kind: "javascript", label: "JavaScript" };
  if (ext === "sql") return { kind: "sql", label: "SQL" };
  if (ext === "md" || ext === "markdown" || ext === "mdown") return { kind: "markdown", label: "Markdown" };

  // Fallback to sniffing UTF-8 text content if provided
  if (file.textSample && file.textSample.trim().length > 0) {
    const textGuess = detectPastedText(file.textSample);
    if (textGuess) return { kind: textGuess.kind, label: textGuess.badge };
  }

  if (ext === "txt" || mime.startsWith("text/")) return { kind: "plain-text", label: "Text file" };
  return { kind: "unknown-file", label: ext ? `.${ext.toUpperCase()} file` : "File" };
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
            { slug: "images-to-pdf", label: "Images to PDF", note: "Combine images into one PDF document", handoff: false },
          ]
        : [
            { slug: "image-compressor", label: "Image Compressor", note: "Shrink size with live quality preview", handoff: true },
            { slug: "image-converter", label: "Image Converter", note: "Convert between JPG, PNG and WebP", handoff: true },
            { slug: "image-crop", label: "Crop & Rotate Image", note: "Crop, rotate, flip or make a round cut", handoff: true },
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
    case "zip":
      return [
        { slug: "unzip-files", label: "Unzip Files", note: "Inspect contents and extract safely", handoff: true },
        { slug: "encrypt-file", label: "Encrypt & Decrypt File", note: "Password-encrypt the archive locally", handoff: false },
      ];
    case "mixed-files":
    case "unknown-file":
      return [
        { slug: "zip-files", label: "Zip Files", note: multi ? `Bundle all ${count} files into one ZIP` : "Compress into a ZIP archive", handoff: true },
        { slug: "encrypt-file", label: "Encrypt & Decrypt File", note: "Password-encrypt with AES-256-GCM", handoff: false },
        { slug: "hash-generator", label: "Hash Generator", note: "Compute SHA-256 or SHA-512 checksums", handoff: false },
      ];
    default:
      return suggestionsForTextKind(kind);
  }
}

function suggestionsForTextKind(kind: DetectedInputKind): SuggestedTool[] {
  switch (kind) {
    case "jwt":
      return [
        { slug: "jwt-decoder", label: "JWT Decoder", note: "Inspect header, payload and expiry locally", handoff: false },
        { slug: "base64-encoder", label: "Base64 Encoder & Decoder", note: "Decode raw Base64URL segments", handoff: false },
      ];
    case "curl":
      return [
        { slug: "curl-to-fetch", label: "cURL to Fetch", note: "Turn cURL flags into clean JS fetch()", handoff: false },
        { slug: "url-parser", label: "URL Parser", note: "Break down the request URL parameters", handoff: false },
      ];
    case "json":
      return [
        { slug: "json-formatter", label: "JSON Formatter", note: "Pretty-print, validate or minify JSON", handoff: false },
        { slug: "json-csv-converter", label: "JSON ↔ CSV Converter", note: "Convert JSON arrays to CSV spreadsheets", handoff: false },
        { slug: "json-yaml-converter", label: "JSON ↔ YAML Converter", note: "Convert JSON into clean YAML", handoff: false },
        { slug: "json-to-typescript", label: "JSON to TypeScript", note: "Generate TypeScript interfaces", handoff: false },
        { slug: "toml-validator", label: "TOML Validator", note: "Convert JSON objects to TOML", handoff: false },
      ];
    case "csv":
      return [
        { slug: "json-csv-converter", label: "JSON ↔ CSV Converter", note: "Convert CSV rows into JSON objects", handoff: false },
        { slug: "csv-to-markdown", label: "CSV to Markdown Table", note: "Turn CSV into a Markdown table", handoff: false },
        { slug: "csv-delimiter-converter", label: "CSV Delimiter Converter", note: "Switch between comma, semicolon and tab", handoff: false },
      ];
    case "image-svg":
      return [
        { slug: "svg-optimizer", label: "SVG Optimizer", note: "Minify SVG markup cleanly", handoff: false },
        { slug: "svg-sanitizer", label: "SVG Sanitizer", note: "Strip scripts and unsafe handlers", handoff: false },
        { slug: "svg-to-png", label: "SVG to PNG", note: "Render SVG to crisp PNG", handoff: false },
        { slug: "svg-to-react", label: "SVG to React", note: "Convert SVG into JSX/TSX", handoff: false },
      ];
    case "html":
      return [
        { slug: "html-formatter", label: "HTML Formatter & Minifier", note: "Format or minify HTML safely", handoff: false },
        { slug: "html-to-markdown", label: "HTML to Markdown", note: "Convert HTML markup into clean Markdown", handoff: false },
      ];
    case "xml":
      return [
        { slug: "xml-formatter", label: "XML Formatter", note: "Format, minify, validate or convert to JSON", handoff: false },
      ];
    case "css":
      return [
        { slug: "css-formatter", label: "CSS Formatter & Minifier", note: "Beautify or minify stylesheets", handoff: false },
      ];
    case "javascript":
      return [
        { slug: "javascript-formatter", label: "JavaScript Formatter & Minifier", note: "Format or minify JS with Terser", handoff: false },
      ];
    case "sql":
      return [
        { slug: "sql-formatter", label: "SQL Formatter", note: "Indent queries across SQL dialects", handoff: false },
      ];
    case "toml":
      return [
        { slug: "toml-validator", label: "TOML Validator", note: "Validate TOML and convert to JSON", handoff: false },
      ];
    case "yaml":
      return [
        { slug: "yaml-validator", label: "YAML Validator", note: "Check syntax and flag YAML pitfalls", handoff: false },
        { slug: "json-yaml-converter", label: "JSON ↔ YAML Converter", note: "Convert YAML to formatted JSON", handoff: false },
      ];
    case "markdown":
      return [
        { slug: "markdown-to-pdf", label: "Markdown to PDF", note: "Turn Markdown into a selectable PDF", handoff: false },
        { slug: "markdown-to-word", label: "Markdown to Word", note: "Export Markdown as an editable .docx", handoff: false },
        { slug: "markdown-preview", label: "Markdown Preview", note: "Preview rendered Markdown side by side", handoff: false },
      ];
    case "url":
      return [
        { slug: "url-parser", label: "URL Parser", note: "Inspect protocol, host and query params", handoff: false },
        { slug: "url-cleaner", label: "URL Cleaner", note: "Strip tracking parameters (utm_, fbclid)", handoff: false },
        { slug: "qr-code-generator", label: "QR Code Generator", note: "Turn this link into a scannable QR code", handoff: false },
      ];
    case "color":
      return [
        { slug: "color-converter", label: "Color Converter", note: "Convert between HEX, RGB, HSL and OKLCH", handoff: false },
        { slug: "contrast-checker", label: "Contrast Checker", note: "Check WCAG AA/AAA text contrast", handoff: false },
        { slug: "palette-generator", label: "Palette Generator", note: "Build matching shades and harmonies", handoff: false },
      ];
    case "cron":
      return [
        { slug: "cron-explainer", label: "Cron Explainer", note: "Read the schedule in plain English", handoff: false },
      ];
    case "base64":
      return [
        { slug: "base64-encoder", label: "Base64 Encoder & Decoder", note: "Decode or encode Base64 text", handoff: false },
        { slug: "hash-generator", label: "Hash Generator", note: "Compute SHA-256 and other digests", handoff: false },
      ];
    default:
      return [
        { slug: "word-counter", label: "Word Counter", note: "Count words, characters and reading time", handoff: false },
        { slug: "clean-text-for-ai", label: "Clean Text for AI", note: "Strip formatting noise and count tokens", handoff: false },
        { slug: "case-converter", label: "Case Converter", note: "Switch between camelCase, Title Case and more", handoff: false },
        { slug: "text-diff", label: "Text Diff", note: "Compare two blocks of text line by line", handoff: false },
      ];
  }
}

/** Detect the type of one or more dropped files and return ordered tool recommendations. */
export function detectDroppedFiles(files: readonly DroppedFileProbe[]): DetectedInput | null {
  if (files.length === 0) return null;

  const classified = files.map((f) => classifySingleFile(f));
  const first = classified[0]!;
  const allSameKind = classified.every((c) => c.kind === first.kind);

  if (files.length === 1) {
    const suggestions = suggestionsForFileKind(first.kind, 1);
    const hasHandoff = suggestions.some((s) => s.handoff);
    return {
      kind: first.kind,
      badge: first.label.toUpperCase(),
      summary:
        first.kind === "word-legacy-doc"
          ? "Pre-2007 .doc files cannot be converted directly. Save as .docx in Word or LibreOffice first."
          : hasHandoff
            ? `Detected ${first.label}. Pick a tool — your file opens already loaded.`
            : `Detected ${first.label}. Pick a matching tool to open.`,
      suggestions,
    };
  }

  if (allSameKind) {
    const suggestions = suggestionsForFileKind(first.kind, files.length);
    const hasHandoff = suggestions.some((s) => s.handoff);
    return {
      kind: first.kind,
      badge: `${first.label.toUpperCase()} · ${files.length} FILES`,
      summary: hasHandoff
        ? `Detected ${files.length} ${first.label} files. Pick a tool — they open already loaded.`
        : `Detected ${files.length} ${first.label} files. Pick a matching tool.`,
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

/** Detect what kind of text/code/token was pasted and recommend matching tools. */
export function detectPastedText(raw: string): DetectedInput | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. JWT: three base64url segments starting with eyJ
  if (/^eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*$/.test(trimmed)) {
    return {
      kind: "jwt",
      badge: "JWT TOKEN",
      summary: "Looks like a JSON Web Token. Inspect its header and claims locally without sending it anywhere.",
      suggestions: suggestionsForTextKind("jwt"),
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

  // 3. Single URL
  if (/^https?:\/\/\S+$/i.test(trimmed) && !/\s/.test(trimmed)) {
    return {
      kind: "url",
      badge: "URL",
      summary: "Looks like a web address. Inspect parameters, strip trackers or generate a QR code.",
      suggestions: suggestionsForTextKind("url"),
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
