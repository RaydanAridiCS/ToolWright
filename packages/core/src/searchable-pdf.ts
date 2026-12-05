import { degrees, PDFArray, PDFDict, PDFName, PDFStream, type PDFDocument } from "pdf-lib";
import { displayToPageSpace, loadPdf, pageViewOf, PdfError } from "./pdf";
import { decodeStream, latin1, readToken, toBytes, type Token } from "./pdf-content";

/** Tesseract's GlyphLessFont uses identity UTF-16 CIDs and a fixed 500-unit advance.
 * Its mirrored RTL text matrices confuse PDF readers. Use positive advances with visual-order Arabic
 * glyphs so readers' bidi conversion produces logical, searchable words. Only generated OCR is rewritten. */
export function normalizeOcrTextStream(input: string): string {
  const segmenter = new Intl.Segmenter("ar", { granularity: "grapheme" });
  const visual = (text: string) => text.replace(/(?:(?=\p{Script=Arabic})\p{Letter}|\p{Mark}|\u0640)+/gu, (run) => Array.from(segmenter.segment(run), (part) => part.segment).reverse().join(""));
  const rewriteHex = (token: string) => token.replace(/<([\da-fA-F\s]+)>/g, (original, raw: string) => {
    const hex = raw.replace(/\s/g, "");
    if (hex.length % 4) return original;
    let text = "";
    for (let i = 0; i < hex.length; i += 4) text += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
    const changed = visual(text);
    let out = "";
    for (let i = 0; i < changed.length; i++) out += changed.charCodeAt(i).toString(16).padStart(4, "0");
    return `<${out}>`;
  });
  type Matrix = [number, number, number, number, number, number];
  let line: Matrix = [1, 0, 0, 1, 0, 0], matrix: Matrix = [...line];
  let size = 1, scale = 1, leading = 0;
  let operands: Token[] = [];
  let position = 0, copied = 0, output = "";
  let changed = false;
  for (;;) {
    const token = readToken(input, position);
    if (!token) break;
    position = token.end;
    if (token.kind !== "op") { operands.push(token); continue; }
    const numbers = operands.filter((operand) => operand.kind === "num").map((operand) => operand.value!);
    if (token.text === "BT") { line = [1, 0, 0, 1, 0, 0]; matrix = [...line]; }
    else if (token.text === "Tm" && numbers.length === 6) { line = numbers as Matrix; matrix = [...line]; }
    else if ((token.text === "Td" || token.text === "TD") && numbers.length === 2) {
      const [x, y] = numbers as [number, number];
      if (token.text === "TD") leading = -y;
      line = [...line.slice(0, 4), line[4] + line[0] * x + line[2] * y, line[5] + line[1] * x + line[3] * y] as Matrix;
      matrix = [...line];
    } else if (token.text === "T*") {
      line[4] -= leading * line[2]; line[5] -= leading * line[3]; matrix = [...line];
    } else if (token.text === "Tf") size = numbers[0] ?? size;
    else if (token.text === "Tz") scale = (numbers[0] ?? 100) / 100;
    else if (token.text === "TL") leading = numbers[0] ?? 0;
    else if ((token.text === "TJ" || token.text === "Tj") && operands[0]) {
      const value = operands[0];
      let glyphs = 0, adjustments = 0;
      if (value.kind === "array") {
        let at = 1;
        for (;;) {
          const part = readToken(value.text, at);
          if (!part || part.text === "]") break;
          at = part.end;
          if (part.kind === "num") adjustments += part.value!;
          else if (part.kind === "str" && part.text.startsWith("<")) glyphs += (part.text.replace(/[<>\s]/g, "").length / 4);
        }
      } else if (value.kind === "str" && value.text.startsWith("<")) glyphs = value.text.replace(/[<>\s]/g, "").length / 4;
      const advance = (glyphs * 0.5 - adjustments / 1000) * size * scale;
      const rtl = matrix[0] < 0;
      const placed: Matrix = rtl ? [-matrix[0], -matrix[1], matrix[2], matrix[3], matrix[4] + matrix[0] * advance, matrix[5] + matrix[1] * advance] : [...matrix];
      // ActualText supplies the logical word to readers that honor marked content. A terminal space
      // keeps independent text extractors from reordering the final word a second time.
      const logicalHex = Array.from(value.text.matchAll(/<([\da-fA-F\s]+)>/g), (match) => match[1]!.replace(/\s/g, "")).join("");
      const actual = rtl ? `/Span << /ActualText <FEFF${logicalHex}${logicalHex.toLowerCase().endsWith("0020") ? "" : "0020"}> >> BDC ` : "";
      output += input.slice(copied, value.start) + `${placed.map((n) => Number(n.toFixed(6))).join(" ")} Tm ${actual}${rtl ? rewriteHex(value.text) : value.text} ${token.text}${rtl ? " EMC" : ""}`;
      copied = token.end;
      changed ||= rtl;
      matrix[4] += matrix[0] * advance; matrix[5] += matrix[1] * advance;
    }
    operands = [];
  }
  return changed ? output + input.slice(copied) : input;
}

function normalizeGlyphlessLayer(doc: PDFDocument): void {
  const page = doc.getPage(0);
  const fonts = page.node.Resources()?.lookup(PDFName.of("Font"));
  if (!(fonts instanceof PDFDict) || !fonts.entries().some(([, ref]) => {
    const font = doc.context.lookup(ref);
    return font instanceof PDFDict && font.lookup(PDFName.of("BaseFont"))?.toString() === "/GlyphLessFont" && font.lookup(PDFName.of("Encoding"))?.toString() === "/Identity-H";
  })) return;
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  for (const ref of streams) {
    const stream = doc.context.lookup(ref);
    if (!(stream instanceof PDFStream)) continue;
    const bytes = decodeStream(stream);
    if (!bytes) throw new PdfError("The generated OCR text layer could not be read. Try again.");
    const text = latin1(bytes), normalized = normalizeOcrTextStream(text);
    if (normalized !== text) doc.context.assign(doc.context.getObjectRef(stream)!, doc.context.flateStream(toBytes(normalized)));
  }
}

/** Add OCR's text-only pages over the original pages without replacing their images or vector content. */
export async function addSearchableText(bytes: Uint8Array, layers: (Uint8Array | null)[], options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}): Promise<Uint8Array> {
  const check = () => { if (options.signal?.aborted) throw new Error("Cancelled"); };
  check();
  const doc = await loadPdf(bytes);
  if (layers.length !== doc.getPageCount()) throw new PdfError("The text layers do not match the number of PDF pages. Run OCR again.");
  for (const [index, layer] of layers.entries()) {
    check();
    if (layer) {
      const source = await loadPdf(layer, `Text layer for page ${index + 1}`);
      if (source.getPageCount() !== 1) throw new PdfError("Each OCR text layer must contain exactly one page.");
      normalizeGlyphlessLayer(source);
      const [embedded] = await doc.embedPages([source.getPage(0)]);
      if (!embedded) throw new PdfError(`The text layer for page ${index + 1} could not be added.`);
      const page = doc.getPage(index);
      const { box, rotation, view } = pageViewOf(page);
      const at = displayToPageSpace(box, rotation, 0, 0);
      page.drawPage(embedded, { x: at.x, y: at.y, width: view.width, height: view.height, rotate: degrees(at.rotate), opacity: 0 });
    }
    options.onProgress?.(index + 1, layers.length);
  }
  check();
  return doc.save({ useObjectStreams: true, updateFieldAppearances: false });
}
