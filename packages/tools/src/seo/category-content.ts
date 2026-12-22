import type { CategoryId, ToolFaq } from "../define";

/**
 * Search-facing copy for each category landing page. These pages aim at head terms such as "free pdf tools".
 * `intro` is 100-200 words in total, written for people (and answer engines) who have not seen the tools yet.
 * `mostUsed` is an editorial "Start here" pick (up to 6 slugs from this category), not a usage measurement.
 */
export interface CategoryContent {
  /** Page H1. */
  h1: string;
  /** Title without the brand, 25-47 characters. */
  seoTitle: string;
  /** Meta description, 110-160 characters. */
  seoDescription: string;
  /** Paragraphs shown under the H1. */
  intro: string[];
  /** Up to 6 editorial starting tools belonging to this category. */
  mostUsed: readonly string[];
  /** 3 to 5 honest, category-wide questions and answers. */
  faq: readonly ToolFaq[];
}

export const CATEGORY_CONTENT: Record<CategoryId, CategoryContent> = {
  pdf: {
    h1: "Free PDF tools that run in your browser",
    seoTitle: "Free PDF Tools: Merge, Split, Compress, Sign",
    seoDescription: "Free online PDF tools: merge, split, compress, rotate, sign and convert PDFs. No upload, no sign-up, no watermark. Files stay on your device.",
    intro: [
      "These PDF tools do the everyday jobs: merge several files into one, split a PDF into parts, pull out or delete pages, rotate sideways scans, compress a large file, add page numbers or a watermark, sign a document, write a CV, turn photos of paper into a scanned PDF, and turn pages into pictures or text.",
      "Everything runs in your browser. Your PDF is read from your disk into the page's memory, changed there and saved back to your disk, so nothing is uploaded, you do not sign up, and the results carry no watermark of ours.",
      "Because the work happens on your device, very large files are limited by your device's memory, and a few jobs have honest limits that each tool page spells out: Compress PDF cannot make a file bigger, PDF to Text cannot read a scan, and Sign PDF adds a visible signature, not a certified digital one.",
    ],
    mostUsed: ["merge-pdf", "compress-pdf", "split-pdf", "edit-pdf", "sign-pdf", "pdf-organizer"],
    faq: [
      {
        question: "Are PDF files uploaded to a server?",
        answer:
          "No. Every PDF tool reads your file into your browser tab, processes it locally and saves the result back to your disk. You can verify this in your browser's Network tab while running any tool.",
      },
      {
        question: "Is there a file size or page limit?",
        answer:
          "There are no account quotas or paywalls, though your device's memory sets a practical limit. The tools also have caps of their own: Merge PDF and Split PDF accept files up to 500 MB, Compress PDF up to 300 MB (and 1,000 pages in Smallest file mode), and Remove Blank Pages checks up to 1,000 pages.",
      },
      {
        question: "Do the PDF tools work with password-protected files?",
        answer:
          "Yes. Tools that read PDFs prompt for the open password in your browser, decrypt the file locally and continue. Protect PDF adds AES-256 encryption, and Unlock PDF removes RC4 and AES passwords, all without sending the password anywhere.",
      },
      {
        question: "Do the PDF tools work offline?",
        answer:
          "Yes, once the page and any assets a tool needs (such as PDF.js for page previews or local OCR language data for Searchable PDF) have been loaded by your browser.",
      },
    ],
  },
  image: {
    h1: "Free online image tools with no upload",
    seoTitle: "Free Online Image Tools: Compress, Resize, Crop",
    seoDescription: "Free image tools that run in your browser: compress, resize, crop, convert, strip EXIF data and edit GIFs. No upload and no sign-up.",
    intro: [
      "This drawer covers the common picture jobs: compress JPG, PNG and WebP files, resize photos, crop and straighten them, make a passport photo of the right size, join several into one picture, convert between formats, read or remove the hidden EXIF data, cover names and faces before sharing, read the labels that say whether AI made a picture, turn a picture into Base64 or SVG, convert SVG to PNG, and make or edit animated GIFs.",
      "Your pictures are opened by your own browser and processed in the page, so they are never uploaded. There is no account, and nothing is added to the result. You can check this in your browser's Network tab while you work.",
      "A few things are worth knowing. JPG and WebP are lossy, so each save at a lower quality loses some detail. PNG is lossless, so it only gets smaller if you resize or switch format. And limits such as the largest picture a browser can draw depend on your device, so very large images can be refused.",
    ],
    mostUsed: ["image-compressor", "image-converter", "image-resizer", "image-crop", "exif-remover", "image-target-size"],
    faq: [
      {
        question: "Are my photos uploaded when I compress, resize or convert them?",
        answer:
          "No. Decoding, resizing, cropping, EXIF stripping and encoding all happen inside your browser on your own device. Nothing is uploaded and no watermark is added.",
      },
      {
        question: "Which image formats are supported?",
        answer:
          "The core converter, compressor and resizer accept common browser formats including JPG, PNG, WebP, GIF, BMP and AVIF, and write JPG, PNG, WebP and AVIF where your browser supports AVIF encoding. Separate tools handle animated GIFs, APNG, SVG tracing and OCR.",
      },
      {
        question: "Why can PNG files stay the same size when compressed?",
        answer:
          "PNG is a lossless format, so a quality slider does not apply to it. To make a PNG substantially smaller, resize its dimensions or convert it to WebP or JPEG.",
      },
      {
        question: "Does removing EXIF data recompress my photo?",
        answer:
          "No. EXIF & Metadata Remover strips GPS and camera metadata from JPEG and PNG files losslessly without re-encoding the pixels. Tools that redraw pixels (such as Crop or Resize) also leave EXIF metadata out of the saved file.",
      },
    ],
  },
  developer: {
    h1: "Free developer tools that never see your code",
    seoTitle: "Free Developer Tools: Format, Decode, Test",
    seoDescription: "Free online developer tools: JSON formatter, JWT decoder, regex tester, subnet calculator, cURL converter and more. Runs in your browser.",
    intro: [
      "Format and validate JSON, YAML, XML, SQL and GraphQL. Decode a JWT or a certificate, test a regular expression or a JSONPath, explain a cron schedule or a set of HTTP headers, convert between cURL and fetch, take the cookies out of a HAR file, compare .env files, work out subnets, generate TypeScript from JSON, and sanitize SVG or turn it into React components and data URIs.",
      "These are the tools people paste real work into: tokens, queries, configuration, headers. That is why they run in your browser and send nothing anywhere. The page can only talk to its own origin, which the browser enforces, and you can confirm it in the Network tab.",
      "Each tool says what it does not do. The XML formatter checks well-formedness, not schema validity. The JWT decoder verifies HMAC signatures, not RSA ones. The regex tester uses the JavaScript engine, so other flavors can differ in the details.",
    ],
    mostUsed: ["json-formatter", "jwt-decoder", "regex-tester", "cron-explainer", "sql-formatter", "subnet-calculator"],
    faq: [
      {
        question: "Is it safe to paste tokens, configs or queries here?",
        answer:
          "Every developer tool runs locally in your browser under a strict Content Security Policy that blocks outbound network calls. Tools that handle secrets — including JWT Decoder, JWT Generator, cURL to Fetch, Fetch to cURL and HTTP Header Explainer — also disable URL sharing so inputs are never written into the address bar.",
      },
      {
        question: "Does JWT Decoder verify RS256 or ES256 signatures?",
        answer:
          "JWT Decoder decodes headers, payloads and expiry timestamps for any standard JWT, and verifies signatures for HMAC algorithms (HS256, HS384 and HS512) using Web Crypto. Asymmetric RSA and ECDSA signature verification is not built in.",
      },
      {
        question: "Which regular expression flavor does Regex Tester use?",
        answer:
          "It runs your browser's built-in JavaScript RegExp engine, supporting g, i, m, s, u and y flags, named capture groups and lookbehind. PCRE-only or Python-only syntax can behave differently.",
      },
      {
        question: "Do XML, YAML and JSON validators check schemas or only syntax?",
        answer:
          "JSON Formatter, YAML Validator, TOML Validator and XML Formatter check syntax (and common YAML pitfalls). For schema validation, use JSON Schema Validator or GraphQL Query Validator.",
      },
    ],
  },
  text: {
    h1: "Free online text tools",
    seoTitle: "Free Online Text Tools: Count, Clean, Compare",
    seoDescription: "Free text tools: word counter, case converter, text diff, find and replace, sort lines and more. They run in your browser, so your text stays private.",
    intro: [
      "Count words and characters, change text case, compare two versions of a document, find and replace in bulk, sort and deduplicate lists, clean up stray spaces and line breaks, reverse text, make URL slugs, check readability, see the stock phrases and chat leftovers in a draft, and copy an AI answer into Word or an email with its formatting.",
      "Text is often private: drafts, contracts, customer lists, code. These tools process it in your browser and never send it anywhere, so you can paste what you would not paste into a form on a website you do not know.",
      "They are plain tools for plain jobs, with sensible defaults so they work the moment you paste. Where a result is only a guide, such as a readability score, the tool page says so.",
    ],
    mostUsed: ["word-counter", "text-diff", "case-converter", "line-tools", "find-and-replace", "whitespace-cleaner"],
    faq: [
      {
        question: "Does any text I paste leave my browser?",
        answer:
          "Nothing is sent to a server. Counting, comparing, sorting, replacing and cleaning run locally in JavaScript. Several text tools keep your input in this page's link after the #, so do not share the link if it holds something private.",
      },
      {
        question: "Do the text tools handle accented characters and emoji accurately?",
        answer:
          "Yes. Tools such as Word & Character Counter and Text Reverser work with Unicode text, show UTF-8 byte counts alongside character counts, and keep multi-codepoint emoji intact.",
      },
      {
        question: "Can I compare code as well as prose?",
        answer:
          "Yes. Text Diff Checker compares any plain text line by line, word by word or character by character, with side-by-side and inline views plus a copyable unified patch.",
      },
    ],
  },
  data: {
    h1: "Free data converters for JSON, YAML and CSV",
    seoTitle: "Free Data Converters: JSON, YAML and CSV",
    seoDescription: "Convert JSON to CSV, CSV to JSON, JSON to YAML, YAML to JSON, change CSV delimiters and make Markdown tables. Free, in your browser.",
    intro: [
      "Move data between the formats you actually meet: an Excel workbook to CSV or JSON, JSON to CSV and back, JSON to YAML and back, CSV to TSV or from a semicolon-separated export to commas, and spreadsheet cells to a Markdown table. A CSV file can be opened as a table and cleaned, and two of them can be compared row by row.",
      "The conversion runs in your browser, so a configuration file with secrets in it, or a customer export, stays on your device. Quoting is kept intact, and each tool reports an error you can act on when the input is not valid.",
      "Converting between formats can lose information, because the formats do not hold the same things. CSV has no nesting, so nested JSON is flattened into dotted column names, and YAML comments do not survive a trip through JSON. The tool pages say what happens.",
    ],
    mostUsed: ["json-csv-converter", "excel-to-csv", "csv-viewer", "json-yaml-converter", "csv-delimiter-converter"],
    faq: [
      {
        question: "Are CSV exports or configuration files uploaded?",
        answer:
          "No. All parsing and conversion run inside your browser tab, so customer exports and config files stay on your device.",
      },
      {
        question: "What happens to nested JSON when converting to CSV?",
        answer:
          "Because CSV is flat, nested JSON objects are flattened into dotted column headers (such as user.email) so every field fits into a column. Going back from CSV to JSON keeps those column names as keys.",
      },
      {
        question: "Do YAML comments survive converting YAML to JSON and back?",
        answer:
          "No. JSON has no comment syntax, so converting YAML to JSON strips comments permanently. Formatting and key order can also change.",
      },
    ],
  },
  encoding: {
    h1: "Free encoders, decoders and hash generators",
    seoTitle: "Free Encoders and Hash Generators Online",
    seoDescription: "Base64, URL and HTML entity encoding, MD5 and SHA-256 hashes, Unicode escapes, hex and binary. Free, and everything runs in your browser.",
    intro: [
      "Encode and decode Base64 and URLs, escape and unescape HTML entities, strings and Unicode, turn text into hex or binary, compute MD5, SHA-1, SHA-256 and other hashes of text or files, and try classic puzzle ciphers such as ROT13 and Morse code.",
      "Encoding is not encryption. Base64, percent-encoding and the ciphers here hide nothing from anyone who wants to read the data, and MD5 and SHA-1 are not suitable for protecting passwords. The tool pages say when a result is only a representation.",
      "Hashes of files are computed in your browser, so a file never has to be uploaded to check its checksum.",
    ],
    mostUsed: ["base64-encoder", "hash-generator", "url-encoder", "html-entities", "string-escape", "hex-binary-converter"],
    faq: [
      {
        question: "Is Base64, URL encoding or ROT13 a form of encryption?",
        answer:
          "No. Encodings and classic puzzle ciphers (ROT13, Caesar, Morse) have no secret key and can be reversed immediately by anyone. Do not use them to hide secrets.",
      },
      {
        question: "Can Hash Generator check the checksum of a large file without uploading it?",
        answer:
          "Yes. File hashing reads the file directly in your browser and computes MD5, SHA-1, SHA-256, SHA-384, SHA-512 and CRC-32 locally without uploading a single byte. HMAC digests are available for text input only.",
      },
      {
        question: "Are MD5 and SHA-1 safe for storing passwords?",
        answer:
          "No. MD5 and SHA-1 are fast checksum hashes with known collision weaknesses and are unsuitable for password storage. Use them for legacy file checksums only.",
      },
    ],
  },
  design: {
    h1: "Free color, SVG and QR code tools",
    seoTitle: "Free Color, SVG and QR Code Tools Online",
    seoDescription: "Convert colors, check WCAG contrast, build palettes, make QR codes and favicons, and edit, optimize and recolor SVG. Free, in your browser.",
    intro: [
      "Convert colors between HEX, RGB, HSL and OKLCH, pick colors from an image, check WCAG contrast, build a color scale from one base color, make QR codes and a favicon pack, and work with SVG: edit, optimize, recolor, transform paths and generate shapes.",
      "Your images and SVG files are processed in your browser and are never uploaded. QR codes are static, so they never expire and nothing redirects through a tracking service.",
      "A contrast ratio tells you whether text is legible against its background, but it does not replace testing with real users. The tools show you the numbers and what they mean.",
    ],
    mostUsed: ["color-converter", "contrast-checker", "qr-code-generator", "svg-optimizer", "favicon-generator", "palette-generator"],
    faq: [
      {
        question: "Do QR codes created here expire or track scans?",
        answer:
          "No. Every QR code encodes your link, text, Wi-Fi details or contact card directly into the static pattern. There is no redirect URL, no scan limit and no tracking.",
      },
      {
        question: "Are my SVG files and brand images uploaded?",
        answer:
          "No. SVG optimization (via SVGO in a Web Worker), SVG editing, recoloring, color picking and favicon ZIP generation all run inside your browser.",
      },
      {
        question: "Which color formats and accessibility standards are covered?",
        answer:
          "Color Converter supports HEX, RGB, HSL, HSV, CMYK and OKLCH, and WCAG Contrast Checker tests ratios against WCAG 2.1 AA and AAA thresholds for normal and large text.",
      },
    ],
  },
  generators: {
    h1: "Free generators: UUIDs, barcodes, invoices and text",
    seoTitle: "Free Generators: UUIDs, Barcodes, Lorem Ipsum",
    seoDescription: "Generate UUIDs, ULIDs, barcodes, Data Matrix codes, invoices and lorem ipsum text. Free, and made in your browser with no sign-up.",
    intro: [
      "Generate UUIDs, ULIDs and NanoIDs in bulk, create Code 128, EAN and UPC barcodes, Data Matrix and PDF417 codes as SVG or PNG, fill in an invoice and save it as a PDF, or produce placeholder text for a layout and rows of test data for a database.",
      "Everything is generated on your device. Identifiers use your browser's cryptographic random number generator, and nothing you generate is sent to a server, so an invoice with a customer's address on it stays with you.",
      "A few honest notes: a barcode generator can draw any valid-looking number, but real product numbers come from GS1, and a unique ID is made to be unique, not secret. For a password, use the generator in the Security drawer.",
    ],
    mostUsed: ["unique-id-generator", "barcode-generator", "lorem-ipsum", "invoice-generator", "data-matrix-generator", "pdf417-generator"],
    faq: [
      {
        question: "How are the unique IDs generated?",
        answer:
          "UUID, ULID & NanoID Generator uses your browser's cryptographically secure random generator (crypto.getRandomValues). Nothing generated is logged or sent to a server.",
      },
      {
        question: "Can I generate real retail EAN or UPC product barcodes here?",
        answer:
          "Barcode Generator draws valid SVG and PNG barcodes (Code 128, EAN-13, UPC-A, EAN-8, Code 39, ITF-14 and more) with check digits, but official retail product numbers must be registered through GS1.",
      },
      {
        question: "How many IDs or placeholder paragraphs can I generate at once?",
        answer:
          "UUID, ULID & NanoID Generator creates up to 1,000 IDs in one batch, and Lorem Ipsum Generator creates up to 1,000 paragraphs, sentences or words.",
      },
    ],
  },
  markdown: {
    h1: "Free Markdown tools for AI chats and docs",
    seoTitle: "Free Markdown Converters for AI and Docs",
    seoDescription: "Convert PDF, Word, HTML and CSV to clean Markdown, count AI tokens and preview the result. Free, no upload: files stay on your device.",
    intro: [
      "Markdown is plain text with a little structure: # for headings, - for lists, | for tables. AI assistants such as ChatGPT, Claude and Gemini read it well, and it carries far less markup than HTML or a Word file, so the same content usually takes fewer tokens.",
      "These tools turn PDFs, Word documents, web page HTML and CSV data into clean Markdown, and the token counter shows how many tokens a text uses before you paste it. Where a converter can compare, it shows the count before and after on your own file, so you see the saving instead of taking our word for it.",
      "Everything runs in your browser. Your files are read on your device and nothing is uploaded, which matters when the document is a contract or a report you would rather not hand to another website.",
    ],
    mostUsed: ["pdf-to-markdown", "word-to-markdown", "html-to-markdown", "markdown-to-pdf", "markdown-table-generator", "ai-token-counter"],
    faq: [
      {
        question: "Are documents uploaded when converting PDF, Word or PowerPoint to Markdown?",
        answer:
          "No. PDF, .docx, .pptx, HTML and image conversions run locally in your browser. Scanned pages and screenshots use on-device OCR (English and Arabic) served from this site.",
      },
      {
        question: "Which AI tokenizer does AI Token Counter use?",
        answer:
          "It counts tokens with the o200k encoding used by GPT-4o and newer OpenAI models, running inside a local Web Worker. Claude and Gemini use different tokenizers, so the count is only a rough reference for those models.",
      },
      {
        question: "Can Markdown to PDF handle non-Latin scripts?",
        answer:
          "Markdown to PDF supports Latin, Vietnamese, Cyrillic and Greek with Noto Sans, and Arabic and Hebrew set right to left with IBM Plex Sans Arabic and Noto Sans Hebrew, all served from this site. Hebrew has not yet been checked by a Hebrew reader. For Indic scripts, Thai, Chinese, Japanese or Korean, use Markdown to Word instead.",
      },
      {
        question: "Do Word to Markdown and PowerPoint to Markdown accept older .doc or .ppt files?",
        answer:
          "No, only modern Office Open XML formats (.docx and .pptx) are supported. Save older .doc or .ppt files as .docx or .pptx first in Word, PowerPoint or LibreOffice.",
      },
    ],
  },
  calculators: {
    h1: "Free online calculators and converters",
    seoTitle: "Free Online Calculators and Converters",
    seoDescription: "Free calculators: loan, mortgage, percentage, date, BMI, tip, unit converter, time zone converter and more. Calculated in your browser.",
    intro: [
      "Work out a loan payment or what home you can afford, compound interest, a percentage, the days between two dates, a tip, a BMI, a unit price or an hourly rate. Convert units, time zones, number bases and Roman numerals, and spell numbers out in words.",
      "The numbers are calculated in your browser and are not stored or sent. Where a calculator can only illustrate, such as compound interest or affordability, the page says what it leaves out, like taxes, fees and inflation.",
      "These are quick calculators, not financial, legal or medical advice. Check anything important with a professional before you act on it.",
    ],
    mostUsed: ["unit-converter", "percentage-calculator", "loan-calculator", "date-calculator", "time-zone-converter", "salary-converter"],
    faq: [
      {
        question: "Are my financial or health figures saved anywhere?",
        answer:
          "No. Calculations run in your browser and nothing is sent to a server. BMI Calculator also disables URL sharing so health inputs are never placed in the address bar.",
      },
      {
        question: "Do the loan and mortgage calculators include property taxes and insurance?",
        answer:
          "Loan & Mortgage Calculator covers principal and interest only (with CSV amortization export). Use Mortgage Affordability Calculator when you want to factor in property tax, insurance, HOA dues and lender 28/36 ratios.",
      },
      {
        question: "Do Time Zone Converter and Meeting Time Planner handle daylight saving time?",
        answer:
          "Yes. Both use your browser's built-in IANA time zone rules for the specific date you pick, so spring-forward and fall-back transitions are reflected accurately.",
      },
    ],
  },
  "audio-video": {
    h1: "Free audio and video tools, no upload",
    seoTitle: "Free Audio and Video Tools, No Upload",
    seoDescription: "Trim audio and save it as WAV, turn part of a video into a GIF and have text read aloud. Free, in your browser, and no file is uploaded.",
    intro: [
      "Cut a recording and save the part you need as a WAV file, turn a few seconds of video into an animated GIF, convert subtitles and move their times, or have your browser read a text aloud while you check it.",
      "Recordings are large and often personal, so these tools open them on your own device. Your browser does the decoding, which means a file works here when your browser can play it, and a file it cannot play is refused with a message. No recording is uploaded, and no watermark is added.",
      "The limits are written on each page. Audio Trimmer saves uncompressed WAV and does not make MP3 files. Video to GIF is for short clips, because a GIF stores every frame as a picture and has no sound. Text-to-Speech plays the voices your browser offers and does not save an audio file. A voice marked network may send the text to an online speech service.",
    ],
    mostUsed: ["text-to-speech", "audio-trimmer", "video-to-gif", "subtitle-converter"],
    faq: [
      {
        question: "Are my recordings and videos uploaded?",
        answer:
          "No. Audio Trimmer decodes the sound in your browser's memory, and Video to GIF plays the video in your own browser and copies its frames. Neither file is sent anywhere.",
      },
      {
        question: "Which audio and video formats can I open?",
        answer:
          "Whatever your browser can play. MP3, WAV and MP4 (H.264) work in most browsers, while FLAC, OGG, M4A, MOV and others depend on the browser and the device. Each page tells you when a file cannot be opened.",
      },
      {
        question: "How long can a recording or a clip be?",
        answer:
          "Audio Trimmer opens files up to 200 MB whose decoded sound fits in 256 MB of memory, which is about 12 minutes of stereo at 44,100 Hz. Video to GIF opens videos up to 500 MB and makes at most 300 frames.",
      },
      {
        question: "Can I trim a video and save it as a video?",
        answer:
          "Not here. Part of a video can be saved as a GIF, which has no sound and at most 256 colours per frame, but there is no tool that cuts a video and saves it as a video.",
      },
    ],
  },
  security: {
    h1: "Free security tools that run on your device",
    seoTitle: "Free Security Tools That Run in Your Browser",
    seoDescription: "Make passwords, encrypt files and hide private data before you use AI. Free, nothing is uploaded, and each page says what it cannot do.",
    intro: [
      "Make a random password or a passphrase, see how easy your own one is to guess, make a 2FA code, encrypt a file or a text, and swap private data for placeholders before you paste a text into an AI chat. Check what reaches you as well: see where a link really goes without opening it, look for the signs of a scam in a message, read where an email came in from, find out what a file really is, and find invisible characters in a text.",
      "Every tool here runs in your browser. The password, the text and the file stay in the memory of the page, are never uploaded and are not put in the page address. That is the point of doing it here: you should not have to hand a secret to a website to look after it.",
      "No tool makes you secure by itself, and these pages say where each one stops. An encrypted file is only as strong as its password, and nobody can recover a password you lost. A strong password does not help when you type it into a fake page, or when the device it is typed on is infected.",
    ],
    mostUsed: ["password-generator", "encrypt-file", "suspicious-link-checker", "scam-message-checker", "hide-private-data", "hidden-character-finder"],
    faq: [
      {
        question: "Can these tools keep me secure on their own?",
        answer:
          "No. Each one does a single job, such as making a password that is hard to guess. They cannot protect an infected device, a password you share, or an account that has already been taken over.",
      },
      {
        question: "Is a password or a file I use here sent or stored anywhere?",
        answer:
          "No. Passwords, files and messages stay in the memory of the open page. They are not uploaded, not saved in the browser's storage and not added to the page address, and they are gone when you close the tab.",
      },
      {
        question: "How long should a password be?",
        answer:
          "For a random password, 16 or more characters is a good default. For a passphrase, use at least 5 random words, and 6 or more for important accounts. Use a different one for every account and keep them in a password manager.",
      },
      {
        question: "What if I forget the password of an encrypted file?",
        answer:
          "Then the file stays locked. There is no copy of the password, no reset and no way around it, so keep the password somewhere you can find it again before you delete the original file.",
      },
    ],
  },
};
