# Arabic and Hebrew text in the PDF tools: shaping options

Research for task 031, done on 2026-12-14. It compares the ways to write right-to-left text into a PDF with pdf-lib,
records what was measured, and explains the choice. Sizes come from the npm registry and the jsDelivr file listings on
that date; "measured" results come from scripts run on this machine with the installed packages.

## What is needed

pdf-lib writes the glyphs it is given, left to right. Arabic and Hebrew need three things it does not do alone:

1. **Bidirectional ordering** (Unicode UAX #9): put each line's pieces in display order, keep numbers left to right
   inside Arabic or Hebrew, and mirror brackets.
2. **Shaping** (Arabic only): pick the initial, medial, final or isolated form of each letter, form ligatures such as
   lam-alef (لا), and place the vowel marks (harakat). Hebrew needs only mark placement.
3. **A font** that covers the script, served from this site (the content security policy forbids other hosts) and
   embedded as a subset so files stay small.

The text must stay real text: selectable, searchable, and copied in the right order.

## Shaping

| Option | Licence | Size | What was found |
| --- | --- | --- | --- |
| The font's own OpenType tables through fontkit (`@pdf-lib/fontkit` 1.1.1) | MIT | Already a dependency of `packages/core`; no new bytes | Has an Arabic shaper (joining forms, `rlig` ligatures) and applies GPOS mark positions. Measured: "بيت" gives teh final, yeh medial, beh initial; "سلام" gives the lam-alef ligature; "مُحَمَّد" gives marks with x and y offsets. |
| A JavaScript reshaper to Unicode presentation forms (`arabic-persian-reshaper` 1.0.1) | MIT | 21.8 kB unpacked | Swaps letters for the U+FExx presentation forms. No mark positioning, no Hebrew, and the copied text would be presentation forms unless mapped back. Not tried further. |
| `js-arabic-reshaper` 1.0.0 | GPL-3.0 | – | Licence not MIT-compatible. Rejected without testing. |
| HarfBuzz compiled to WebAssembly (`harfbuzzjs` 1.6.4) | MIT | `harfbuzz.wasm` 444 kB (`harfbuzz-subset.wasm` 684 kB more), plus 85 kB of JavaScript | The most complete shaper, but pages may not run WebAssembly: it would have to run in a worker under a scoped path like `/ocr/`. Not needed, because fontkit already shapes Arabic and Hebrew correctly in the tests. Not tried. |

**Chosen: fontkit with the font's own tables.** It costs nothing new and stays in the PDF code that already loads on
demand. pdf-lib's own `drawText` cannot be used for the result, because it lays the text out again itself and ignores
mark positions, so `packages/core/src/pdf-text.ts` writes the shaped glyphs with their positions (a `TJ` array for the
horizontal places and text rise for raised marks). It relies on pdf-lib 1.17's font embedder internals to register
each glyph, and checks they exist at run time.

## Bidirectional ordering

| Option | Licence | Size | Notes |
| --- | --- | --- | --- |
| `bidi-js` 1.1.0 | MIT | 12.0 kB minified (`dist/bidi.min.mjs`), 44.8 kB unminified | A full UAX #9 implementation with mirroring. Lists `require-from-string` (MIT, 866 bytes) as a dependency, which the built files do not import. |
| `unicode-bidirectional` 2.0.5 | MIT | – | Depends on `immutable`, several lodash packages and `unicode-9.0.0`. Much heavier. |
| Writing it ourselves | – | – | UAX #9 has many rules (weak types, neutrals, brackets, line reordering). A partial copy would get numbers and brackets wrong. |

**Chosen: `bidi-js`**, in `packages/core/src/bidi-text.ts`. It follows the standard as browsers do, including its
surprises: "2024-17" after Arabic letters shows as 17-2024, the same as in a browser, because the hyphen is not joined
to numbers that follow Arabic letters.

## Fonts

Every candidate is licensed under the SIL Open Font License 1.1, which is on the project's licence allow list
(`scripts/check-licenses.mjs`) and already used for Noto Sans. None of the licence files read for the candidates below
declares a Reserved Font Name. Sizes are the Fontsource WOFF files for the script's own subset, regular weight.

| Font | Size | Measured with fontkit on "بيت ثابت لا مُحَمَّد" |
| --- | --- | --- |
| Noto Sans Arabic 5.3.1 | 79.1 kB | 26 glyphs, 6 of them stand for no character |
| Noto Naskh Arabic 5.3.1 | 87.4 kB | the same 6 of 26 |
| Noto Kufi Arabic 5.3.1 | 69.1 kB | the same 6 of 26 |
| IBM Plex Sans Arabic 5.3.1 | 44.1 kB (bold 44.4 kB) | 18 glyphs, all stand for characters |
| Vazirmatn 5.3.1 | 27.3 kB | 18 glyphs, all stand for characters |
| Cairo 5.3.1 | 16.8 kB | 18 glyphs, all stand for characters |
| Tajawal 5.3.1 | 12.0 kB | 18 glyphs, all stand for characters |
| Readex Pro 5.3.1 | 12.4 kB | 18 glyphs, all stand for characters |
| Noto Sans Hebrew 5.3.1 | 9.0 kB | every glyph of "שָׁלוֹם עולם" stands for characters |

The Noto Arabic fonts split letters such as ب into a dotless shape and a separate dot. The dot stands for no character,
and when the PDF was read back with PDF.js it came out as control characters ("مرحب\u0002ا" for "مرحبا"). That breaks
copying and search, so they were rejected for Arabic.

**Chosen: IBM Plex Sans Arabic** for Arabic and **Noto Sans Hebrew** for Hebrew. IBM Plex Sans Arabic covered every
character of a test line with Arabic-Indic digits, Arabic punctuation (، ؛ ؟), Persian (پ چ ژ گ) and Urdu (ے ٹ ڈ ڑ ں ھ)
letters and ﷲ, and places the harakat. Vazirmatn passed the same checks; choosing IBM Plex Sans Arabic over it is a
design judgement (a plain sans that sits well next to Noto Sans), not a measurement. Neither Arabic subset contains the
Latin letters or the digits 0 to 9, so those print in Noto Sans within the same line.

The files are copied to `/fonts/ibm-plex-sans-arabic/` and `/fonts/noto-sans-hebrew/` by
`scripts/copy-font-assets.mjs`, fetched only when the text needs them, and embedded as subsets: in the tests, a one-page
file with "فاتورة رقم 7 للعميل" drawn on it stays under 15 kB.

## Copying the text back out

Glyphs are written in display order, which is what PDF readers expect. Each glyph maps back to the characters it stands
for (the ToUnicode map), so readers can rebuild the text. Measured with PDF.js 6.4 (the reader used in the tests):

- Arabic words, Hebrew words, harakat and Arabic-Indic numbers read back as typed.
- The lam-alef ligature first read back as alef-lam ("سالم" for "سلام"): readers reverse right-to-left text character by
  character, including the two characters behind one glyph. The characters of a multi-character glyph in right-to-left
  text are therefore stored back to front, and it now reads "سلام".
- A right-to-left line that contains European numbers reads back in display order: "بيت 123" copies as "123 بيت".
  Readers that rebuild the logical order of a whole line may do better; this was not measured.

Not checked: Adobe Acrobat, Chrome's PDF viewer, macOS Preview and other readers. That is the owner's hand check.

## What works, and what does not

Built (task 031): Add Watermark to PDF, new text boxes in Edit PDF, and Fill PDF Form (text typed onto the page and
values in text fields). Other tools that print text (headers and footers, Sign PDF's date line, Invoice Generator,
Word to PDF) still refuse Arabic and Hebrew: the text layer only shapes for callers that pass `rightToLeft`.

Limits:

- A text box or field takes its direction from its first strong letter; one box cannot mix a left-to-right paragraph
  and a right-to-left paragraph in different directions.
- Editing existing Arabic or Hebrew lines in Edit PDF is not supported; the page says so.
- Form fields: the value is stored as typed and drawn with the Arabic or Hebrew font. If another program redraws the
  field (for example when someone edits it there), it uses its own font. A field set to align left is aligned right
  for right-to-left values. A set font size shrinks when the value would not fit the box.
- Markdown to PDF still refuses Arabic and Hebrew (not done in this run).
- Hebrew has not been checked by a Hebrew reader. Arabic has not yet been checked by a person either; the owner checks
  it by hand before release.
- Chinese, Japanese, Korean and Indic scripts are out of scope.
