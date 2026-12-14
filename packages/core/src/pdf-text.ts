/**
 * Print text onto PDF pages in more than the 200 or so characters the standard PDF fonts hold.
 *
 * Text that the standard font can print (English and most Western European text) keeps using it: nothing is
 * loaded and the file stays small. Anything else (Polish, Czech, Turkish, Vietnamese, Russian, Greek…) is printed
 * with Noto Sans, one small single-script file per script used. The font files are fetched by the
 * caller (`FontLoader`), so this file stays free of the DOM and the network.
 *
 * Arabic and Hebrew are printed only for callers that ask for them (`rightToLeft`): each line is put in display order
 * (bidi-text.ts), the letters are shaped with the font's own tables (joining forms, lam-alef, mark positions) through
 * fontkit, and the glyphs are written with their exact positions. The text stays real text: each glyph maps back to the
 * characters it stands for, so it can be selected, searched and copied.
 *
 * Not covered: Indic scripts, Chinese, Japanese and Korean. They need other shapers or fonts of several megabytes;
 * text in them is refused with a message that says so.
 */
import {
  beginText,
  degrees,
  endText,
  popGraphicsState,
  PDFHexString,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  pushGraphicsState,
  rgb,
  setFillingRgbColor,
  setFontAndSize,
  setGraphicsState,
  setTextMatrix,
  setTextRise,
  StandardFonts,
  type PDFDocument,
  type PDFContext,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { hasRtl, paragraphDirection, rtlScriptOf, visualRuns, type TextDirection } from "./bidi-text";
import { PdfError } from "./pdf";

/** Font subsets, in the order they are tried. Each covers one script; a text may mix several. */
export const FONT_SUBSETS = ["latin", "latin-ext", "vietnamese", "cyrillic", "cyrillic-ext", "greek", "greek-ext"] as const;
/** Right-to-left scripts, from Noto Sans Arabic and Noto Sans Hebrew. Only used when the caller allows them. */
export const RTL_FONT_SUBSETS = ["arabic", "hebrew"] as const;
export type FontSubset = (typeof FONT_SUBSETS)[number] | (typeof RTL_FONT_SUBSETS)[number];
export type FontWeight = 400 | 700;

/**
 * Arabic comes from IBM Plex Sans Arabic, not Noto Sans Arabic: Noto splits letters such as ب into a dotless shape and a
 * separate dot that stands for no character, which copies out of a PDF as stray control characters
 * (docs/research/rtl-pdf-text.md). Hebrew is Noto Sans Hebrew.
 */
const FAMILY: Partial<Record<FontSubset, string>> = { arabic: "ibm-plex-sans-arabic", hebrew: "noto-sans-hebrew" };

/** Folder under /fonts/ that holds a subset's files, as copied to the site by scripts/copy-font-assets.mjs. */
export const fontFolder = (subset: FontSubset) => FAMILY[subset] ?? "noto-sans";

/** File name of a subset, as copied to the site by scripts/copy-font-assets.mjs (the Fontsource name). */
export const fontFileName = (subset: FontSubset, weight: FontWeight) => {
  const family = FAMILY[subset];
  return family ? `${family}-${subset}-${weight}-normal.woff` : `noto-sans-${subset}-${weight}-normal.woff`;
};

/** Returns the bytes of one font file (WOFF). The browser version fetches it from this site. */
export type FontLoader = (subset: FontSubset, weight: FontWeight) => Promise<Uint8Array>;

export interface DrawOptions {
  x: number;
  y: number;
  size: number;
  color?: { r: number; g: number; b: number };
  opacity?: number;
  /** Counter-clockwise degrees about (x, y). */
  rotate?: number;
}

export interface TextPainter {
  /** Width of the whole text in points at this size. */
  width(size: number): number;
  draw(page: PDFPage, options: DrawOptions): void;
  /**
   * A painter for part of the text (such as one wrapped line), printed with the same fonts as the whole. For shaped
   * (Arabic or Hebrew) text, `direction` sets the part's base direction (by default the whole text's); a caller that has
   * already put a line in display order passes the direction of each piece. Other text ignores it.
   */
  slice(part: string, direction?: TextDirection): TextPainter;
  /** For shaped (Arabic or Hebrew) text only: the glyphs in display order, left to right, with the characters each stands for. */
  glyphs?(): { name: string; codePoints: number[] }[];
  /**
   * For shaped (Arabic or Hebrew) text only: the operators that draw it into a content stream other than a page, such as a
   * form field's appearance. The caller names each font in that stream's resources.
   */
  operators?(context: PDFContext, fontName: (font: PDFFont) => PDFName, options: DrawOptions): PDFOperator[];
}

interface Run {
  font: PDFFont;
  text: string;
}

/** One embedded copy of each font per document, however many texts and pages use it. */
const embedded = new WeakMap<PDFDocument, Map<string, Promise<PDFFont>>>();
function once(doc: PDFDocument, key: string, make: () => Promise<PDFFont>): Promise<PDFFont> {
  let fonts = embedded.get(doc);
  if (!fonts) embedded.set(doc, (fonts = new Map()));
  let font = fonts.get(key);
  if (!font) fonts.set(key, (font = make()));
  return font;
}

/** Font files already fetched and read for this document, so a text drawn on every page reads each file once. */
const readFonts = new WeakMap<PDFDocument, Map<string, { bytes: Uint8Array; covers(cp: number): boolean }>>();
function parsedFonts(doc: PDFDocument) {
  let fonts = readFonts.get(doc);
  if (!fonts) readFonts.set(doc, (fonts = new Map()));
  return fonts;
}

/** The standard Helvetica (or bold) of this document, embedded once. */
export const standardFont = (doc: PDFDocument, bold = false) => standardFace(doc, "sans", bold, false);

/** A family of the standard PDF fonts every viewer has: Helvetica, Times or Courier. */
export type FontFamily = "sans" | "serif" | "mono";

/** The name of the standard font for a family and style. */
export function standardFontName(family: FontFamily, bold: boolean, italic: boolean): StandardFonts {
  const faces: Record<FontFamily, [StandardFonts, StandardFonts, StandardFonts, StandardFonts]> = {
    sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
    serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
    mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
  };
  return faces[family][(bold ? 1 : 0) + (italic ? 2 : 0)] as StandardFonts;
}

/** One standard font of this document, embedded once however many texts use it. */
export const standardFace = (doc: PDFDocument, family: FontFamily, bold: boolean, italic: boolean) => {
  const key = family === "sans" && !italic ? (bold ? "std-bold" : "std") : `std-${family}-${bold ? "b" : ""}${italic ? "i" : ""}`;
  return once(doc, key, () => doc.embedFont(standardFontName(family, bold, italic)));
};

/**
 * Unwraps a WOFF font into the plain TrueType file a PDF needs. A PDF's font stream must be an sfnt; pdf-lib stores
 * the bytes it is given as they are, so a WOFF would be written into the PDF as a file no viewer can read, and the text
 * would show in a substitute font or not at all. WOFF is an sfnt whose tables are each deflated and listed in a new directory.
 */
export async function woffToSfnt(woff: Uint8Array): Promise<Uint8Array> {
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (woff.length < 44 || view.getUint32(0) !== 0x774f4646) throw new PdfError("The font file is not a WOFF font.");
  const count = view.getUint16(12);
  if (woff.length < 44 + count * 20) throw new PdfError("The font file is damaged.");
  const tables: { tag: number; checksum: number; data: Uint8Array }[] = [];
  for (let i = 0; i < count; i++) {
    const at = 44 + i * 20;
    const offset = view.getUint32(at + 4);
    const compressed = view.getUint32(at + 8);
    const original = view.getUint32(at + 12);
    if (offset + compressed > woff.length) throw new PdfError("The font file is damaged.");
    const raw = woff.subarray(offset, offset + compressed);
    const data = compressed < original ? await inflate(raw) : raw;
    if (data.length !== original) throw new PdfError("The font file is damaged.");
    tables.push({ tag: view.getUint32(at), checksum: view.getUint32(at + 16), data });
  }
  const headerSize = 12 + count * 16;
  const size = tables.reduce((n, t) => n + ((t.data.length + 3) & ~3), headerSize);
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, view.getUint32(4));
  dv.setUint16(4, count);
  let entry = 0;
  while (1 << (entry + 1) <= count) entry++;
  dv.setUint16(6, (1 << entry) * 16);
  dv.setUint16(8, entry);
  dv.setUint16(10, count * 16 - (1 << entry) * 16);
  let offset = headerSize;
  tables.forEach((t, i) => {
    const record = 12 + i * 16;
    dv.setUint32(record, t.tag);
    dv.setUint32(record + 4, t.checksum);
    dv.setUint32(record + 8, offset);
    dv.setUint32(record + 12, t.data.length);
    out.set(t.data, offset);
    offset += (t.data.length + 3) & ~3;
  });
  return out;
}

async function inflate(zlib: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([zlib as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const NOT_PRINTABLE = "Use English or European letters (Latin, Cyrillic or Greek), digits and punctuation.";
const NOT_PRINTABLE_RTL = "Use Latin, Cyrillic, Greek, Arabic or Hebrew letters, digits and punctuation.";

function describe(chars: string[]): string {
  const shown = chars.slice(0, 4).join(" ");
  return chars.length > 4 ? `${shown} and ${chars.length - 4} more` : shown;
}

/**
 * Prepare `text` for drawing on pages of `doc`. Throws a PdfError that names the characters when they cannot be printed.
 * Call once per distinct text, then `draw` on as many pages as needed.
 */
export async function createTextPainter(
  doc: PDFDocument,
  text: string,
  options: {
    bold?: boolean;
    /** Standard font family (Helvetica by default). Text the standard fonts cannot print uses Noto Sans, upright, whatever the family. */
    family?: FontFamily;
    italic?: boolean;
    loadFont?: FontLoader;
    /** How error messages refer to the text, such as "The caption". */ label?: string;
    /**
     * Print Arabic and Hebrew too: shaped, in display order, with Noto Sans Arabic and Noto Sans Hebrew. Text with
     * either script is then printed entirely in Noto fonts, upright, whatever the family.
     */
    rightToLeft?: boolean;
  } = {},
): Promise<TextPainter> {
  const { bold = false, loadFont, family = "sans", italic = false } = options;
  const subject = options.label ?? `“${text.slice(0, 30)}”`;
  if (options.rightToLeft && hasRtl(text)) {
    if (!loadFont) throw new PdfError(`${subject} has Arabic or Hebrew letters, which need a font that could not be loaded here.`);
    return shapedPainter(doc, text, bold ? 700 : 400, loadFont, subject);
  }
  const standard = await standardFace(doc, family, bold, italic);
  let runs: Run[];
  try {
    standard.encodeText(text);
    runs = [{ font: standard, text }];
  } catch {
    const advice = options.rightToLeft ? NOT_PRINTABLE_RTL : NOT_PRINTABLE;
    if (!loadFont) throw new PdfError(`${subject} has characters the standard PDF font cannot print. ${advice}`);
    runs = await unicodeRuns(doc, text, bold ? 700 : 400, loadFont, subject, advice);
  }

  // Which font prints each character, so a part of the text (one wrapped line) is measured and drawn exactly as in the whole.
  const fontOf = new Map<string, PDFFont>();
  for (const run of runs) for (const ch of run.text) fontOf.set(ch, run.font);
  const standardRun = runs.length === 1 && runs[0]?.font === standard;
  return paint(runs, (part) => {
    if (standardRun) return [{ font: standard, text: part }];
    const out: Run[] = [];
    for (const ch of part.replace(/[\t\r\n\u00a0]+/g, " ")) {
      const font = fontOf.get(ch) ?? (runs[0] as Run).font;
      const last = out[out.length - 1];
      if (last && last.font === font) last.text += ch;
      else out.push({ font, text: ch });
    }
    return out;
  });
}

function paint(runs: Run[], split: (part: string) => Run[]): TextPainter {
  const widthOf = (size: number) => runs.reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, size), 0);
  return {
    width: widthOf,
    slice: (part) => paint(split(part), split),
    draw(page, { x, y, size, color = { r: 0, g: 0, b: 0 }, opacity, rotate = 0 }) {
      const rad = (rotate * Math.PI) / 180;
      let offset = 0;
      for (const run of runs) {
        page.drawText(run.text, {
          x: x + Math.cos(rad) * offset,
          y: y + Math.sin(rad) * offset,
          size,
          font: run.font,
          color: rgb(color.r, color.g, color.b),
          opacity,
          rotate: degrees(rotate),
        });
        offset += run.font.widthOfTextAtSize(run.text, size);
      }
    },
  };
}

/** Can this text be printed at all, with the standard font or Noto Sans? Loads the fonts it needs. */
export async function checkPrintable(text: string, loadFont: FontLoader, options: { rightToLeft?: boolean } = {}): Promise<void> {
  const { PDFDocument } = await import("pdf-lib");
  await createTextPainter(await PDFDocument.create(), text, { loadFont, rightToLeft: options.rightToLeft });
}

/** Fetches, unwraps and reads one font file once per document. */
async function loadFace(doc: PDFDocument, subset: FontSubset, weight: FontWeight, loadFont: FontLoader) {
  const loaded = parsedFonts(doc);
  const key = `${subset}-${weight}`;
  let entry = loaded.get(key);
  if (!entry) {
    const fontkit = (await import("@pdf-lib/fontkit")).default;
    doc.registerFontkit(fontkit);
    let bytes: Uint8Array;
    try {
      bytes = await woffToSfnt(await loadFont(subset, weight));
    } catch (err) {
      if (err instanceof PdfError) throw err;
      throw new PdfError("The font for this text could not be loaded. Check your connection once, then it works offline.");
    }
    const face = fontkit.create(bytes);
    entry = { bytes, covers: (cp) => face.hasGlyphForCodePoint(cp) };
    loaded.set(key, entry);
  }
  return entry;
}

async function unicodeRuns(doc: PDFDocument, text: string, weight: FontWeight, loadFont: FontLoader, subject: string, advice = NOT_PRINTABLE): Promise<Run[]> {
  // A tab or line break would print as a missing-glyph box; a single space reads better and keeps the line on one row.
  const clean = text.replace(/[\t\r\n\u00a0]+/g, " ");
  const load = (subset: FontSubset) => loadFace(doc, subset, weight, loadFont);

  // Pick, per character, the first subset that has it. Later subsets are only loaded when an earlier one falls short.
  const chosen: (FontSubset | null)[] = [];
  const missing: string[] = [];
  for (const ch of clean) {
    const cp = ch.codePointAt(0) as number;
    let pick: FontSubset | null = null;
    for (const subset of FONT_SUBSETS) {
      if ((await load(subset)).covers(cp)) {
        pick = subset;
        break;
      }
    }
    if (!pick && !missing.includes(ch)) missing.push(ch);
    chosen.push(pick);
  }
  if (missing.length > 0) throw new PdfError(`${subject} has characters that cannot be printed: ${describe(missing)}. ${advice}`);

  const runs: Run[] = [];
  let i = 0;
  for (const ch of clean) {
    const subset = chosen[i++] as FontSubset;
    // Whole files, not subsets: fontkit's subsetter throws inside a timer on these files (an uncaught error that
    // cannot be handled), and each file is already a single script of 5 to 60 KB. `ccmp` off keeps a letter such as
    // "ẹ" as the font's own glyph instead of a letter plus a separately placed mark, which pdf-lib would not position.
    const font = await once(doc, `${subset}-${weight}`, async () => doc.embedFont((await load(subset)).bytes, { subset: true, features: { ccmp: false } }));
    const last = runs[runs.length - 1];
    if (last && last.font === font) last.text += ch;
    else runs.push({ font, text: ch });
  }
  return runs;
}

// ---------- Arabic and Hebrew: shaped, positioned glyphs ----------

interface ShapedGlyph {
  id: number;
  name?: string;
  codePoints: number[];
  advanceWidth: number;
}
interface ShapedPosition {
  xAdvance: number;
  xOffset: number;
  yOffset: number;
}
interface ShapingFace {
  unitsPerEm: number;
  layout(text: string, features?: unknown, script?: string, language?: string, direction?: TextDirection): { glyphs: ShapedGlyph[]; positions: ShapedPosition[] };
}
/** The parts of pdf-lib's custom font embedder this file relies on (pdf-lib 1.17). Checked at run time. */
interface Embedder {
  font: ShapingFace;
  fontFeatures?: unknown;
  scale: number;
  subset?: { includeGlyph(glyph: ShapedGlyph): number };
  glyphs?: ShapedGlyph[];
  glyphIdMap?: Map<number, number>;
  glyphCache?: { invalidate(): void };
}

function embedderOf(font: PDFFont): Embedder {
  const embedder = (font as unknown as { embedder?: Partial<Embedder> }).embedder;
  if (!embedder?.font || typeof embedder.font.layout !== "function" || typeof embedder.scale !== "number") {
    throw new PdfError("This PDF library version cannot place shaped text. Arabic and Hebrew cannot be printed.");
  }
  return embedder as Embedder;
}

/**
 * The code a glyph has in the embedded font, registering it so the file includes its outline, its width and the
 * characters it stands for (the ToUnicode map that makes copying work). This mirrors pdf-lib's own encodeText, which
 * can only take text, not glyphs that have already been shaped and placed.
 */
function glyphCode(font: PDFFont, embedder: Embedder, glyph: ShapedGlyph, rtl: boolean): number {
  (font as unknown as { modified: boolean }).modified = true;
  if (!embedder.subset) return glyph.id;
  const id = embedder.subset.includeGlyph(glyph);
  // Readers copy right-to-left text by reversing what is on the line, character by character. A glyph that stands for
  // several characters (لا, lam-alef) is reversed with it, so its characters are stored back to front to come out right.
  const forCopy = rtl && glyph.codePoints.length > 1 ? { id: glyph.id, name: glyph.name, advanceWidth: glyph.advanceWidth, codePoints: [...glyph.codePoints].reverse() } : glyph;
  if (embedder.glyphs) embedder.glyphs[id - 1] = forCopy;
  embedder.glyphIdMap?.set(glyph.id, id);
  embedder.glyphCache?.invalidate();
  return id;
}

/** A piece of one line in one font and one direction, shaped: glyph codes in display order with their offsets. */
interface ShapedPiece {
  font: PDFFont;
  /** Per glyph: its code, and where it goes relative to the piece's start, in thousandths of the font size. */
  glyphs: { code: number; x: number; y: number; width: number; name: string; codePoints: number[] }[];
  /** Total advance in thousandths of the font size. */
  advance: number;
}

/** Shapes one piece of text and returns it in display order (fontkit reverses right-to-left pieces itself). */
function shapePiece(font: PDFFont, text: string, rtl: boolean): ShapedPiece {
  const embedder = embedderOf(font);
  const unit = 1000 / embedder.font.unitsPerEm;
  const run = embedder.font.layout(text, embedder.fontFeatures, undefined, undefined, rtl ? "rtl" : "ltr");
  const glyphs: ShapedPiece["glyphs"] = [];
  let pen = 0;
  run.glyphs.forEach((glyph, i) => {
    const position = run.positions[i] as ShapedPosition;
    glyphs.push({ code: glyphCode(font, embedder, glyph, rtl), x: pen + position.xOffset * unit, y: position.yOffset * unit, width: glyph.advanceWidth * embedder.scale, name: glyph.name ?? String(glyph.id), codePoints: [...glyph.codePoints] });
    pen += position.xAdvance * unit;
  });
  return { font, glyphs, advance: pen };
}

const hex = (code: number) => PDFHexString.of(code.toString(16).padStart(4, "0"));

/** Font resource names per page, so a text drawn many times adds each font to a page once. */
const fontKeys = new WeakMap<PDFPage, Map<PDFFont, PDFName>>();
function fontKey(page: PDFPage, font: PDFFont): PDFName {
  let keys = fontKeys.get(page);
  if (!keys) fontKeys.set(page, (keys = new Map()));
  let key = keys.get(font);
  if (!key) keys.set(font, (key = page.node.newFontDictionary(font.name, font.ref)));
  return key;
}

/** Text-showing operators for one shaped piece: a TJ array for the horizontal places, text rise for raised marks. */
function pieceOperators(context: PDFContext, piece: ShapedPiece, size: number): PDFOperator[] {
  const ops: PDFOperator[] = [];
  let items: (PDFHexString | number)[] = [];
  let at = 0; // where the next glyph would land without adjustment, in thousandths of the font size
  let rise = 0;
  const flush = () => {
    if (items.length > 0) ops.push(PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [context.obj(items)]));
    items = [];
  };
  for (const glyph of piece.glyphs) {
    const y = (glyph.y / 1000) * size;
    if (Math.abs(y - rise) > 1e-6) {
      flush();
      ops.push(setTextRise(y));
      rise = y;
    }
    // In a TJ array a number moves the next glyph left by that many thousandths of the font size.
    const shift = at - glyph.x;
    if (Math.abs(shift) > 1e-3) items.push(Math.round(shift * 1000) / 1000);
    items.push(hex(glyph.code));
    at = glyph.x + glyph.width;
  }
  flush();
  if (rise !== 0) ops.push(setTextRise(0));
  return ops;
}

async function shapedPainter(doc: PDFDocument, text: string, weight: FontWeight, loadFont: FontLoader, subject: string): Promise<TextPainter> {
  // A tab or line break would print as a missing-glyph box; a single space reads better and keeps the line on one row.
  const spaces = (s: string) => s.replace(/[\t\r\n\u00a0]+/g, " ");
  const clean = spaces(text);
  const direction = paragraphDirection(clean);

  // Load every font the text needs up front, so a part of it (one wrapped line) can be laid out without waiting.
  const faces = new Map<FontSubset, { covers(cp: number): boolean; font: PDFFont }>();
  const face = async (subset: FontSubset) => {
    let entry = faces.get(subset);
    if (!entry) {
      const { bytes, covers } = await loadFace(doc, subset, weight, loadFont);
      // Latin, Cyrillic and Greek keep the embedding the rest of this file uses (`ccmp` off). Arabic and Hebrew need the
      // font's full shaping: with `ccmp` off, Noto Sans Arabic stops joining some letters.
      const rtl = (RTL_FONT_SUBSETS as readonly string[]).includes(subset);
      const font = await once(doc, `${subset}-${weight}`, () => doc.embedFont(bytes, rtl ? { subset: true } : { subset: true, features: { ccmp: false } }));
      entry = { covers, font };
      faces.set(subset, entry);
    }
    return entry;
  };
  const candidates = (ch: string): FontSubset[] => {
    const script = rtlScriptOf(ch);
    return script ? [script] : [...FONT_SUBSETS, ...RTL_FONT_SUBSETS];
  };
  const missing: string[] = [];
  for (const ch of clean) {
    let found = false;
    for (const subset of candidates(ch)) {
      if ((await face(subset)).covers(ch.codePointAt(0) as number)) {
        found = true;
        break;
      }
    }
    if (!found && !missing.includes(ch)) missing.push(ch);
  }
  if (missing.length > 0) throw new PdfError(`${subject} has characters that cannot be printed: ${describe(missing)}. ${NOT_PRINTABLE_RTL}`);

  /** The font for a character: inside a right-to-left run, the run's own Arabic or Hebrew font when it has the character. */
  const fontFor = (ch: string, runFont: PDFFont | null): PDFFont => {
    const cp = ch.codePointAt(0) as number;
    if (runFont && !rtlScriptOf(ch)) {
      for (const entry of faces.values()) if (entry.font === runFont && entry.covers(cp)) return runFont;
    }
    for (const subset of candidates(ch)) {
      const entry = faces.get(subset);
      if (entry?.covers(cp)) return entry.font;
    }
    // Every character of the text was checked above; this only happens for a part that was never in it.
    throw new PdfError(`${subject} has characters that cannot be printed: ${ch}. ${NOT_PRINTABLE_RTL}`);
  };

  const layout = (line: string, base: TextDirection = direction): ShapedPiece[] => {
    const pieces: ShapedPiece[] = [];
    for (const run of visualRuns(spaces(line), base)) {
      const script = [...run.text].map(rtlScriptOf).find((s) => s !== null);
      const runFont = run.rtl && script ? (faces.get(script)?.font ?? null) : null;
      // Split the run where the font changes; the parts of a right-to-left run are shown last to first.
      const parts: { font: PDFFont; text: string }[] = [];
      for (const ch of run.text) {
        const font = fontFor(ch, runFont);
        const last = parts[parts.length - 1];
        if (last && last.font === font) last.text += ch;
        else parts.push({ font, text: ch });
      }
      if (run.rtl) parts.reverse();
      for (const part of parts) pieces.push(shapePiece(part.font, part.text, run.rtl));
    }
    return pieces;
  };

  /** BT … ET for the pieces, starting at (x, y) along the angle; fonts are named by the caller's resources. */
  const textOperators = (context: PDFContext, pieces: ShapedPiece[], fontName: (font: PDFFont) => PDFName, { x, y, size, color = { r: 0, g: 0, b: 0 }, rotate = 0 }: DrawOptions) => {
    const rad = (rotate * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const ops: PDFOperator[] = [beginText(), setFillingRgbColor(color.r, color.g, color.b)];
    let offset = 0;
    for (const piece of pieces) {
      ops.push(setFontAndSize(fontName(piece.font), size), setTextMatrix(cos, sin, -sin, cos, x + cos * offset, y + sin * offset));
      ops.push(...pieceOperators(context, piece, size));
      offset += (piece.advance / 1000) * size;
    }
    ops.push(endText());
    return ops;
  };

  const painterFor = (pieces: ShapedPiece[]): TextPainter => ({
    width: (size) => (pieces.reduce((sum, p) => sum + p.advance, 0) / 1000) * size,
    slice: (part, base) => painterFor(layout(part, base)),
    glyphs: () => pieces.flatMap((p) => p.glyphs.map(({ name, codePoints }) => ({ name, codePoints }))),
    operators: (context, fontName, options) => textOperators(context, pieces, fontName, options),
    draw(page, options) {
      const ops: PDFOperator[] = [pushGraphicsState()];
      if (options.opacity !== undefined) ops.push(setGraphicsState(page.node.newExtGState("GS", page.doc.context.obj({ Type: "ExtGState", ca: options.opacity, CA: options.opacity }))));
      ops.push(...textOperators(page.doc.context, pieces, (font) => fontKey(page, font), options), popGraphicsState());
      page.pushOperators(...ops);
    },
  });
  return painterFor(layout(clean));
}
