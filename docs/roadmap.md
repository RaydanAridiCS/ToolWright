# Roadmap

Ideas we'd love help with, roughly ordered by value. Vote on the [request board](https://toolwright.com/requests) or open an issue to claim one. Anything here must keep the core promise: **no tool input leaves the device**.

## Tools people ask for

- **Audio and video** — Video to GIF is built: it plays the file in the browser's own video player and copies frames, with no FFmpeg and no WebAssembly. Still open: trimming, converting and compressing audio and video in the browser (WebAssembly FFmpeg). It must be bundled locally (the CSP forbids loading it from a CDN) and lazy-loaded.
- **Image background remover** — a small on-device model.
- **JSON** — JSON diff, three-way JSON merge, the JSON Schema generator, the JSON Schema validator (drafts 4–2020-12, via `@cfworker/json-schema`) and the JSONPath tester are built.
- **HEIC → JPG** — built (tries the browser's own decoder first, falls back to a scoped `/heic/` libheif worker only when needed, strips EXIF by default with an option to keep EXIF, batch ZIP). The favicon pack generator, the Mermaid diagram editor, the APNG Maker, the animated GIF maker and editor, Video to GIF, and ten SVG tools (optimizer, editor, sanitizer, data URI, React, paths, recolor, shapes, SVG to PNG, image tracing) are built. Still open for SVG: an icon-sprite builder and SVG to PDF/ICO.
- **OCR** — Image to Text (OCR) and Searchable PDF (OCR) are built (local English and Arabic recognition for images and scanned PDFs, up to 100 MB and 100 pages). Still open: additional OCR languages.
- **Text** — text-to-speech preview using the Web Speech API is built. Readability scores and HTML → Markdown are built; Markdown → HTML is the Markdown Previewer's HTML tab.
- **Markdown for AI** — a Markdown section for people who paste documents into AI chats. Built: AI Token Counter (o200k, counted in a worker), PDF to Markdown (headings, lists and tables from the PDF to Word layout, repeated headers and footers removed, OCR for scans), Word to Markdown (Mammoth, then the HTML to Markdown converter), Markdown to PDF (laid out with pdf-lib: bookmarks, links, tables that break across pages) and Markdown to Word (Word heading styles and lists, right-to-left text), and HTML to Markdown, CSV to Markdown and Markdown Preview moved into it; HTML to Markdown shows the measured token count before and after. JSON to Markdown Table (compared with the minified JSON) and Clean Text for AI (broken lines, hyphenation, running headers and footers, page numbers, invisible characters) are built too, and a Markdown Table Generator (grid, alignment, spreadsheet paste, load an existing table). Image to Markdown (OCR word positions laid out like a PDF page, pasted screenshots) and PowerPoint to Markdown (slide order, nested and numbered bullets, tables, speaker notes) complete the planned set. Token savings are only ever shown as measured on the user's own text, never claimed: against plain text from a PDF, Markdown can be slightly larger. Not planned: URL to Markdown (a browser cannot read other sites without a server) and Excel via the npm `xlsx` package (that copy is frozen at a version with CVE-2023-30533).
- **Developer** — GraphQL formatter, Dockerfile linter, YAML validator, fetch → cURL, the XML formatter and converter, the IP and subnet calculator, the JSON Schema validator, the TOML validator and the GraphQL query-against-schema validator are built. Still open: a `docker-compose` / Kubernetes manifest checker (needs schemas bundled locally) and XSD validation for XML.
- **Image editing** — Crop, Rotate & Flip (including a circular or rounded cut for avatars), Watermark & Add Text to Image (draggable text boxes, single or tiled text/logo watermarks, batch ZIP), Compress to Target Size (quality bisection under a kilobyte limit, with downscale rounds) and Compare Two Images (overlay, side by side and difference map) are built. Perspective correction is built for sheets of paper (Photo to Scanned PDF). Still open: freehand shapes.
- **Generators** — the Barcode Generator (Code 128, EAN-13, EAN-8, UPC-A, UPC-E, Code 39, Code 93, Codabar, Interleaved 2 of 5, ITF-14), the Data Matrix generator and the PDF417 generator are built.
- **Calculators** — unit price comparison, BMI (with honest caveats), the meeting time planner, mortgage affordability and the salary/hourly converter are built.
- **PDF** — Sign PDF (visual signatures), PDF to Images, PDF to Text, PDF to Word (with optional English and Arabic OCR), Searchable PDF (OCR), Extract PDF Images, Crop PDF, Remove Blank Pages, Compare PDFs, Fill PDF Form, Redact PDF, Add Header and Footer to PDF (with Bates numbering), Protect PDF (AES-256), Unlock PDF and Edit PDF (text, changing existing lines, pictures, signatures, highlights, whiteout, shapes and freehand) are built, and every PDF tool asks for the password of a protected file. A certificate-based digital signature is a separate, larger job that needs a security review. Compress PDF follow-ups: recompress lossless images that are clearly photographs, and let Smallest file keep selectable text with an invisible text layer. Merge PDF has per-file page ranges, a single-page grid across files, bookmarks per file and kept forms; Split PDF splits at clicked points, at bookmarks, by file size and into odd and even pages. Extract PDF Pages and Delete PDF Pages both show page previews. N-up PDF, PDF Booklet Maker and Resize PDF Pages are built. Insert PDF Pages, Alternate & Mix PDF, Flatten PDF, Grayscale PDF and Sanitize PDF are built too. Text on pages covers Latin, Cyrillic and Greek (Watermark, Fill PDF Form, Sign PDF date line, Add Header and Footer, Edit PDF). Arabic and Hebrew, joined and set right to left as selectable text, work in Watermark, Edit PDF's new text boxes, Fill PDF Form (typed text and values in text fields) and Markdown to PDF (right-to-left paragraphs, lists, quotes and tables) (task 031, [research/rtl-pdf-text.md](research/rtl-pdf-text.md)); Hebrew has not been checked by a Hebrew reader. Still open for right-to-left text: editing existing Arabic or Hebrew lines in Edit PDF, the other PDF tools, and copy order of mixed-direction lines, which depends on the PDF reader. Chinese, Japanese, Korean and Indic scripts, and Cyrillic or Greek values inside form fields, are still open.

## Search and discovery

Queries people type where Toolwright has a tool with thin coverage, or no tool. None of these is built; each would need a page that is accurate and better than what exists.

- **No tool yet:** image background remover, and audio and video conversion (Video to GIF is built). Word to PDF, HEIC to JPG, PDF to Word, OCR for scans (Image to Text and Searchable PDF), text-to-speech preview, Data Matrix and PDF417 codes are built.
- **Features searchers ask for that exist less than they should:** compress to a target size ("compress PDF to 100 KB") is now built for both images (Compress to Target Size) and PDFs (Compress PDF's Target size goal).
- **More guides worth writing when they can be made accurate:** how to sign a PDF without uploading it, how to convert PDF pages to images and what DPI to use, how to read a JWT safely, regex cheat sheet for the JavaScript engine.
- **Internationalisation:** hreflang and translated pages are deliberately not started. A later opportunity once the English pages have settled.
- **After launch:** replace the estimated volume and difficulty in `docs/keyword-map.md` with real queries from Search Console and Bing Webmaster Tools, and rewrite the titles of pages that get impressions but few clicks.

## Platform improvements

- Publish `@toolwright/core` to npm as a standalone, tree-shakeable library with its own README and examples.
- Dropping `'unsafe-inline'` from `script-src`: investigated in task 037 and kept for now. Next.js 16 puts each page's payload in inline scripts, so only a nonce works, and a nonce makes every page dynamic and uncacheable at the CDN. That trade is the owner's decision. Measurements in [security/csp.md](security/csp.md).
- Precache every tool chunk for fully-offline use after install (opt-in, with a size indicator).
- Keyboard shortcut help dialog and per-tool shortcuts.
- Localized UI and tool help text (i18n).
- Embeddable tool widgets (`<iframe>`-free, web-component based) for blogs and docs.
- Visual regression tests (Playwright screenshots) for the highest-traffic tools.
- Tool usage ideas surfaced locally ("Because you used X…") using only on-device data.

## Quality

- More real-world fixtures for the image-metadata and PDF tools (rotated JPEGs, encrypted PDFs, huge files).
- Streaming/worker-based processing for very large files to keep the UI responsive (Web Workers).
- Screen-reader walkthroughs documented per tool category.
- Performance budgets: fail CI if a tool's JS exceeds an agreed size.

## Not planned

- User accounts, cloud storage or server-side processing of user files.
- Advertising or third-party tracking.
- Features that require sending user input to an API.
