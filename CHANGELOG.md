# Changelog

All notable changes to Toolwright. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Improved: longer scans, documents and texts

- **Image to Text and Searchable PDF read up to 100 pages and 100 MB** (30 and 30 before). The time left is shown after
  the first pages, and you can stop at any time and keep the finished pages. This also works for scans in PDF to Word and
  PDF to Markdown. When only some pages of a PDF are scans, only those count.
- **PDF to Word, PDF to Markdown and PDF to Excel** take 300 pages and 100 MB (100 and 30 before). **PDF to Images** makes
  1,000 pictures in one run (500 before) and **PDF to Text** reads 5,000 pages (2,000 before).
- **Word to PDF, Word to Markdown and PowerPoint to Markdown** take files of up to 100 MB (30, 30 and 50 before).
- **Text tools open files of up to 50 MB** (20 before): JSON, CSV, YAML, XML, GraphQL, Base64, Clean Text for AI and the
  Markdown tables. A text over 1 million characters is worked on beside the page, which shows its beginning; copying and
  downloading use all of it. Until now such a text stopped the page for seconds.
- **Word Counter, Hidden Character Finder, Hide Private Data, AI Writing Signs and Suspicious Link Checker** open text
  files of up to 20 MB (5 before).
- **The box on the home page** takes 50 files at a time (25 before) and hands on files of any size without copying them.
- Fixed: a recognized text or a Markdown result with many short lines could stop Chromium browsers for many seconds.
  Very long CSV and JSON files failed as Markdown tables.

### Improved: bigger pictures, GIFs, videos, sound files and archives

- **Encrypt File** takes files of up to 1 GB (250 MB before), **Hash Generator** 500 MB (200 MB before), **Zip Files** and
  **Unzip Files** 500 MB (250 MB before) and 10,000 files. They need less memory than before, and the page stays usable
  while they work. A ZIP job that takes longer than 45 seconds is no longer stopped.
- **Image Compressor, Converter and Resizer** take pictures of up to 200 MB and 100 megapixels (100 MB and 50 before) and
  ask first above 50. The mode that aims at a file size stays at 50 megapixels.
- **HEIC to JPG** and **Watermark Image** take 100 files at a time (50 before). **GIF Maker**, **Image to SVG** and **QR
  Code Scanner** take pictures of up to 100 MB.
- **GIF Editor** takes 200 MB and 1,000 frames, **Video to GIF** videos of up to 2 GB and 600 frames, and **Audio
  Trimmer** 300 MB.
- **A picture that is too large is refused before it is opened,** because its size is read from the start of the file. On
  phones, a result that the browser left blank is now reported instead of saved.
- Encrypted files and messages made before this change still open.

### Improved: PDFs of up to 500 MB, with less memory

- **Merge, Split, Extract, Delete, Rotate and Alternate & Mix take PDFs of up to 500 MB** (300 MB before). Merge and
  Alternate & Mix take up to 1,000 MB together. The Page Organizer, Insert and PDFs that need a password stay at 300 MB.
- **The work runs beside the page** in these eight tools, so it can still be scrolled and clicked. Longer jobs show their
  progress and can be cancelled.
- **Less memory:** a file is no longer copied at every step, previews read only what they need or close while a job runs,
  and Split puts its ZIP together only when you download it.
- Pressing Enter twice in the password field of a protected PDF no longer opens it twice.

### Added: Test Data Generator

- **New tool: `/tools/test-data-generator`.** Makes up to 100,000 rows of invented names, emails, phone numbers,
  addresses, dates, numbers, choices, texts and UUIDs as JSON, CSV, or SQL inserts for PostgreSQL, MySQL, SQLite and SQL
  Server. The columns can be guessed from a JSON sample or a `CREATE TABLE` statement.
- **The same rows again:** the link holds the columns and a seed, so everyone who opens it gets the same file.

### Added: 2FA Code Generator

- **New tool: `/tools/2fa-code-generator`.** Makes the current and the next code from a setup key, an `otpauth://` link or
  a picture of the QR code, with SHA-1, SHA-256 or SHA-512, six to eight digits and any period. For testing it makes a
  random key with its QR code, and it checks a code and says how far a clock is off. The key is neither stored nor put
  into the address.

### Added: Certificate Decoder

- **New tool: `/tools/certificate-decoder`.** Reads certificates, chains and signing requests in PEM or DER, and shows the
  names, the days left, the key, the signature, the usage and the SHA-256 fingerprint. It puts a chain in order, says
  which link is missing or does not fit, and compares the key of a certificate with the key of a request.
- **A private key** that is pasted or dropped is taken off the page and not read.

### Added: Compare .env Files

- **New tool: `/tools/compare-env-files`.** Compares two to six files by name and shows what is missing, empty, different
  or the same, with every value hidden until you ask. It points out repeated names, spaces around the equals sign,
  missing quotes and placeholders, makes a `.env.example` without values, and converts a file to JSON or Docker Compose.

### Added: HAR Viewer and Cleaner

- **New tool: `/tools/har-viewer`.** Lists the requests of a HAR file with their headers, bodies and timing, filters and
  searches them, and copies one as cURL. It finds cookies, authorization headers, tokens and passwords, and saves a copy
  in which they are replaced or removed. Whole hosts and all bodies can be left out as well.
- Hide Private Data and this tool share one list of key formats.

### Added: CV Maker

- **New tool: `/tools/cv-maker`.** A form with contact, summary, work, education, skills, languages and links, and the
  pages of the PDF beside it while you write. Sections can be moved, renamed and left out. A4 or Letter, two layouts,
  and no page ends between a heading and its text.
- **Text that can be read:** one column of real text in reading order, in Latin, Cyrillic, Greek, Arabic and Hebrew.
- **Nothing is kept unless you ask:** save the CV as a file and open it again, or turn on a draft in this browser. The
  draft is on `/your-data` too, where you can see, move and delete it.

### Added: Subtitle Converter and Shifter

- **New tool: `/tools/subtitle-converter`.** Turns SRT into WebVTT and back, or into plain text, and lists what a format
  cannot hold before it is left out. Shifts all times, or stretches them between two points. Finds overlaps, empty
  subtitles and text that goes by too fast, repairs what can be repaired without a loss, and edits words and times.
- **Old files:** a file that is not UTF-8 shows its first lines in 13 older encodings, so you can choose the right one.
- **Home page box:** a dropped subtitle file and pasted subtitles can be opened in it.

### Added: CSV Viewer and Cleaner

- **New tool: `/tools/csv-viewer`.** Opens a CSV file as a table that can be sorted, searched and filtered, hides and
  reorders columns, and shows how many different values each column has. It removes duplicates, empty rows and columns,
  and spaces around values; each step says how many rows it changed and can be undone. Every value stays text.
- **Home page box:** a dropped CSV file and pasted rows can be opened in it.
- **Compare Two CSV Files** now also reports letters that were saved in the wrong encoding, and lets you choose the
  letters of a file that is not UTF-8.

### Added: Compare Two CSV Files

- **New tool: `/tools/compare-csv`.** Matches the rows of two CSV files by a key column and shows what was added, removed
  or changed, with old and new values. Row order, column order and separators may differ. Keys that come more than once
  are reported and not matched by guessing. The rows stay in a worker, and only those on screen are drawn.

### Added: Password Strength Checker

- **New tool: `/tools/password-strength-checker`.** Shows how easy a password is to guess and which part is weak: common
  passwords, names, words, dates, keyboard rows, repeats and swapped letters. Times are ranges with the assumption next
  to them. The password stays on the page. It cannot tell whether a password has leaked, and the page says so.
- New dependencies: `@zxcvbn-ts/core`, `@zxcvbn-ts/language-common` and `@zxcvbn-ts/language-en` (MIT), and
  `wordlist-english` (MIT, words from SCOWL). They load on demand. Lists with other terms are left out.

### Added: pages for one paper size

- **Five pages for changing the paper size of a PDF:** `/convert/pdf-to-a4`, `/convert/a3-to-a4-pdf`, `/convert/a4-to-a5-pdf`, `/convert/letter-to-a4-pdf` and `/convert/a4-to-letter-pdf`. Each opens Resize PDF Pages with the paper already chosen, and shows the scale, the strip left empty and what each setting cuts off in millimetres.

### Added: two guides, and clearer pages

- **New guide: `/guides/how-to-resize-a-pdf`.** Tells apart a new paper size and a smaller file, with the short way to do each.
- **New guide: `/guides/how-to-make-a-gif-shorter`.** Cutting frames or playing faster, and what each does to the length and the file size, measured on a test GIF.
- The guide to merging PDFs without uploading them has a section for Android phones and iPhones.
- Resize PDF Pages and Compress PDF say at the top which kind of resizing they do, and link to each other.
- Tool pages show up to six related tools instead of four.
- The Data Matrix page said that 3,116 letters fit. That is the limit for digits; for letters it is 2,335.

### Added: four tools for photos and paper

- **New tool: `/tools/hide-part-of-image`.** Covers parts of a screenshot or photo with solid color or large pixels, with several pictures at once. It can find lines of text on your device and offer to cover them. The covered pixels are replaced in the saved file, and a test reads the file to check it.
- **New tool: `/tools/combine-images`.** Puts pictures side by side, one below the other or in a grid, with space and a background color. For screenshots of one long page it finds the repeated part, shows where the two meet, and leaves it out when you say so. It shows the final size first and offers a smaller one when a browser could not draw it.
- **New tool: `/tools/passport-photo-maker`.** Crops a photo to one of ten official sizes or your own, and measures the head on the print. Each size links to its official page with the day it was read. Saves one photo at 300 or 600 dpi, or a sheet with cutting marks for 10 × 15 cm, A4 or Letter as PDF or JPEG. The office that receives the photo decides whether it is accepted.
- **New tool: `/tools/photo-to-scanned-pdf`.** Straightens photos of paper from four corners, evens out the light, and saves the pages in color, gray or black and white as one A4 or Letter PDF. Corners are suggested when the edges are clear. It cannot flatten a curved book page.

### Added: five tools for suspicious messages and files

- **New tool: `/tools/suspicious-link-checker`.** Shows the domain that decides where a link goes and the tricks in its address, without opening it.
- **New tool: `/tools/scam-message-checker`.** Marks the signs of a scam in an English message, checks its links without opening them, and says what to do next. No score, and a message without signs can still be a scam.
- **New tool: `/tools/email-header-analyzer`.** Shows the route of an email, the recorded SPF, DKIM and DMARC results, and which lines a sender can forge. It asks no server, so it reports what was recorded and does not check a signature itself.
- **New tool: `/tools/file-type-checker`.** Names what a file really is from its first bytes and marks names that hide a program. It is not a virus scan.
- **New tool: `/tools/excel-to-csv`.** Turns the sheets of an .xlsx workbook into CSV, TSV or JSON, and warns about long numbers that Excel already cut, formulas without a saved result, and texts that could run as a formula.

### Added: five tools for AI texts and pictures

- **New tool: `/tools/hidden-character-finder`.** Shows zero-width characters, unusual spaces, look-alike letters and messages written in invisible characters, and cleans the ones you choose.
- **New tool: `/tools/ai-text-to-word`.** Copies an AI answer as formatted text for Word, Google Docs or an email, or as plain text without the marks.
- **New tool: `/tools/hide-private-data`.** Replaces email addresses, card numbers, keys and the names you add with placeholders before you paste a text into an AI chat, and puts the real values back into the answer. The page lists what it can miss.
- **New tool: `/tools/ai-image-checker`.** Reads the labels in a picture that say whether AI made or edited it. It does not check signatures and cannot see an invisible watermark, so no label proves nothing.
- **New tool: `/tools/ai-writing-signs`.** Marks chat leftovers, hidden characters and stock phrases in an English draft, each with a reason. No score and no verdict.

### Added: tools for documents, photos, video and sound

- **New tool: `/tools/word-to-pdf`.** Turns .docx files into PDFs with selectable text, headings, lists, simple tables, pictures, links and bookmarks. The text is laid out again, so exact fonts, columns, headers and footers are not kept.
- **New tool: `/tools/pdf-to-excel`.** Finds aligned tables in a PDF, lets you check and correct the columns, and saves CSV or Excel files. Leading zeros stay.
- **New tool: `/tools/heic-to-jpg`.** Converts iPhone HEIC photos to JPG or PNG, many at once, and removes the location data unless you keep it.
- **New tool: `/tools/video-to-gif`.** Makes an animated GIF from a part of a video that your browser can play.
- **New tool: `/tools/audio-trimmer`.** Cuts a recording, changes its volume, fades it in and out, and saves it as WAV. It does not write MP3.

### Added: contact page, problem reports and your saved data

- **Contact page.** `/contact` says where to report a broken tool, suggest a new one, report a security problem in private, or ask about work. Write to support@toolwright.com about a problem and to hello@toolwright.com about anything else. Nothing on the page sends anything by itself.
- **Report a problem.** Every tool page and the page shown after a crash have a link that opens a short report. You read it, change it and send it yourself by email or with a GitHub account. It holds the page, the browser, the window size and what you write into it. It never holds what you put into the tool or the part of the address after #, and the text of an error is added only when you ask for it.
- **Your data.** `/your-data` lists what this browser has stored for the site: favorites, recent tools, settings. Delete one thing or everything, undo it, or save it as a file to open on another device.

### Improved: bigger files, with a question first

- **PDFs of up to 300 MB** (200 MB before). Before a PDF of more than 100 MB is opened, or more than 50 MB on a small device, the page says that it can be slow or run out of memory and asks whether to go on. The limits against files built to exhaust a browser are unchanged.
- The same question comes before a big file in the tools that join several PDFs, Encrypt & Decrypt File and Unlock PDF.

### Improved: the home page and search

- **Paste or drop first.** The home page starts with one box. Paste a text or drop a file, and it suggests the tools that fit. A file opens in the tool you choose, and now a pasted text does too. The text goes there in memory, never in the address or in storage.
- **The box knows more.** It tells Excel and PowerPoint files, OpenDocument files and e-books apart from other ZIP files by what is inside, and knows sound and video by their first bytes. In text it recognizes Unix timestamps, checksums, IP addresses and ranges, UUIDs, HTTP and email headers, Mermaid, GraphQL, Dockerfiles, `data:` links and hidden characters. When no tool opens something, it says so.
- **Typing in the box** no longer swaps it for the suggestions after the first key. They update after a pause.
- **From one text tool to the next.** A result can go on to another text tool without copying it.
- **Search** forgives typing mistakes and filler words, and also finds guides and unit conversion pages. The list of tools loads when search is opened, not on every page: the JavaScript that every page loads went from 319.9 to 173.9 KB compressed, the new problem report included.
- **Catalogue numbers.** Every tool has a fixed number that does not change when tools are added. Audio and video, and Security, are new drawers.

### Improved: Word & Character Counter

- Paste, a sample text and Open file for .txt and .md files.
- **Copy counts** copies the nine numbers as plain lines, the same as on the page.
- **Limit.** Type a number of words or characters and see how many are left or over.

### Improved: choose the currency in the money calculators

- Compound interest, loan, mortgage affordability, salary and tip show amounts in one of 35 currencies, with the right number of decimals: none for the Japanese yen, three for the Kuwaiti dinar. Nothing is converted.
- The choice is kept for all five in your browser, is listed on the page Your data, and goes along in a shared link.

### Improved: easier to tap, clearer to listen to

- Small buttons, switches, sliders, colour boxes, favourite stars, questions and footer links now answer a tap over at
  least 40 pixels of height. Most look the same as before: the extra area is invisible.
- Screen readers get a result or a note once, as a whole, from a place that was already on the page. The count of outside
  requests is no longer announced twice, and finished files are announced.

### Improved: JSON Formatter repairs what AI chats produce

- Repair now takes JSON out of a code fence or a sentence, adds missing commas, reads curly quotes and the Python words
  True, False and None, and closes JSON that was cut off. For cut-off text the page says that the end is missing.
- Every change is listed with its line. Where the text could mean two things, Repair stops and says where.

### Improved: URL Tracking Remover cleans the links in a whole text

- Paste an email, a post or an AI answer as plain text, Markdown or HTML: every link in it is cleaned and every other
  character stays as it was. What was removed is listed by parameter, with a switch to keep one.
- The list of tracking parameters was checked against published sources and is longer. It now has the click IDs of more
  ad networks, newsletter tags, Matomo tags, and the share tags of single sites, such as `si` on YouTube.
- `ref` is no longer removed without asking, here and in AI Text to Word: on some sites it picks the version that opens.

### Improved: working offline

- Every tool page you opened is now saved for use without a connection, and a saved page starts the right background code after an update.
- The line under each tool says the truth about it: some tools work offline once opened, others only after their first use, because they load a part when you first need it. Text-to-Speech depends on the voices of your device.

### Improved: Arabic and Hebrew on PDF pages

- Watermark PDF, the text boxes of Edit PDF, and Fill PDF Form print joined Arabic and Hebrew letters.
- Markdown to PDF sets Arabic and Hebrew from right to left in paragraphs, lists, quotes and tables.

### Improved: facts on the pages

- The most used tools have "Good to know" and "Common uses" sections, and tool pages show the day they were last updated.
- **Comparison pages** at `/compare` set Toolwright next to other services, with a source link and a date for each statement. They were checked again on 15 December and corrected.
- **New guide** on how to see whether an online tool uploads your file, with our own measurements.
- EXIF Remover removes Content Credentials from JPEG, PNG and WebP by default, with a switch to keep them.
- Image tools load less code: about 220 KB compressed instead of 365, and the GIF tools about 200 KB instead of 555. The size budgets were lowered to match.

### Fixed

- **A file made with old settings** no longer appears when you change something while the file is still being made. This could happen in the tools that make PDFs and pictures.
- **Text-to-Speech** said that nothing is sent to a third party. Some browsers offer voices that send the text to an online service, and the page now says so.
- **Dark theme:** the accessibility tests now really run in it. Contrast was repaired in the SVG preview, Mermaid Editor and Salary and Hourly Pay Converter.
- **Number Base Converter:** the custom base field can be typed in normally.
- **Page not found** has a search button. The menu on phones moves the keyboard focus in and out correctly, recently used tools can be cleared, and the browser's own bar follows the theme.
- **JWT Decoder** accepts a token that starts with "Bearer".
- **Video to GIF** reads the real length of some MP4 files in Firefox and stops cleanly when you cancel.
- **Audio Trimmer** keeps the sample rate of the file.
- Several descriptions that did not match what the tool does were corrected.

### Added: CI quality gates

- **Size budgets.** `pnpm run check:bundle` (`scripts/check-bundle-size.mjs`) reads the production build and fails when the JavaScript every page loads, or the JavaScript a tool page loads before the tool is usable, grows past its budget. Tools that load a heavy library as part of their first screen (the PDF tools, the SQL Formatter) have their own budget and a reason. New `bundle-size` job in CI.
- **Coverage floor.** `vitest.config.ts` now fails the coverage run if statements or lines fall below 70.5%, branches below 80.5% or functions below 64%.
- **Tests:** `packages/core/tests/pdf-content.test.ts` for the PDF stream decoder and content tokenizer, and `apps/web/tests/bundle-size.test.ts` for the budget script.
- **Visual snapshots** for the home page, catalogue and request board were regenerated. They stay out of CI (baselines are per operating system); `docs/testing.md` now explains the gates, when to run them and a manual Lighthouse check with target scores.

### Security: Redact PDF, Protect PDF and a review of the tools that promise security

- **Fixed: Redact PDF.** In some files, content from a redacted page could still be present in the saved file. The redacted pages, and the notes and fields on them, are now emptied in the working copy before any other page is copied. If you redacted a PDF with an earlier version and it has to stay private, redact it again. Tests in `packages/core/tests/redact-pdf.test.ts` read the saved file's bytes, objects and streams for page text, the picture under a box, notes, attachments, form values, bookmarks, properties, XMP and earlier saved versions.
- **Fixed: Protect PDF.** The owner password made when none is given used a character mapping that made some characters slightly likelier than others. It now uses the same unbiased sampling as the other generators.
- **Added: a rule for `Math.random`.** `packages/core/tests/randomness.test.ts` lists every use of `Math.random` in the source with its reason, fails on a new one, and runs the password, passphrase, ID, PDF protection and file encryption code with `Math.random` switched off.
- **Tests: Sanitize PDF** now also checks associated files and the words of an earlier saved version left in the file by an appended update.
- **Copy corrected:** Password Generator (a required character set makes small sets slightly likelier), Unique ID Generator, JWT Generator, Protect PDF (guessing, and what encryption does not hide), Redact PDF (what stays on pages without a box) and Sanitize PDF (what it leaves in the file).
- **New: [the threat model](docs/security/threat-model.md)**, with a review of the service worker. Parts that need an outside reader are marked there. Encrypt & Decrypt File or Text is still waiting on an outside cryptography review.

### Added: PowerPoint to Markdown

- **New tool: `/tools/powerpoint-to-markdown`.** Reads a .pptx in the browser and writes one Markdown heading per slide (its title, with the slide number as an option), then the slide's text top to bottom: bullets at their indent levels, numbered points numbered, bold, italic and safe links kept, tables as Markdown tables, picture alt text as a description line, and speaker notes as a quote. Slide numbers, dates and footers are left out; hidden slides are skipped unless asked for; charts and diagrams are counted and reported. Old .ppt files get a message saying how to save them as .pptx. Shows the token count of the result.
- **How it works.** `packages/tools/src/shared/pptx-reader.ts` unzips only the XML parts with fflate (pictures and media are never decompressed, 120 MB cap on the XML), takes the slide order from `presentation.xml`, and reads each slide's shape tree with `DOMParser`. `packages/core/src/pptx-markdown.ts` holds the slide model and writes the Markdown.
- **Tests:** `packages/core/tests/pptx-markdown.test.ts`, `packages/tools/tests/pptx-to-markdown.test.ts` with a hand-written deck (`packages/tools/tests/fixtures/pptx.ts`: slides out of file order, a hidden slide, nested and numbered lists, a link, a table, alt text and notes), and browser spec `e2e/powerpoint-to-markdown.spec.ts` (production CSP, nothing sent, options, download, axe in light and dark at 360 px, an old .ppt).

### Added: Image to Markdown

- **New tool: `/tools/image-to-markdown`.** Reads a screenshot, slide or photo of printed text (English or Arabic) and writes Markdown: larger text becomes a heading, bullets and numbers become lists, aligned columns become a table. Drop a PNG, JPG or WebP, or paste a screenshot with Ctrl+V. Shows the token count of the result; the Markdown can be corrected before copying or downloading.
- **How it works.** The OCR client can now return where each word is (`layout: true`, Tesseract's block output reduced to lines, words, baselines and row heights). `packages/core/src/ocr-layout.ts` (`wordPageFromOcrLayout`) turns that into the same page layout the PDF readers produce, scaled so body text is about 11 pt at any resolution, and PDF to Markdown's rules do the rest. Words OCR is under 30% sure of are dropped; marks OCR misreads for bullets ("«", "+", "°"…) at the start of a line are written back as bullets.
- **Tests:** `packages/core/tests/ocr-layout.test.ts` with real Tesseract output saved as a fixture (`packages/core/tests/fixtures/ocr/report-lines.json`), and browser spec `e2e/image-to-markdown.spec.ts` (an image drawn in the browser read with the real engine under the production CSP, nothing sent, axe in light and dark at 360 px, a pasted screenshot).

### Fixed: numbered lists running together

- **PDF to Word, PDF to Markdown.** Consecutive numbered lines ("1. Review the budget", "2. Hire two engineers") set close together were merged into one paragraph. A line that starts with a number and "." or ")" now starts a new item; a wrapped line under it still joins its item. Test in `packages/core/tests/word-layout.test.ts`.

### Added: Markdown Table Generator

- **New tool: `/tools/markdown-table-generator`.** A grid editor for GitHub-flavored Markdown tables: add and remove rows and columns, set left, center or right alignment per column, paste cells copied from Excel or Google Sheets into any cell to fill the grid from there (up to 500 rows and 30 columns), or load an existing Markdown table (alignment, escaped pipes and `<br>` read back) to edit it. Columns can be lined up with spaces or written compactly. The grid is kept in the URL hash so it can be shared.
- **Keywords:** "markdown table generator" moves from CSV to Markdown's secondary keywords to this tool's primary one, so the two pages do not compete; CSV to Markdown takes "csv to markdown table" instead.
- **Core:** `packages/core/src/markdown-table.ts` (`formatMarkdownTable`, `parseMarkdownTable`, `parsePastedCells`, `emptyGrid`).
- **Tests:** `packages/core/tests/markdown-table.test.ts` and the tool in `e2e/markdown-tokens.spec.ts` (typing, alignment, a spreadsheet paste, loading a table, axe).

### Added: JSON to Markdown Table and Clean Text for AI

- **New tool: `/tools/json-to-markdown`.** Turns a JSON array of objects into a GitHub-flavored Markdown table, one column per key in first-seen order. Nested objects become `a.b` columns (or compact JSON in one cell), number columns are right-aligned, pipes, backslashes and line breaks in cells are escaped, and an object wrapping one list (`{"data": [...]}`) is unwrapped and named. Arrays of arrays, plain values and single objects (Key and Value) work too. The token panel compares the table with the minified JSON, the fairest baseline, and the page says when the table comes out longer.
- **New tool: `/tools/clean-text-for-ai`.** Repairs text copied from a PDF, web page or email: rejoins lines broken at the page width (a line nearly as long as the longer lines, not a list item, and not a sentence end before a capital), mends hyphenated words, removes running headers and footers (the same words on 3 or more lines, numbers ignored) and page numbers, clears invisible characters and collapses spacing; plain quotes and dashes on request. It lists the header and footer lines it removed and shows tokens before and after.
- **Core:** `packages/core/src/json-to-markdown.ts` (`jsonToMarkdownTable`, `markdownCell`, `minifyJson`) and `packages/core/src/clean-text.ts` (`cleanTextForAi`).
- **Tests:** `packages/core/tests/json-to-markdown.test.ts`, `packages/core/tests/clean-text.test.ts`, and both tools in `e2e/markdown-tokens.spec.ts`.

### Added: Markdown to PDF and Markdown to Word

- **New tool: `/tools/markdown-to-pdf`.** Lays out Markdown (an AI chat answer, a README) as a PDF of real, selectable text: headings with bookmarks, wrapped paragraphs, bulleted, numbered and task lists, code blocks, quotes, tables whose columns size to their content and that repeat the header row when they break across pages, clickable links, A4 or US Letter, three text sizes and optional page numbers, with a first-page preview. Latin, Vietnamese, Cyrillic and Greek print (Noto Sans from the site for non-Western letters); emoji are left out and listed; Arabic, Hebrew, Indic scripts, Thai, Chinese, Japanese and Korean are refused with a pointer to Markdown to Word. Images become their description, so nothing is fetched.
- **New tool: `/tools/markdown-to-word`.** Builds an editable .docx with Word's own Heading 1–6 styles (navigation pane and tables of contents work), real numbered and bulleted lists that keep their start number, tables with a repeating header row and column alignment, links, inline code and code blocks, quotes, and right-to-left paragraphs for Arabic and Hebrew. Runs in the existing Word worker, so the docx library stays out of the page bundle.
- **Shared model.** `packages/core/src/markdown-document.ts` reads Markdown once (with `marked`) into blocks both makers lay out. Raw HTML is kept as plain text and only http, https and mailto links survive.
- **Core:** `markdown-document.ts`, `markdown-to-pdf.ts`, `markdown-to-word.ts`. The Word worker takes a `kind` (`pdf` or `markdown`); `bundle-isolation.test.ts` now allows the docx library in both Word makers and still only from the worker.
- **Tests:** `packages/core/tests/markdown-document.test.ts`, `packages/core/tests/markdown-to-pdf.test.ts` (text read back with PDF.js, link annotation, bookmarks, right-aligned columns, page breaks with a repeated table header, long words, Noto Sans, refused scripts), `packages/tools/tests/markdown-to-word.test.ts` (the .docx XML, and a round trip through Word to Markdown), and browser spec `e2e/markdown-export.spec.ts` (both tools under the production CSP, nothing sent, font fetched from the site, axe in light and dark, 360 px width).

### Added: Word to Markdown

- **New tool: `/tools/word-to-markdown`.** Converts a .docx (Word, Google Docs, LibreOffice) to GitHub-flavored Markdown with headings (including Title and Subtitle), lists, tables, links, bold and italic, and shows the tokens of the document as clean HTML against the Markdown. Pictures are counted and left out; links can be dropped to save tokens. Old .doc files, other files and damaged documents get a message that says what to do.
- **How it works.** Mammoth 1.13.0 (BSD-2-Clause) turns the document into HTML, loaded with a dynamic import from `shared/docx-markdown.ts` only when someone converts, with `externalFileAccess: false`; the site's own `htmlToMarkdown` does the rest. `bundle-isolation.test.ts` enforces both.
- **Core:** `packages/core/src/word-to-markdown.ts` (`checkDocxFile`, `tidyWordMarkdown`, `summarizeWarnings`).
- **Tests:** `packages/core/tests/word-to-markdown.test.ts`, `packages/tools/tests/docx-markdown.test.ts` with a hand-written .docx fixture (`packages/tools/tests/fixtures/docx.ts`), and browser spec `e2e/word-to-markdown.spec.ts` (the browser build under the production CSP, nothing sent, links off, an old .doc file, axe in light and dark).

### Added: PDF to Markdown

- **New tool: `/tools/pdf-to-markdown`.** Converts a PDF to GitHub-flavored Markdown in the browser. Text clearly larger than the body becomes `#` or `##`, a short bold line becomes `###`, bullets and numbers become lists, three or more aligned rows become a table, monospaced lines become a code block, and bold, italic and code stay inline. Running headers, footers and page numbers in the page margins are removed when they repeat on most pages. Optional `<!-- page N -->` markers let an AI cite pages. Scanned pages are read with English or Arabic OCR. Shows the token count of the result; the FAQ says plainly that Markdown is not smaller than plain text from a PDF.
- **Shared reading step.** `readPdfLayout` in `shared/pdf-word-convert.ts` (text, then OCR for pages without text) now serves both PDF to Word and PDF to Markdown. PDF to Markdown is a "Continue with" target for PDFs.
- **Fixed: words running together.** PDF.js often reports the space between two differently styled runs as its own item, which was dropped, so "grew in **every region**" came out as "grew inevery region". The reader now keeps that space; PDF to Word benefits too.
- **Core:** `packages/core/src/pdf-to-markdown.ts` (`pdfToMarkdown`, `removeRepeatedRows`, `spansToMarkdown`, `escapeMarkdown`). The page-limit message in `word-layout.ts` no longer names PDF to Word.
- **Tests:** `packages/core/tests/pdf-to-markdown.test.ts` (headings, emphasis, wrapped lines, bullet and numbered lists, tables with escaped pipes, bold sub-headings, code blocks, running headers and page numbers, escaping, OCR and Arabic text). Browser spec `e2e/pdf-to-markdown.spec.ts` (a real three-page PDF through PDF.js, nothing sent, the download matches, axe in light and dark).

### Added: Markdown section and AI Token Counter

- **New category: Markdown (`/category/markdown`)**, for turning files into clean Markdown for AI chats and docs. Markdown Preview, HTML to Markdown and CSV to Markdown move into it; their URLs are unchanged.
- **New tool: `/tools/ai-token-counter`.** Counts tokens with the o200k encoding (GPT-4o and newer) through `gpt-tokenizer`, and shows how much of an 8K to 1M context window the text fills. Claude and Gemini are not claimed: the page says their tokenizers differ.
- **Measured token savings.** HTML to Markdown shows the tokens before and after, and says "Larger by" when the result is bigger. Shared `TokenSavings` panel and `useTokenCounts` hook in `packages/tools/src/shared/token-savings.tsx`.
- **Tokenizer stays out of page bundles.** The 2.4 MB rank table loads only inside `shared/tokenizer.worker.ts`, on the first count; `bundle-isolation.test.ts` enforces it.
- **Core:** `packages/core/src/ai-tokens.ts` (`tokenChange`, `contextShare`, `CONTEXT_SIZES`).
- **Tests:** `packages/core/tests/ai-tokens.test.ts`, `packages/tools/tests/token-count.test.ts`, browser spec `e2e/markdown-tokens.spec.ts` (real counts under the production CSP, nothing sent, axe in light and dark, the category page). The command palette and OCR accessibility checks now use reduced motion, so axe no longer samples colours mid-fade.

### Added: Sanitize PDF

- **New tool: `/tools/sanitize-pdf`.** Lists what each PDF carries besides its pages, then removes it: JavaScript (document scripts, open actions, page, field and annotation actions, XFA), actions that launch programs, open other files, submit or import data or play media, attached files (name tree, file attachment annotations, associated files, portfolios), metadata (document details, XMP anywhere, applications' private data, EXIF, XMP, IPTC and comments inside photos, the file ID), and content on layers that are off when the file opens. Comments, form fields (flattened, so answers stay) and web links can go too. Earlier saved versions, page thumbnails and unused objects are always left out. Many files at once; the new file is read back to confirm.
- **Hidden layers without changing the page.** Drawing inside hidden marked content (and hidden XObjects and annotations, including membership dictionaries) is taken out while every state change stays: a hidden fill becomes `n`, so clipping and positions after it are unchanged.
- **Core:** `packages/core/src/pdf-sanitize.ts` (`inspectSanitize`, `sanitizePdf`, `stripJpegMetadata`), and `packages/core/src/pdf-content.ts`, the stream decoding and content tokenizer now shared with Grayscale PDF.
- **Tests:** `packages/core/tests/pdf-sanitize.test.ts` (a PDF with scripts in four places, a launch action, two attachments, every kind of metadata, a photo with EXIF, IPTC and a comment, a hidden and a shown layer, an earlier version, a comment and three links: every object of the result is decoded and searched, hidden words are gone while visible and shown-layer words stay, state round hidden content is kept, comments, web links and fields on request, and only chosen categories change). Browser spec `e2e/pdf-sanitize.spec.ts`.

### Added: Grayscale PDF

- **New tool: `/tools/grayscale-pdf`.** Converts colour PDFs to shades of gray or to pure black and white (with a lightness threshold), keeping text and drawings as sharp, selectable vectors. Shows the page before and after (the real result, drawn by PDF.js), converts many files at once (ZIP), and lists anything that kept its colour.
- **How it works.** Colour operators in page content, forms, tiling patterns, Type 3 glyphs, soft masks and annotation appearances are rewritten (`rg`, `k`, `sc`, `scn` and colour-space changes become DeviceGray), using the PDF standard's weights. Spot colours (Separation, DeviceN) go through their own tint transforms, evaluated by a small PDF function interpreter (sampled, exponential, stitching and PostScript calculator functions). Pictures are decoded (with PNG and TIFF predictors undone) and stored again in gray; palette pictures only get a gray palette; a colour-key mask becomes a soft mask. Gradients get a sampled gray function. Inline images, annotation colours (`C`, `IC`, `MK`) and default appearance strings are converted too. JPEGs are decoded and encoded by the browser's canvas.
- **Core:** `packages/core/src/pdf-grayscale.ts` (`grayscalePdf`, `toGray`, `compileFunction`, `unpredict`).
- **Tests:** `packages/core/tests/pdf-grayscale.test.ts` (colour maths, the four function types, PNG predictors, operators with text read back by PDF.js, Separation, All and DeviceN, raw RGB and palette pictures, a colour-key mask, a gradient, a form, an inline image, annotation colours, black and white with a threshold, JPEGs with and without a codec). Browser spec `e2e/pdf-grayscale.spec.ts`.

### Added: Flatten PDF

- **New tool: `/tools/flatten-pdf`.** Draws filled-in form fields, ticks, comments, highlights, stamps and drawings into the pages exactly where they show, then removes the fillable form (including any XFA version) and the comment layer, so the file looks the same in every reader. It first shows what each file holds (fields and how many are filled in, comments by kind, links), lets you flatten forms, comments or both and remove links, warns before breaking a digital signature, works on many files at once (ZIP), and reads the new file back to confirm nothing fillable is left.
- **Old values are gone, not hidden.** pdf-lib writes every object it holds, so `removeUnusedObjects` drops everything no longer reachable from the catalog: the removed fields, their values, scripts and signature data do not stay in the file.
- **Core:** `packages/core/src/pdf-flatten.ts` (`inspectFlatten`, `flattenPdf`, `removeUnusedObjects`). `drawAppearance` (one annotation's appearance onto its rectangle, following its BBox and Matrix) is split out of `drawAnnotationAppearances` in `pdf-layout.ts` and shared.
- **Tests:** `packages/core/tests/pdf-flatten.test.ts` (counts by kind, a filled field and a stamp read back by PDF.js where they show, a stamp's picture stretched onto its rectangle, an appearance with its own matrix, hidden marks not drawn, a note with no picture reported, forms only, comments only, removing links, a signed signature counted, old values dropped from the file, and unreachable objects removed). Browser spec `e2e/pdf-flatten.spec.ts`.

### Added: Insert PDF Pages and Alternate & Mix PDF

- **New tool: `/tools/insert-pdf-pages`.** Inserts blank pages, or chosen pages of another PDF, into a PDF. Click the plus between any two page previews (or at the start or end), or insert after every N pages, such as a notes page after each slide. Blank pages take the size and turn of the page next to them, or A4, Letter, Legal, A3 or A5 upright or sideways. The PDF's bookmarks, links, fillable forms, title, author and language are kept.
- **New tool: `/tools/alternate-mix-pdf`.** Interleaves PDFs page by page, for the fronts and backs of a one-sided scan: two or more files, or one file with every front first and every back after. Backs scanned by turning the stack over are reversed (on by default for the second file), each file can give chosen pages and several pages at a time, a longer file's extra pages go at the end with a warning, and the whole new order is previewed with page pictures.
- **Merge core:** a blank page can have its own size or copy the size and turn of a named page (`like`), `infoFrom` copies a file's title, author, subject, keywords, creator and language to the result, and a page used more than once that has no annotations is stored once: later uses are new page objects sharing its content and resources, so a page inserted after each of 40 pages adds a few kilobytes, not 40 copies.
- **Core:** `packages/core/src/pdf-insert.ts` (`gapsEvery`, `cleanGaps`, `insertSequence`, `insertPages`, `alternateSequence`, `halves`, `alternatePdfs`), built on `mergeDocuments`.
- **Shared:** `usePdfSource({ handoff: false })` for a second drop box, so a file passed on with "Continue with…" lands in the main one. "Continue with…" offers Insert pages and Mix with another PDF.
- **Tests:** `packages/core/tests/pdf-insert.test.ts` (gaps, sequences, blanks matched to their neighbour including its turn, sized blanks, pages from another PDF with bookmarks and document details kept, a repeated page stored once, form fields copied per insertion and renamed, interleaving with reversal, uneven files, several pages at a time, three files, one file's halves, and the errors). Browser spec `e2e/pdf-insert.spec.ts`: clicking gaps, inserting another PDF's pages after every 2 pages, mixing reversed backs with a previewed order, the page count warning, one-file mode, no outside requests and axe on both tools.

### Added: N-up PDF, PDF Booklet Maker and Resize PDF Pages

- **New tool: `/tools/pdf-n-up`.** Puts 2, 4, 6, 8, 9, 12 or 16 pages on each sheet. Paper size (the pages' own size, A4, Letter, A3, A5, Legal or Tabloid), orientation (best fit, portrait or landscape), page order (left to right, top to bottom, or right to left), margin, gap, borders, turning pages that fit their space better the other way round, and "Repeat each page to fill the sheet" for cards and labels. A live preview draws every sheet from page pictures, exactly where the PDF will put them, before anything is made.
- **New tool: `/tools/pdf-booklet`.** Saddle-stitch imposition: pages two to a side in folding order, so the printout (double-sided, flip on the short edge) folds and staples into a booklet. Blank pages to reach a multiple of four go at the end or before the back cover, long documents can be folded in sections of 8 to 32 pages, right-to-left binding is supported, and the front and back of every sheet are previewed. The paper starts as Letter or A4 from the browser's language.
- **New tool: `/tools/resize-pdf`.** Changes the page size of all or chosen pages (A4, Letter, Legal, A3, A5, Tabloid or a custom size in mm or inches), keeping each page's orientation or forcing one, with the content fitted, filling the page or kept at its size and centred, and an optional margin. The content is scaled in place (a `cm` and a clip round the old visible area, wrapped in q/Q), so text stays sharp, each page keeps its rotation, and links, form fields and comments are moved with it. An A4 file starts with Letter as the target, and anything else with A4.
- **Pages stay pages.** N-up and booklets draw each page onto the sheet as a Form XObject, so text and drawings stay sharp, selectable and searchable. Pages are shown the way a reader shows them (their own rotation and crop box are applied). Filled-in form fields, stamps and comments are drawn into the page first (`drawAnnotationAppearances`, which follows each appearance's BBox and Matrix onto its Rect, as the PDF standard says), so they show on the sheets; this can be turned off.
- **Core:** `packages/core/src/pdf-layout.ts`. The layout functions (`nUpLayout`, `bookletOrder`, `bookletLayout`, `resizePlacement`, `targetSize`, `fitInto`) are pure geometry that the previews and the PDF both use; `nUpPdf`, `bookletPdf` and `resizePdf` make the files.
- **Shared:** `shared/pdf-sheet-preview.tsx` (`SheetSidePreview`, `SheetPager`), and `useThumbnails` takes a picture size. "Continue with…" offers Resize pages, Pages per sheet and Make a booklet.
- **Tests:** `packages/core/tests/pdf-layout.test.ts` (27 cases: fitting and turning, grids, orders, margins, repeat, booklet order for every length from 1 to 41 pages with and without sections, blanks before the back cover, right binding, the placement matrix for every turn, and saved files read back with PDF.js: text where the layout puts it, a page turned 90 degrees, a filled form field kept, a one-sheet preview, booklet order, Letter to A4 placement, a link moved with the content on a turned page, and the errors). Browser spec `e2e/pdf-layout.spec.ts`: sheet previews and paging, 2-up on Letter, repeat, booklet order with blanks and right binding, resizing chosen pages, a custom size, no outside requests and axe on all three tools.

### Improved: Merge PDF and Split PDF

- **Merge PDF.** Each file shows its first page and can be dragged into order (or moved with the arrows, or sorted by name). A Pages box per file takes only some pages, in any order (`1-3, 7`, `5-`). "Single pages" lays out every page of every file in one grid to drag, move, turn or remove across files. The merged file can get a bookmark per file named after it, with that file's own bookmarks kept inside (they used to be lost), keeps form fields fillable (they used to stop working: pdf-lib copies the widgets but not the form, so the form is rebuilt, and a field that shares its name with one in another file is renamed `name_2` so filling one does not fill both), can start every file on a right-hand page for double-sided printing, and can be given a file name. Core: `packages/core/src/pdf-merge.ts` (`mergeDocuments`, `sequenceFromFiles`); each file's pages are copied in one go so they share fonts and pictures.
- **Split PDF.** Every page is shown, tinted by the file it goes into. Click the scissors between two pages to start a new file there (the default, starting with a cut in the middle); clicking a gap in any other mode switches to this one from the current plan. New ways to split: at bookmarks (top level, or the top two levels; each file named after its bookmark, with a "Start" file for pages before the first), by file size (each file holds as many pages as fit under the limit, found by saving and checking; a page bigger than the limit gets a file of its own and a warning), and odd and even pages. Each part keeps the bookmarks that point into it. Cancel stops a long split. Core: `packages/core/src/pdf-split.ts` (`planSplit`, which the grid uses to preview, `splitDocument`, `bookmarkStarts`). Part names are unchanged (`report-1.pdf`), with the bookmark title added where there is one.
- **Bookmarks** (`packages/core/src/pdf-outline.ts`): `readOutline` follows /Dest arrays, named destinations (the /Names /Dests tree with /Kids and /Limits, and the older /Dests dictionary) and /GoTo actions, survives loops, and keeps each bookmark's view (/XYZ, /Fit…); `writeOutline` writes a nested tree with correct /Count values and shows the bookmarks panel when the file opens.
- **Shared:** `shared/drag-reorder.ts` (`useDragReorder`, `moveInList`) and `useThumbStores` in `shared/pdf-thumbs.tsx` (page previews for several files, one PDF.js worker each).
- **Tests:** `packages/core/tests/pdf-merge-split.test.ts` (22 cases: bookmark reading in all three forms with a loop, writing nested trees, sequences with blank pages, page order, turns on top of a page's own turn, a page used twice, bookmark trees per file with left-out pages, form fields renamed and still fillable, every plan mode and its errors, parts named after bookmarks carrying their own bookmarks, size limits met in page order, an oversized page, odd and even, cancelling). Browser spec `e2e/merge-split.spec.ts`: chosen pages with bookmarks and a file name, dragging files, arranging single pages, forms and blank pages, splitting at clicked points, at bookmarks, odd and even, by size, and axe on both tools.

### Added: Edit PDF

- **New tool: `/tools/edit-pdf`.** A page editor with fifteen tools: Add text, Edit existing text, Draw (freehand), Highlight, Whiteout, Rectangle, Ellipse, Line, Arrow, Check mark, Cross, Dot, Add a picture and Add a signature, plus Select and move. Everything is drawn on a live preview of the page and can be selected, dragged, resized (pictures keep their shape; Shift keeps squares, circles and 45° lines), restyled, duplicated, copied to every page, brought to the front or sent to the back, and placed exactly with position fields. Undo and redo (200 steps; typing in one box or dragging a slider is one step), keyboard shortcuts for every tool, arrow keys to nudge, Ctrl+C / Ctrl+V to copy to another page, and pictures can be pasted or dropped onto the page. A page strip shows how many edits each page has, and leaving with unsaved edits asks first.
- **Edit existing text.** PDF.js reads the page's text, which is joined into lines (`groupTextLines`: shared baseline and size, a gap under about a letter; table columns stay apart). Clicking a line covers it with a box in the colour sampled from the page around it and opens a text box with the same words, size and colour (also sampled from the pixels) in the nearest standard font (`guessFont`: Helvetica, Times or Courier, bold and italic). The copy says plainly that the old words stay in the file under the cover and points to Redact PDF for removing them.
- **Highlights fit the text.** Dragging across words gives highlights that hug the lines, like selecting text (first line from where the drag started, the last up to where it ended); a click highlights a line. Highlights use the Multiply blend mode, so black text under them stays black, in the preview and in the PDF.
- **What you see is what is saved.** The preview is an SVG drawn from the same helpers as the PDF (`layoutText`, `wrapText`, `inkPath`, `arrowHead`, `markPath` in `packages/core/src/pdf-edit.ts`). Text is measured with pdf-lib's own metrics for the standard fonts (`createStandardMeasurer`), so lines break in the same places, and each line sits on the same baseline; the text field used while typing is shifted by the CSS font's measured ascent so the words do not jump when it closes. Freehand lines are simplified (Ramer–Douglas–Peucker) and smoothed with curves through the midpoints.
- **Saving** (`editPdf`) draws every edit into the page content, not as annotations, so it looks the same in every reader and on paper. Each page gets one matrix from the page as shown to its own space (`viewMatrix`), so edits land in place on pages stored turned by 90, 180 or 270 degrees and on crop boxes that do not start at the origin, and pdf-lib's q/Q wrap keeps a page that leaves its graphics state changed from shifting them. A picture placed on several pages is stored once. Phone JPEGs turned only by their EXIF tag are redrawn upright (a PDF ignores that tag); WebP, GIF and other formats are converted to PNG.
- **Fonts:** `createTextPainter` takes `family` (`sans`, `serif`, `mono`) and `italic`, for all twelve standard fonts (`standardFace`, `standardFontName`), and painters have `slice(part)`, so a wrapped line is measured and drawn with exactly the fonts of the whole text, including Noto Sans for Polish, Greek or Cyrillic.
- **Shared:** `PageThumbnailer.readTextLines(page)` in `shared/pdf-raster.ts` returns the page's text lines with the page and ink colours (`sampleTextColors`); "Continue with…" offers Edit.
- **Tests:** `packages/core/tests/pdf-edit.test.ts` (53 cases): wrapping, layout and alignment, the standard-font measurer against pdf-lib, path helpers, font guessing, line grouping (including a turned viewport), colour sampling, the view matrix against `displayToUser` for every turn, and saved files read back with PDF.js (text at the placed point and size on pages turned 0, 90, 180 and 270 degrees and on an offset crop box, wrapped and aligned lines on the laid-out baselines, Times and Courier, Noto Sans text, underline, the cover drawn before the new words and beneath every other edit on the page, one stored copy of a picture used on three pages, the Multiply highlight, a page with an unbalanced `q … cm`, and the error messages). Browser spec `e2e/edit-pdf.spec.ts`: typing text, editing a line of the PDF's own text, highlights fitted to a line, shapes, freehand and marks with undo, redo and Delete, dragging and resizing a picture, copying to every page, an empty box being dropped, adding with the keyboard, no outside requests and axe.

### Added: Protect PDF and Unlock PDF, and every PDF tool now opens password-protected files

- **New tool: `/tools/protect-pdf`.** Adds a password to open the file, encrypted with AES-256 (revision 6, the PDF 2.0 standard). Optional restrictions on printing, copying, changing pages and comments/forms, set by an owner password; leave that empty and a random 20-character one is made and shown once with a copy button. Batch: several PDFs get the same settings and come back as one ZIP. The password is kept in React state only: never in the URL hash, storage or a request.
- **New tool: `/tools/unlock-pdf`.** Says how each dropped file is protected ("AES-256 · needs a password", "RC4 128-bit · blocks printing, copying"), takes the open or owner password once, and saves copies without encryption or restrictions. Files that open without a password are unlocked without asking. Batch with one shared password; unprotected files are named and left out.
- **Every PDF tool asks for the password.** Dropping a password-protected PDF into any tool that uses `usePdfSource` (19 tools), Merge PDF or Compress PDF now shows a prompt ("Open PDF" / "Skip this file") instead of refusing the file, and the tool carries on with the decrypted copy. A file that only restricts printing or copying opens straight away, as any reader would open it. The crypto code is loaded only when such a file is dropped.
- **Core logic** in `packages/core/src/pdf-crypto.ts`: `readPdfSecurity`, `decryptPdf`, `encryptPdf`, `permissionsValue`, `rc4` and `PdfPasswordError`. The standard security handler, revisions 2 to 6: RC4 40-bit and 128-bit, AES-128 (V4 crypt filters) and AES-256 (revisions 5 and 6, Algorithm 2.B), open and owner passwords. pdf-lib has no encryption support, so its parser reads the objects with object streams left sealed, the strings and streams are deciphered or enciphered here, object streams are opened afterwards in file order (later revisions still win), and pdf-lib's writer saves the result. MD5 reuses `hash.ts`; AES and SHA-2 use Web Crypto, with no-padding AES done by appending a computed padding block. Signature `/Contents`, unencrypted metadata and Identity crypt filters are left alone.
- **Interop notes:** pypdf writes AES-256 passwords as Latin-1 when they fit, where the standard says UTF-8, so revisions 5 and 6 try UTF-8 and then Latin-1. Encrypted output marks the catalog with the Adobe extension level 8 and a PDF 1.7 header.
- **Tests:** `packages/core/tests/pdf-crypto.test.ts` (30 cases) uses fixtures made by other software in `packages/core/tests/fixtures/pdf/encrypted/`: pypdf 5.4 for RC4-40, RC4-128, AES-128, AES-256 revisions 5 and 6 and an owner-only file, and a Python script (hashlib and the cryptography package) for an RC4 file with object streams and the Encrypt dictionary inside the trailer. Each opens with its open and its owner password and must give back the title, the page text (read by PDF.js) and the link address; wrong and missing passwords are refused. Our AES-256 output opens in PDF.js only with the password, contains none of the plain text, title or link, and round-trips with either password. Browser spec `e2e/protect-unlock-pdf.spec.ts`: protect then unlock, wrong password, restrictions with a random owner password, a mixed batch, the prompt in Rotate, Merge and Compress, no outside requests, the password in no URL or request, and axe on the options and the prompt.
- **Also:** `runOnAll` is generic over anything with a `file`; `DownloadResult` takes `continueWith={false}` (hidden for protected output, which other tools would have to unlock again); a shared `PasswordField` with a show button (`shared/password-field.tsx`).

### Added: "Continue with…" between PDF tools, batch processing, and a page grid for Rotate PDF

- **"Continue with…" hand-off.** Every PDF result now offers the next tool (Compress, Sign, Organize pages, Merge, and a "More tools…" menu with 15 others). The finished file opens in that tool already loaded, so there is no download and drop again. The file moves in memory during a client-side navigation only: `packages/tools/src/shared/pdf-handoff.ts` keeps it in a module variable, it is never written to storage, the URL or the network, and a reload drops it. The site registers its router once in `ToolLoader`; `usePdfSource`, Compress PDF and Merge PDF pick the file up.
- **Batch mode.** Add Watermark, Add Page Numbers, Rotate PDF and the metadata editor's "Remove all metadata" take any number of PDFs with the same settings and return one ZIP (one PDF when there is only one file). A file that cannot be read is named and skipped; a failure while processing names its file. New shared pieces in `shared/pdf-ui.tsx`: `usePdfSource().loadMany/all/remove`, `PdfBatchDrop`, `PdfSourceList` and `runOnAll`.
- **Rotate PDF has a page grid.** Each page shows a preview with its planned turn. Click a page or its arrows to turn just that page, or use "Turn all left/right" and "Reset". The quick controls (angle, all or selected pages) still set the whole plan and still reach pages past the first 150 previews. New core function `rotatePagesBy(bytes, turns)` turns each page by its own amount in place, so links, bookmarks and form fields are kept.
- **Fixed:** the page picker in Delete and Extract PDF Pages used an undefined colour token (`destructive`), so pages marked for deletion had no red frame. It now uses `danger`.
- **Tests:** `packages/tools/tests/pdf-handoff.test.ts` (targets are real PDF tools that pick the file up; a file is handed over exactly once), `rotatePagesBy` cases in `packages/core/tests/pdf.test.ts`, and new browser specs `e2e/pdf-handoff.spec.ts`, `e2e/pdf-batch.spec.ts` and `e2e/rotate-pdf.spec.ts` (no outside requests, ZIP contents checked, a reload drops the handed-off file, axe on the page grid).

### Added: Add Header and Footer to PDF (with Bates numbering)

- **New tool: `/tools/pdf-header-footer`.** Six text boxes (header and footer, each left, middle and right) stamped on the pages you choose. `{page}`, `{pages}`, `{date}`, `{file}` and `{bates}` are filled in per page; Bates numbers (for example `ACME-000123`) take a prefix, a first number, a digit count and a suffix, and count up by one on each stamped page. Pages can be all, odd, even or a list, the first page can be left blank (page numbers still count it), and left and right can swap on even pages for double-sided printing. Layouts to start from, buttons that insert each token into the box last used, a live preview of any page, and text size, margin, colour and starting number. Cyrillic, Greek, Polish and Vietnamese text work through the shared font support.
- **Core logic** in `packages/core/src/pdf-header-footer.ts` (`addHeaderFooter`, `expandTokens`, `formatBates`, `layoutRow`, `choosePages`, `zonesForPage`) with the rotation- and CropBox-aware placement used by Page Numbers. Texts that would run into each other or off the page are refused with the page and row named, rather than printed on top of each other.
- `createTextPainter` now reads each font file once per document, so a different text on every page does not re-read it. Add Page Numbers' FAQ and related links point to the new tool for skipping the cover.

### Added: Redact PDF

- **New tool: `/tools/redact-pdf`.** Cover areas of a PDF with solid black boxes, drawn by dragging on a page preview (or with "Add box" and position fields and arrow buttons, so no mouse is needed), or found by searching: exact words, email addresses, or phone, ID and account numbers. Each page with a box is redrawn as a picture with the boxes painted into the pixels, and the page is rebuilt from that picture alone, so the covered words and the fonts and text commands that held them are not in the file. A box laid over live text would leave every word selectable and searchable, which is why it is not done that way. Quality is Smaller (150 dpi JPEG), Balanced (200 dpi JPEG) or Sharpest (300 dpi PNG); an option turns every page into a picture, which also removes hidden text and links on the unmarked pages. The result is a new file with none of the original properties, bookmarks, form fields or attachments. Warns about digital signatures and tells the reader to look through the result before sharing.
- **Core logic** in `packages/core/src/redact-pdf.ts` (`clampBoxes`, `pagesToRasterise`, `boxPixelRects` with outward rounding and 1 pt padding, `assembleRedacted`, `matchBoxes`). Drawing, painting and searching are in `packages/tools/src/shared/pdf-raster.ts` (`renderRedactedPages`, `findTextBoxes`), the only place PDF.js may be used.
- **Search boxes are placed from the real letters.** Cutting a line in proportion to its letter count is wrong for ordinary fonts: in a test line it ended 11 pt short of the matched word and would have left the last digits readable. The tool now draws each page once, tiny, so PDF.js loads the fonts, then measures the real letters on a canvas. When a piece's font cannot be found (for example the PDF-standard fonts, which PDF.js does not load as a font face) or the text runs right to left, the whole piece is covered instead: too much, never too little.
- **Tests** check what a reader could dig out: the redacted page has no text under PDF.js, no font, and neither the words nor their hex form appear anywhere in the raw bytes or any decoded stream; a control assertion proves the same search finds them in the original. A browser test paints a box and reads the pixels back to check the black is where the box was and the match ends where the word ends.

### Fixed: fonts for Cyrillic, Greek, Polish and Vietnamese text were stored in a format PDFs cannot read

- The first version of the Unicode text support handed pdf-lib the WOFF2 files as they were, and pdf-lib writes the bytes it is given as the PDF's font file. A PDF font file must be plain TrueType, so viewers fell back to a substitute font or drew nothing; the text could still be read back, which is why the first tests passed. The font files are now WOFF (`.woff`, copied by `scripts/copy-font-assets.mjs`) and `woffToSfnt` in `packages/core/src/pdf-text.ts` unwraps them into TrueType before embedding. Embedding as a subset now works as well, so the files are smaller.
- New guards: a unit test reads the font stream out of the saved PDF and checks it is TrueType, and a browser test opens a Cyrillic watermark with PDF.js and fails on any warning about a broken font file.
- The font copy script's stamp now names the file list as well as the package version, so changing the format re-copies.
### Added: Cyrillic, Greek, Polish and Vietnamese text on PDF pages

- **Add Watermark to PDF, Fill PDF Form (Type on the page) and Sign PDF (date line) can print text the standard PDF font could not.** Polish, Czech, Turkish, Vietnamese, Russian, Ukrainian, Bulgarian, Greek and the like now work. Plain English and Western European text still uses the font built into the PDF, so nothing is downloaded and the file stays as small as before.
- **How it works:** `packages/core/src/pdf-text.ts` (`createTextPainter`, `standardFont`, `checkPrintable`) picks, per character, the first of seven Noto Sans script files that has it (Latin, Latin Extended, Vietnamese, Cyrillic and Cyrillic Extended, Greek and Greek Extended), embeds each used file once per document with `@pdf-lib/fontkit`, and draws the text as runs, including on rotated pages and at an angle. Font files are fetched only when the text needs them, from this site (`/fonts/noto-sans/`, copied from `@fontsource/noto-sans` by `scripts/copy-font-assets.mjs`; SIL Open Font License 1.1, licence file copied beside them). 5 to 60 KB each. The core stays free of the DOM and network: the browser supplies the loader.
- **Not covered, and said so:** Chinese, Japanese, Korean, Arabic, Hebrew and Indic scripts (they need shaping or multi-megabyte fonts). The message names the characters that cannot be printed. Values typed into the form fields of a fillable PDF still use the PDF's own Helvetica; the error now points to Type on the page.
- **Found while testing:** fontkit's subsetter throws an uncaught error from a timer on these font files, so whole files are embedded instead; and its default `ccmp` feature turned a letter such as "ẹ" into a letter plus a loosely placed mark, so it is switched off.
- New dependency: `@pdf-lib/fontkit` (MIT), loaded on demand. New dev dependency: `@fontsource/noto-sans` (OFL-1.1).
### Added: Fill PDF Form

- **New tool: `/tools/fill-pdf-form`.** Lists the fields of a fillable PDF grouped by page (text and multi-line boxes, checkboxes, radio buttons, dropdowns and lists, with required, read-only and maximum-length hints) and fills them. *Flatten the form* turns the entries into permanent page content. For flat forms with no fields, *Type on the page* lets you click where text belongs, set its size and colour, add an X mark, and move it with position fields and nudge buttons (a keyboard route as well as the pointer). Warns about digital signatures, dynamic XFA forms and signature fields, and names the exact field when a character cannot be printed in the standard font.
- **Core logic** in `packages/core/src/fill-pdf-form.ts` (`readForm`, `fillPdfForm`, `changedValues`) with the rotation-aware text placement from `displayToPageSpace`. Only fields you change are touched. Unit tests in `packages/core/tests/fill-pdf-form.test.ts`; e2e and a11y in `e2e/fill-pdf-form.spec.ts`. Writing the tests caught two problems before release: pdf-lib removes a form's XFA entry as soon as the form is opened (so it is now checked first), and it only reports an unprintable character when the file is saved (so each value is now checked up front and the message names the field).
- **Shared:** the page-preview hook used by Crop PDF moved to `packages/tools/src/shared/pdf-page-preview.ts` and both tools use it.

### Added: Compare PDFs

- **New tool: `/tools/compare-pdf`.** Drop an original (A) and a new version (B). *Text changes* lists the lines removed, added or edited with their page numbers, marks the edited words inside a changed line, hides long unchanged stretches, can ignore case and extra spaces, and copies the list as plain text. *Page pictures* draws each page of both files, reports how much of every page differs, opens the first changed page, and shows it as a red difference over the faded old page or side by side, with next and previous change buttons. Three sensitivities ignore faint changes. Pages are compared by position; extra pages in one file are listed; pages of different proportions are flagged as changed. Scanned files are called out, since there is no OCR.
- **Core logic** in `packages/core/src/compare-pdf.ts` (`compareText`, `collapseRows`, `pairPages`, `nextChangedPage`) on top of the existing `diffText` and `diffPixels`. Writing its tests caught a bug before release: a line diff treated a last line without a trailing newline as different from the same line followed by more text, so adding a line wrongly marked the line before it as changed. Unit tests in `packages/core/tests/compare-pdf.test.ts`; e2e and a11y in `e2e/compare-pdf.spec.ts`.

### Added: Remove Blank Pages

- **New tool: `/tools/remove-blank-pages`.** Draws every page small in the tab, measures how much of it is clearly darker than the paper, and marks the blank ones. Three sensitivities (Strict: only empty pages; Normal: also scanner dust and a lone page number; Loose: also a footer line or stamp), page previews with the measured share of content, a per-page override, and a filter that shows only the pages to be removed. Checking has progress and can be stopped; unchecked pages are kept. Limited to 1,000 pages.
- **Core logic** in `packages/core/src/remove-blank-pages.ts` (`inkRatio`, `pagesToRemove`, `removeBlankPages`). The paper colour is taken as the most common brightness, so cream or grey scans are not mistaken for content; the page edge and lone dark pixels are ignored. The sensitivity limits were set from measured pages (empty 0, dust about 0.004%, a lone page number about 0.005%, a footer line about 0.04%, a short heading about 0.3%) and are documented next to `BLANK_LIMITS`. Unit tests in `packages/core/tests/remove-blank-pages.test.ts`; e2e and a11y in `e2e/remove-blank-pages.spec.ts`.
- Delete PDF Pages no longer lists "remove blank pages from pdf" as a secondary query, because the new tool owns it.

### Added: Crop PDF; fixes to the PDF tools

- **New tool: `/tools/crop-pdf`.** Trim margins off every page, or only the pages you choose, in millimetres, inches or points. A live preview shades the part that will be removed, and *Detect blank borders* measures the white border of a page for you. Margins are measured on the page as you see it, so rotated pages and pages whose box does not start at 0,0 are cropped correctly. It sets the CropBox (and, by default, the MediaBox); the trimmed parts stay in the file and the tool says so.
- **Core logic** in `packages/core/src/crop-pdf.ts` (`cropPdf`, `croppedRect`, `detectBlankMargins`), with unit tests in `packages/core/tests/crop-pdf.test.ts` and an e2e spec in `e2e/crop-pdf.spec.ts`.
- **Split PDF** parsed the whole file once for every output part, so splitting a large file into single pages took quadratic time. It now parses once. The page labels for non-contiguous parts (`1, 3, 5`) are correct and a stale result is cleared when the inputs change.
- **Add Page Numbers** and **Add Watermark** now place text correctly on rotated pages and on pages whose crop box does not start at the origin (shared `displayToPageSpace` in `@toolwright/core/pdf`). A start number of 0 is no longer turned into 1.
- **PDF Metadata Editor** keeps keywords comma-separated (pdf-lib joined them with spaces).
- **Rotate PDF** turns a page once even when it is listed twice (`1-3, 2`).
- Removed the unused `sign-pdf` scaffold stub from `@toolwright/core`; the real logic stays in `pdf-sign.ts`. Added `packages/core/tests/pdf.test.ts`, which covers every core PDF operation including password-protected and corrupt files.

### Added: JWT Generator & Signer

- **New tool: `/tools/jwt-generator`.** Build, sign, and verify JSON Web Tokens entirely inside your browser using the native Web Crypto API (`crypto.subtle`). Supports HMAC algorithms (`HS256`, `HS384`, `HS512`) and unsecured tokens (`none`). Features live JSON validation for header and payload, quick expiration presets (+15m, +1h, +24h, +7d) and automatic `iat` updates, custom or cryptographically random secret key generation, and one-click token and cURL copy actions.
- **Core logic** in `packages/core/src/jwt-generator.ts`: validates JSON schemas, manages time-based claims (`exp`, `nbf`, `iat`), generates secure HMAC keys, and calculates HMAC-SHA signatures via Web Crypto. 100% unit test coverage in `packages/core/tests/jwt-generator.test.ts`.
- **SEO and docs**: keyword-map entry, generated docs, catalog count updated to 121 tools, smoke test coverage, and a11y compliance.

### Enhanced: Compress PDF with Photographic Detection and Visual Comparison Slider

- **Photographic Detection & Diagram Protection**: Added [`assessPhotographic`](packages/core/src/pdf-compress.ts) to evaluate Shannon entropy, color diversity, and gradient variance. Integrated into the background compression worker to detect photos versus graphics/line art: photographs are compressed according to user settings while diagrams, screenshots, and logos are automatically protected with a high quality floor to eliminate ringing artifacts. Fully tested in `packages/core/tests/pdf-compress.test.ts`.
- **Side-by-Side & Split Comparison Slider**: Added [`PdfCompareSlider`](packages/tools/src/shared/pdf-compare-slider.tsx) to `/tools/compress-pdf`. Enables interactive split-screen overlay and side-by-side comparison across any page of the PDF before downloading, rendered locally with PDF.js.

### Enhanced: Extract PDF Pages, Delete PDF Pages, Mermaid Editor, and SVG Optimizer

- **Interactive Page Previews in PDF Page Tools**: Added [`PdfPageSelector`](packages/tools/src/shared/pdf-page-selector.tsx) to both `/tools/extract-pdf-pages` and `/tools/delete-pdf-pages`. Renders on-demand page thumbnails with PDF.js and provides bidirectional synchronization between the text range input and interactive thumbnail cards. Includes *Select all*, *Clear*, *Invert* actions, and live page counters.
- **Range Formatter Logic**: Added [`formatPageRanges`](packages/core/src/pdf.ts) in `@toolwright/core/pdf` to format zero-based page indexes into sorted, deduplicated range strings (e.g. `1-3, 5, 7-8`), with unit tests.
- **Copy PNG in Mermaid Editor**: Added direct clipboard PNG copying to `/tools/mermaid-editor` via the Web Clipboard API (`ClipboardItem`).
- **Cleaned SVGO Plugins**: Cleaned up SVGO plugin configuration in [`packages/core/src/svg-optimize.ts`](packages/core/src/svg-optimize.ts) to eliminate SVGO warnings.
- **Updated Catalogue Count**: Synchronised the total tool count to 120 in `README.md`.

### Added: Extract PDF Images

- **New tool: `/tools/extract-pdf-images`.** Pull the original embedded pictures out of a PDF as JPG or PNG files. JPEG streams are saved unchanged; lossless images are reconstructed as PNGs; JPEG 2000, CCITT fax and JBIG2 images are skipped with a note. Duplicate images across pages are only listed once. Download individual images or a single ZIP, all in the browser.
- **Core logic** in `packages/core/src/extract-pdf-images.ts`: walks page resources and image XObjects with pdf-lib, with unit tests in `packages/core/tests/extract-pdf-images.test.ts`.
- **SEO and docs**: keyword-map entry, generated docs, sitemap `lastmod`, an e2e test and a11y coverage for the new page.

### Added: APNG Maker

- **New tool: `/tools/apng-maker`.** Combine two or more PNG frames into a single animated PNG (APNG) with a configurable frame delay and loop count. Frames can be reordered before exporting. Core logic in `packages/core/src/apng-maker.ts` uses `@pdf-lib/upng` to decode frames and encode the animation locally, with unit tests in `packages/core/tests/apng-maker.test.ts`.
- **SEO and docs**: keyword-map entry, generated docs, sitemap `lastmod`, an e2e test and a11y coverage for the new page.

### Added: Text-to-Speech Preview tool

- **New tool: `/tools/text-to-speech`.** Type or paste text and hear it read aloud with any voice available in your browser. Adjust speed, pitch and volume; use the sample to test voices; and pause, resume or stop playback. Everything stays on the device — no upload, no recording.
- **Core logic** in `packages/core/src/text-to-speech.ts`: text chunking, voice selection, option normalisation and CSP-safe detection of speech synthesis support, with unit tests in `packages/core/tests/text-to-speech.test.ts`.
- **Shared hook** in `packages/tools/src/shared/use-speech-synthesis.ts` wraps the Web Speech API for React tools.
- **SEO and docs**: keyword-map entry, generated docs, sitemap `lastmod`, and an e2e test plus a11y coverage for the new page.

### Added: TOML Validator, GraphQL Query Validator, Data Matrix and PDF417 generators

- **New tool: `/tools/toml-validator`.** Paste a TOML document to validate it against the TOML 1.0 spec and see the equivalent JSON. Errors include line and column numbers. Core logic in `packages/core/src/toml-validator.ts` using `@ltd/j-toml`, with unit tests.
- **New tool: `/tools/graphql-validator`.** Paste a GraphQL query and an optional SDL schema to check syntax and schema match locally. Errors include line and column numbers. Core logic in `packages/core/src/graphql-validator.ts` using `graphql-js`, with unit tests.
- **New tools: `/tools/data-matrix-generator` and `/tools/pdf417-generator`.** Type text and generate a Data Matrix or PDF417 barcode as a downloadable SVG. Rendering uses `bwip-js` loaded on demand via `packages/tools/src/shared/barcode-2d.ts` so the main bundle does not pay for it on other pages. Validation and length limits live in `packages/core` with unit tests.
- **SEO and docs**: keyword-map entries, generated docs, sitemap `lastmod`, and e2e tests plus a11y coverage for all four new pages.

### Fixed: the request board

- **A database outage no longer looks like a bug.** On the live site `GET /api/requests` answered `500 Something went wrong on our side` and the board gave visitors no way forward. A database that cannot be reached, refuses the login or has no tables now gives `503` with `Retry-After: 60` and the code `unavailable`; the board shows "The board is taking a break" with a *Try again* button, and nothing a visitor typed is lost. The app also stops waiting for an unreachable database after 10 seconds.
- **The home page ticket now does what its button says.** "Add to the board" used to open the request page with the text prefilled, which read as a failed submit. It now sends a real idea to the board and confirms it in place; a duplicate, a rate limit or an outage keeps the typed text and links to the board.
- **Status filter** on the board (All, Open, Planned, In progress, Shipped) and a link to the contribution guide for anyone who wants to build an idea.

### Added: deploy checks and link previews

- **`GET /api/health`** reports whether the server is up and whether the board's database answers (`ok`, `unreachable`, `rejected`, `not_migrated` or `error`), with no connection string or error text. 200 when healthy, 503 otherwise.
- **`npm run check:deploy`** (`scripts/check-deploy.mjs`) reads a live site and prints PASS, WARN or FAIL with a fix for each: HTTPS and the http redirect, the `www` redirect, the security headers, injected scripts, service-worker caching, `robots.txt`, the sitemap, `llms.txt`, the social card, a WhatsApp-style request, the database and the IndexNow key. Read-only; exits 1 on a failure.
- **A go-live checklist** in [docs/maintainers.md](docs/maintainers.md), a database troubleshooting table, Cloudflare settings to review, and `.env.example` now lists `TOOLWRIGHT_AI_TRAINING` and the SSL note for `DATABASE_URL`.
- **A social card for every page.** Guides, categories, `/tools`, `/requests`, `/about`, `/privacy` and `/contribute` had shared the home card (captioned "TOOL CATALOGUE"); each now has its own. Image tags gained `og:image:type` and `secure_url`, guides are `og:type` article with their real dates, and the article structured data points at the guide's own card. Details in [docs/seo.md](docs/seo.md#link-previews-whatsapp-facebook-linkedin-x-telegram-slack-discord).
- **Tests:** `packages/db/tests/health.test.ts`, `apps/web/tests/health.test.ts`, `check-deploy.test.ts`, ticket and board cases in `home.test.tsx` and `request-board.test.tsx`, and in `e2e/seo.spec.ts` a check that every sitemap page has a card that resolves as a 1200x630 PNG under 300 KB and that WhatsApp, Facebook, X, LinkedIn, Telegram, Slack and Discord requests get the tags in the head.

### Added: search and answer-engine optimisation

Details and rationale in [docs/seo.md](docs/seo.md). Nothing here adds analytics, a third-party script or a network call from a tool.

- **Search copy for all 110 tools** (new optional `ToolMeta` fields, each with tests): `primaryKeyword` (unique), `seoTitle` (25-47 characters, no brand; the full title is 60 or fewer), `seoDescription` (110-160), `answer` (an answer-first first paragraph) and `nextStep`. Every tool now has a FAQ and at least three steps (58 gained a FAQ, 65 gained steps).
- **Keyword and intent map** (`packages/tools/src/seo/keyword-map.ts`, generated [docs/keyword-map.md](docs/keyword-map.md), `npm run docs:seo`). Volume and difficulty are marked as estimates.
- **Category landing pages** have their own H1, title, description and a 100-200 word introduction.
- **Guides** (`/guides`, 7 guides): compress a PDF without uploading it, reduce a PDF under 1 MB, merge PDFs without uploading, what EXIF data is, JPG vs PNG vs WebP, how to tell whether a tool uploads your files, and CIDR notation. Each has a byline, true dates, an FAQ and Article markup.
- **Structured data** moved into `lib/structured-data.ts` and extended: WebApplication with `featureList` and an inline publisher, Organization and WebSite (with a working SearchAction) on the home page, ItemList for the catalogue and categories, BreadcrumbList everywhere, Article for guides. A visible FAQ on the home page.
- **`/llms.txt` and `/llms-full.txt`**, generated from the registry.
- **`robots.txt` policy** for search and answer crawlers (always allowed) and AI training crawlers (allowed by default, `TOOLWRIGHT_AI_TRAINING=block` turns them off).
- **Sitemap** with real `lastmod` dates (`scripts/gen-lastmod.mjs`) instead of the build time, and no `priority` or `changefreq`; guides added (133 URLs).
- **`www` to apex redirect** (308), `X-Robots-Tag: noindex` on the API and the offline page, a one-day cache for the PDF.js files, a default social card, per-page titles, descriptions and social cards (the home page and static pages used to share the home page's), and per-tool image alt text.
- **`scripts/indexnow.mjs`** for submitting changed URLs to Bing and other IndexNow engines from your own machine.
- **Tests:** `packages/tools/tests/seo.test.ts`, `keyword-map.test.ts`, `apps/web/tests/seo.test.ts`, `indexnow.test.ts` and `e2e/seo.spec.ts` (raw HTML, no JavaScript).

### Changed: search

- Titles read `<keyword page title> | Toolwright` instead of `<name>: Free & Private Online Tool · Toolwright`.
- `/tools` renders the whole catalogue on the server (it used to have no tool links in its HTML) and no longer shifts when the interactive catalogue loads (layout shift 0.396 to 0).
- The "Also searched as" keyword list is gone from tool pages; `keywords` now only feeds the in-site search.
- The Geist Mono font is preloaded: a late swap re-wrapped the breadcrumb and moved the page (layout shift about 0.14 to 0 on two tools).
- Compress PDF is now one of the featured tools on the home page; the home toolbox shows 14 tools.
- The home page description no longer says "70+ tools"; the README no longer claims there are no file-size limits (a few tools cap size, and say so).

### Changed

- The footer line about fonts and paper colour is replaced by "Developed and maintained by raydan.dev".
- The public repository is now https://github.com/RaydanAridiCS/toolwright (site links, README, CONTRIBUTING, Dockerfile, `.env.example`, issue template).

### Changed: the "Workshop Ledger" redesign

The first version looked like a generic generated landing page. The whole interface was redesigned around one idea: a tool catalogue kept by a careful workshop. Read [docs/design-language.md](docs/design-language.md) for the why and [docs/design-system.md](docs/design-system.md) for the how.

- **Removed** the indigo/purple gradients, gradient headline, glow blobs, grid-fade backdrop, glass header, eyebrow pill above the headline, status chips on tool pages and the uniform grid of rounded cards with tinted icon squares.
- **New identity**: warm paper and ink, patina-green accent, highlighter-lime marker; Bricolage Grotesque, Instrument Sans and Geist Mono (self-hosted); sharp 2–4px corners; flat surfaces with hard offset shadows only on pressable things; paper grain at 3–5% opacity.
- **Light paper is now the default theme** for everyone; the toggle cycles Light → Dark → System. Dark "ink" has its own visible hard-shadow color.
- **New home page**: asymmetric hero ("Do the job. Keep the data.") with a *working* bench (JSON, Base64, Hash, Case run the real core functions), a ruler, the toolbox as a numbered ledger with drawn glyphs, drawers (categories), a proof section with a live request log and a "Try to make it leak" button, and a ticket that carries an idea to the request board.
- **Network ledger**: tool pages, the hero and the footer show how many requests this page made to other origins, measured in the browser with Resource Timing (see [docs/privacy-model.md](docs/privacy-model.md) for what it does and does not prove).
- **Catalogue, categories and tool pages** use ledger rows, a category rail, mono breadcrumbs, the *Plate* (crop marks, caption strip, status line), numbered how-to steps and a ruled FAQ.
- **New brand assets**: logo mark (spanner head with a marker underline), favicon, app icons, manifest colors and Open Graph images.
- **Shared primitives restyled** (so all 71 tools follow): `Button`, `Field` controls, `Toggle`, `SegmentedControl`, `Badge`, `Alert`, `Stat`/`StatGrid`, `Panel`, `FileDropzone`, `Kbd`. New: `Plate`, `StatusLine`, `ResultSlab`.
- **Tools sweep**: tinted result boxes replaced by `ResultSlab` (loan, compound interest, tip, unit converter, cron); error, status and checker backgrounds restyled; default sample colors use the brand palette.
- Full-screen numbered mobile menu; command palette restyled with a marker selection; no horizontal scroll at 360px.

### Added

- Five tools from the roadmap, bringing the catalogue to 76:
  - **JSON Diff** compares two JSON documents by structure and lists added, removed and changed paths, with an option to ignore array order.
  - **cURL to Fetch Converter** turns a copied cURL command into `fetch` code and notes any option fetch cannot reproduce. It keeps the command out of shareable links because commands often contain tokens.
  - **JSON Schema Generator** infers a schema from a sample, merging list items so keys missing from some become optional.
  - **PDF Page Organizer** reorders, turns, duplicates and removes pages from one list, and can collate a double-sided scan.
  - **Favicon Generator** makes `favicon.ico`, PNG icons for browsers, iOS and Android, a web app manifest and the HTML tags, as one ZIP.
- Five more tools, bringing the catalogue to 81:
  - **JSONPath Tester** runs a JSONPath query (filters, slices, wildcards, recursive search) against pasted JSON and lists each match with its path. Queries are parsed, never evaluated as code.
  - **HTML to Markdown Converter** turns pasted HTML into GitHub-flavoured Markdown with headings, lists, links, code blocks and tables. Scripts, styles and `javascript:` links are dropped.
  - **HTTP Header Explainer** explains request or response headers in plain English, breaks down cache, cookie, HSTS and CSP values, and adds a security checklist. It keeps pasted headers out of shareable links because they often hold cookies and tokens.
  - **Mortgage Affordability Calculator** finds the highest home price that fits the 28/36 lender rules, with a monthly breakdown that includes tax, insurance, dues and mortgage insurance.
  - **Salary and Hourly Pay Converter** converts pay between hourly, daily, weekly, every two weeks, twice a month, monthly, quarterly and yearly for a custom work schedule.
- **Compress PDF** brings the catalogue to 82. It is the first tool that changes a PDF's size in a meaningful way, and it has two modes:
  - **Keep text** recompresses the JPEG photos inside the PDF (quality and maximum resolution from Light, Balanced and Strong presets or custom values) and leaves text, links, forms and bookmarks alone. It runs in a Web Worker. Images it cannot handle (lossless, black-and-white scans, JPEG 2000, CMYK) are listed by reason instead of being skipped silently.
  - **Smallest file** draws every page with PDF.js and rebuilds the PDF from JPEGs, after a warning that selectable text, links, forms and bookmarks are lost.
  - A result is only offered when it is smaller than the original (at least 10% smaller for Smallest file); otherwise the original is offered. Files over 200 MB, and over 1,000 pages for Smallest file, are refused with a pointer to Split PDF. Progress and a Cancel button are shown for every run.
  - PDF.js (`pdfjs-dist` 6.4.299, which needs Node 22.13 or newer to install without a warning) is loaded only when Smallest file starts. Its worker, fonts and character maps are served from this site (`scripts/copy-pdfjs-assets.mjs` copies them into `apps/web/public/pdfjs/` before `dev` and `build`), so the Content Security Policy is unchanged. WebAssembly stays off because the policy has no `'wasm-unsafe-eval'`; PDF.js falls back to its JavaScript decoders.
  - New: `packages/core/src/pdf-compress.ts` with real PDF fixtures in `packages/core/tests/fixtures/pdf/` (made by `scripts/make-pdf-fixtures.mjs`), `RunProgress` in the shared PDF UI, a test that keeps PDF.js out of every other bundle, and the service worker now caches `/pdfjs/` files for offline use.
- **Page previews in the PDF Page Organizer.** Every row now shows a picture of its page instead of a generic icon, and the picture turns when you turn the page. PDF.js is loaded only after a file is dropped, previews are drawn one at a time and only for rows that scroll into view (a 300-page file draws a few dozen), and everything is released when the file is removed. If a page cannot be drawn the row keeps its icon and the tool works as before. The renderer is shared with Compress PDF (`packages/tools/src/shared/pdf-raster.ts`).
- **The home page bench now runs the real tools.** The four text demos (JSON, Base64, Hash, Case) are replaced by tabs for Merge PDF (the default), Compress PDF, Organize pages, Images to PDF and Compress images. Each tab is the same component as the full tool page, loaded after the page is idle and only for tabs you open, with the network counter underneath. Using the bench does not touch the address bar or the "recently used" list.
- Ten more tools, bringing the catalogue to 92:
  - **Fetch to cURL Converter** turns a `fetch(...)` call into a cURL command (headers, JSON, `URLSearchParams`, `FormData`, `new Request`). The code is read as text and never evaluated, variables are kept as `${name}` with a note, and it keeps pasted code out of shareable links. Round-trip tests run its output back through the cURL parser.
  - **JSON Merge (Three-Way)** merges two edited JSON files with the original they came from, like `git merge`: key order is kept, conflicts are listed with JSONPath-style paths, and arrays can be treated as one value, as a set, or matched by an ID property.
  - **GraphQL Formatter** formats and minifies queries, mutations, fragments and schema definitions, with line-numbered errors. Tests check it is idempotent and loses no tokens.
  - **Dockerfile Linter** reports about 30 common problems with a line number and a fix for each (unpinned images, running as root, `apt-get` without `-y`, `curl | sh`, secrets in `ENV`, bad `COPY` destinations and stage names).
  - **YAML Validator and Linter** gives the line and column of an error and flags traps such as unquoted `yes`/`no`, leading-zero numbers and versions like `3.10`, with a size-capped JSON view.
  - **Readability Score Checker** computes Flesch Reading Ease, Flesch-Kincaid, Gunning Fog, SMOG, Coleman-Liau and ARI for English text, plus reading time and the hardest sentences. The formulas are tested against their published definitions; syllable counting is approximate and the tool says so.
  - **BMI Calculator** in metric or imperial units with the WHO adult scale, the healthy weight range, and plain notes on what BMI cannot tell you. It refuses ages under 18 and keeps health data out of the URL.
  - **Unit Price Comparison** ranks products by price per 100 g, litre, item or metre across metric and US units, including multipacks.
  - **Meeting Time Planner** finds the windows when everyone is inside working hours across time zones for a chosen day, using the platform's real daylight-saving data (tests cover the weeks when the US and Europe have changed clocks on different dates, and 23 and 25 hour days). Shareable link.
  - **Sign PDF** places a drawn, typed or uploaded signature on a page preview, with drag, resize and keyboard nudging, for one page, the last, all or a list, plus an optional date line. Positions are converted correctly for pages stored turned by 90, 180 or 270 degrees (tested by reading the output back). It warns that this is a picture, not a digital signature, and when a file already carries one.
- **Mermaid Diagram Editor** (catalogue: 93). Write Mermaid text and see flowcharts, sequence, class, state, ER, Gantt, pie, journey, git, mind map, timeline, quadrant, C4, XY, Sankey, block, architecture, packet, kanban and requirement diagrams. Choose a theme and background, download SVG or PNG (2x and 3x), copy the SVG, or share the diagram as a link. `mermaid` 12.2.0 is loaded only when the tool opens (about 640 KB gzipped, in many on-demand chunks; the home page and other tools never load it), in `securityLevel: "strict"` with plain SVG labels, and shown through an `<img>` so a diagram can never run script. A browser test draws every example and the rarer diagram types under the production Content Security Policy and tries script injection through labels and `click` links.
- Eleven SVG and GIF tools, bringing the catalogue to 104. All run in the browser, and every picture, SVG and GIF stays on the device:
  - **SVG Optimizer** shrinks one or many SVGs with SVGO (run in a Web Worker, fetched only when a file is added), with before/after pictures, a choice of decimals, options to keep ids and accessible text, and a ZIP of all results. A result that is not smaller is returned as it was.
  - **SVG Editor** has live preview on white, dark or transparent, format, auto-fix for a missing `xmlns` or `viewBox`, exact size from the viewBox, padding, and SVG or PNG export.
  - **SVG Sanitizer** removes scripts, event handlers, `foreignObject`, links to other sites, CSS `@import` and external `url()`, and animation that could set a `javascript:` link (DOMPurify plus SVG rules), then lists exactly what was taken out.
  - **SVG to Data URI**, **SVG to React** (JS or TSX, `currentColor`, `memo`, props), **SVG Path Tools** (absolute/relative, curves, reverse, move/scale/rotate, length and bounds), **SVG Recolor** (colour list, replace, invert, grayscale, lighten, darken, `currentColor`, undo), **SVG Shape Generator** (seeded blobs, waves, polygons, stars; SVG and PNG export) and **Image to SVG** (tracing in a worker, black and white or colour).
  - **GIF Maker** joins pictures into an animated GIF with reordering, fit/crop/stretch, delay, looping and colours. **GIF Editor** trims, drops frames, reverses, boomerangs, changes speed, rotates, flips, resizes and re-encodes with an optimize step, and can save every frame as PNG in a ZIP. GIF work runs in a worker and can be cancelled.
  - New core modules (no DOM): `svg-xml` (a small iterative XML reader and writer), `svg-optimize`, `svg-tools`, `svg-data-uri`, `svg-to-jsx`, `svg-path`, `svg-colors`, `svg-shapes`, `svg-report`, `gif-tools`, `image-trace`, with real GIF fixtures made by a different encoder (`scripts/make-gif-fixtures.mjs`). New dependencies, exact versions, all in `@toolwright/core`: `svgo`, `gifenc`, `omggif`, `imagetracerjs`. A test keeps each of them behind a single module that only workers load.
- Six more tools, bringing the catalogue to 110. All run in the browser, and every picture, PDF and file stays on the device:
  - **Crop, Rotate & Flip Image** crops a JPG, PNG or WebP with a draggable box (or typed left, top, width and height, or the arrow keys), free or at a fixed shape (1:1, 4:3, 3:2, 16:9 and more, or your own), turns it in quarter steps, flips it, and straightens a crooked photo by up to 45 degrees with a one-click "remove empty corners". A photo's EXIF turn is honoured and its camera and location data is not copied to the new file.
  - **PDF to Images** draws the pages you choose (or all of them) as PNG, JPG or WebP at 72 to 300 DPI, page by page with progress and a Cancel button, and saves them one at a time or as one ZIP. Very large pages are drawn a little smaller instead of failing, and a run stops with what is finished if the pictures pass 400 MB.
  - **PDF to Text** reads the text layer of a PDF and rebuilds lines, paragraphs and words split by a hyphen from the position of each piece of text. It marks pages if you ask, and says plainly when a PDF is a scan (there is no OCR).
  - **XML Formatter & Converter** checks XML with the line and column of the first problem, formats it (2 or 4 spaces, or tabs), shrinks it, and converts it to JSON and back. Entities from a DOCTYPE are never expanded and nothing external is loaded, so "billion laughs" files are harmless. Text, entities and CDATA keep their original spelling, and mixed content is left alone.
  - **IP & Subnet Calculator** works with IPv4 and IPv6: a network's netmask, wildcard, range and host count, splitting by prefix, subnet count or hosts needed, an address range turned into the fewest CIDR blocks, "is this address in that network", and merging a list of addresses, blocks and ranges. Leading zeros such as `010.0.0.1` are refused because systems disagree about them.
  - **Barcode Generator** makes Code 128, EAN-13, UPC-A, EAN-8, Code 39, Interleaved 2 of 5 and ITF-14 as SVG or PNG, adds or checks the check digit, and warns about colours that would not scan.
  - New core modules (no DOM): `image-crop`, `pdf-to-images`, `pdf-to-text`, `xml-formatter`, `subnet-calculator` and `barcode-generator`. `shared/pdf-raster.ts` (still the only file that mentions PDF.js) gained `renderPagesToImages` and `extractPdfText`, and `shared/image-crop-render.ts` does the canvas drawing for the crop tool. No new dependencies and no new workers.
  - New end-to-end spec `e2e/more-tools.spec.ts`, and all six pages are in the accessibility scan.
- Dockerfile (multi-stage, optional standalone output, `migrate` target) for maintainers; documented only in [docs/maintainers.md](docs/maintainers.md).
- `docs/design-language.md`, a rewritten `docs/design-system.md`, `docs/images/` screenshots and `npm run screenshots`.
- Design guardrails as tests: `apps/web/tests/design-rules.test.ts` (no gradients, glows, blur, pills, purple or orange, marketing filler) and `tokens.test.ts` (WCAG AA for every text pair in both themes).
- Optional visual snapshots: `npm run e2e:visual` (per-OS baselines, excluded from CI).
- Design checklist in `CONTRIBUTING.md` and the pull request template.

## [0.1.0]

First version: 71 browser-only tools across Developer, PDF, Image, Text, Encoders & hashes, Color & design, Generators and Calculators; command palette; favorites and recents; installable and offline-capable; strict CSP with end-to-end privacy tests; WCAG A/AA audits; request board with an in-memory or Postgres (Drizzle) store.
