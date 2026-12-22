# Hostile files: inventory, limits, timeouts and safe rendering

Toolwright opens files supplied directly by the visitor inside their browser tab. Because the Content Security Policy
(`connect-src 'self'`) prevents network exfiltration, the primary threats from hostile or malformed files are:

1. **Memory exhaustion or tab freezes** (zip bombs, lying headers, billion-laughs XML entity expansion, deeply nested
   PDF/HTML/JSON/XML trees, multi-hundred-megapixel image decodes, or stalled workers).
2. **Script or markup injection** (active SVG content, HTML/Markdown XSS, phishing `<form>` injection, or reverse
   tabnabbing on links).

This document records every file-parsing path in the repository, its limits, its execution context, and its rendering
safeguards. The wider picture, including who the site defends against, is in [threat-model.md](threat-model.md).

## File parser inventory

| File kind / Tool(s) | Library / Parser | Runs in Worker? | Safety limits (`packages/core/src/file-limits.ts` and tool modules) |
| --- | --- | --- | --- |
| **PDF editing / info / merge / split / watermark / protect** | `pdf-lib` (`packages/core/src/pdf.ts`) | Worker for the tools that move whole pages (`pdf-pages.worker.ts`: a timeout of 120 s without progress, and Cancel ends it) and for compression (`pdf-compress.worker.ts`), else main thread (interactive) | Asks first above 100 MB (50 MB on a small device), max 300 MB per file (`checkOpenSize`). Merge, Split, Extract, Delete, Rotate and Alternate & Mix: max 500 MB per file and 1,000 MB together, 300 MB if the file needs a password, max 5,000 pages (`precheckPdfStructure` checks `/Count` and nesting depth `<= 200` before `PDFDocument.load`). |
| **PDF rasterization / previews / PDF to Images / PDF to Text** | `pdfjs-dist` (`packages/tools/src/shared/pdf-raster.ts`, `/pdfjs/pdf.worker.min.mjs`) | Yes (PDF.js worker, pure JS, no WASM) | Same PDF size/page limits; canvas render capped per tool DPI/scale. |
| **PDF Compression** | `pdf-lib` + `pdf-compress.worker.ts` | Yes (`pdf-compress-client.ts`) | 60 s inactivity timeout (resets on progress); cancel terminates & recreates worker. |
| **Word (.docx) to Markdown** | `mammoth` (`packages/tools/src/shared/docx-markdown.ts`) | Main thread (dynamic `import()`) | `checkArchiveSafety(..., "docx")` inspects Central Directory before Mammoth runs: max 100 MB archive, max 5,000 entries, max 64 MB/entry, max 200 MB uncompressed, max 100× ratio. `externalFileAccess: false`. |
| **Word (.docx) export** | `docx` (`packages/tools/src/shared/word.worker.ts`) | Yes (`word-client.ts`) | 120 s timeout + `AbortSignal` termination. |
| **PowerPoint (.pptx) to Markdown** | `@toolwright/core/zip-files` + `DOMParser` (`packages/tools/src/shared/pptx-reader.ts`) | Main thread | `checkArchiveSafety(..., "pptx")` + sliced `extractZipEntry` on XML/rels parts only: max 100 MB archive, max 500 slides, max 120 MB XML, max 100× ratio, `<!ENTITY>` refused before `DOMParser`. |
| **Unzip Files** | `@toolwright/core/zip-files` (`fflate.Inflate` in `zip-archive.worker.ts`) | Yes (`zip-archive-client.ts`) | Central Directory read first (zero decompression); asks first above 200 MB (100 MB on a small device); max 500 MB archive, 10,000 entries, 256 MB/entry, 512 MB total extracted, 100× ratio; the archive is read in parts and results go to a `Blob` piece by piece; deflate fed in 512 B–64 KB slices stopping on first breach; path traversal stripped; HTML/SVG previewed only as plain text; 45 s inactivity timeout + cancel. |
| **Zip Files** | `@toolwright/core/zip-files` (`fflate` in `zip-archive.worker.ts`) | Yes (`zip-archive-client.ts`) | Asks first above 200 MB (100 MB on a small device); max 500 MB total input, max 10,000 entries; sanitized deduplicated paths; one file is read at a time, in parts; 45 s inactivity timeout (resets on progress) + cancel. |
| **QR Code Scanner** | Native `BarcodeDetector` + lazy `jsqr` (`packages/tools/src/shared/qr-decode.ts`) | Main thread (dynamic `import("jsqr")`) | Max 100 MB image, max 50 MP / 16,384 px per side (`checkImagePixels`), scaled to max 2,048 px on long side before pixel scan, max 12 codes per image; decoded payloads rendered as text only (never auto-navigated). |
| **Raster Images (Compress, Resize, Convert, Crop, Watermark, Compare, EXIF)** | Browser `createImageBitmap` / `<img>` + `canvas` (`packages/tools/src/shared/image.ts`), `exifr` | Main thread (native browser C++ decoders) | Max 100 MB and 50 MP, for Compress, Resize and Convert 200 MB and 100 MP (asks first above 50 MP, 25 MP on a small device); max 16,384 px per side; JPEG, PNG, WebP, GIF and BMP sizes are read from the file header (`picture-size.ts`) and refused before decoding; a canvas over 16 MP is checked so that an empty picture is reported and never saved; object URLs revoked on replace/unmount. |
| **Image to SVG (Tracing)** | `imagetracerjs` (`image-trace.worker.ts`) | Yes (`image-trace-client.ts`) | Max 100 MB and 50 MP (the raster image checks above), then downscaled to `MAX_TRACE_PIXELS` before worker; 45 s timeout + cancel terminates worker. |
| **GIF Maker & GIF Editor** | `omggif` / `gifenc` (`gif.worker.ts`) | Yes (`gif-client.ts`) | GIF: max 200 MB, max 1,000 frames, max 120 MP over all frames, measured before the frames are decoded (asks first above 60 MP, 30 MP on a small device). Pictures: max 100 MB and 50 MP each (the raster image checks above). 60 s inactivity timeout (resets on frame progress) + cancel terminates & recreates worker. |
| **SVG Sanitizer, Optimizer, Editor, SVG to PNG** | `DOMPurify` (`svg-sanitize.ts`), `svgo` (`svg-optimize.worker.ts`), `DOMParser` | Optimizer in Worker (`svg-optimize-client.ts`); sanitizer/preview on main thread (needs DOM) | Max 20 MB SVG, `<!ENTITY>` refused before parsing; optimizer has 45 s inactivity timeout + cancel; previews always render via `<SvgPreview>` (`<img>` blob URL). |
| **HTML to Markdown & Markdown Preview** | `DOMParser`, `marked`, `DOMPurify` (`markdown-sanitize.ts`) | Main thread (needs DOM) | Iterative tree walk (no stack overflow on deep nesting); Markdown preview strips `<script>`, `<form>`, form controls, `<style>`, inline `style`, and sets `rel="noopener noreferrer"` on all links. |
| **Code Formatters (HTML/CSS/JS)** | `prettier`, `csso`, `terser` (`code-format.worker.ts`) | Yes (`code-format-client.ts`) | 30 s timeout + `AbortSignal`; terminates & recreates worker on stall. |
| **OCR (Image to Text, Searchable PDF)** | `tesseract.js` (`/ocr/worker.min.js`) | Yes (`ocr-client.ts`, scoped `/ocr/` WASM path) | Max 100 MB, max 100 pages to read, max 24 MP image; 120 s inactivity timeout (resets on progress) + cancel terminates worker. |
| **Text tools with a text over 1 million characters** | The tool's own `work.ts` in `packages/tools/src/shared/text-work.worker.ts` | Yes (`text-work-client.ts`); on the main thread when the worker cannot be loaded | Max 50 MB file, 20 MB in the tools with a `TextSource`, SQL, HTML and the tools without background work; formatting SQL max 3 MB; 120 s timeout + a new text or option terminates worker. The page shows only the first 100,000 characters. |
| **HEIC to JPG** | Native `createImageBitmap` first; fallback `libheif-js` (`/heic/worker.js`) | Yes (`heic-decode.ts`, scoped `/heic/` WASM path) | ISO BMFF `ftyp` precheck before decode; max 100 MB, max 50 MP / 16,384 px per side checked before pixel buffer allocation, max 100 files per batch (asks first above 50, 25 on a small device); 60 s inactivity timeout + cancel terminates worker; bounded ISO BMFF EXIF extraction (max 2 MB, zero external data references). |

### Why some parsers remain on the main thread

- **Browser DOM / Canvas / `createImageBitmap` / `DOMParser` / `DOMPurify`:** SVG sanitization, Markdown sanitization,
  HTML-to-Markdown, PPTX XML parsing, and interactive canvas editing (Crop, Watermark) require the browser DOM or 2D
  canvas APIs. Each enforces strict size, pixel, nesting, or entity-expansion limits *before* parsing.
- **Interactive `pdf-lib` edits and `mammoth` (.docx):** These run on demand after `precheckPdfStructure` or
  `checkArchiveSafety` has already rejected oversized, deeply nested, or zip-bomb files in milliseconds.

## Generated SVG and HTML rendering rules

- **No tool passes user-influenced SVG to `dangerouslySetInnerHTML`.** QR Code Generator, Data Matrix Generator,
  PDF417 Generator, Mermaid Editor, Image to SVG, SVG Optimizer, SVG Editor, SVG Sanitizer, SVG Recolor, SVG Path Tools
  and SVG Shape Generator all display SVGs through `packages/tools/src/shared/svg-preview.tsx` (`<img src="blob:...">`),
  which browsers isolate from scripts and external subresources.
- **Markdown Preview** is the only tool using `dangerouslySetInnerHTML`, strictly on output returned by
  `sanitizeMarkdownHtml()` (`packages/tools/src/shared/markdown-sanitize.ts`).
- `packages/tools/tests/hostile-files.test.ts` scans every `packages/tools/src/tools/*/Tool.tsx` to enforce this rule in
  CI.
