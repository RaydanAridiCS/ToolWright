import { AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, Packer, PageOrientation, Paragraph, SectionType, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType } from "docx";
import { cellText, layoutWordPage, paragraphSpans, rightToLeft, WORD_LIMITS, type WordCell, type WordPage, type WordSpan } from "./word-layout";

export interface WordStats { pages: number; paragraphs: number; tables: number; images: number; words: number }
const twips = (points: number) => Math.round(points * 20);
const fontName = (family?: string) => family === "serif" ? "Times New Roman" : family === "mono" ? "Courier New" : "Arial";

function textRuns(spans: WordSpan[]): TextRun[] {
  return spans.map((span) => new TextRun({ text: span.text, bold: span.bold, italics: span.italic, font: { name: fontName(span.family), cs: "Arial" }, size: Math.round(span.size * 2), sizeComplexScript: Math.round(span.size * 2), rightToLeft: rightToLeft(span.text), language: { value: "en-US", bidirectional: "ar-SA" }, color: "000000" }));
}

function paragraph(cells: WordCell[], heading?: 1 | 2, bullet = false): Paragraph {
  const spans = paragraphSpans(cells, bullet);
  const size = spans.reduce((max, span) => Math.max(max, span.size), 11);
  const rtl = rightToLeft(spans.map((span) => span.text).join(""));
  return new Paragraph({ children: textRuns(spans), heading: heading === 1 ? HeadingLevel.HEADING_1 : heading === 2 ? HeadingLevel.HEADING_2 : undefined,
    bullet: bullet ? { level: 0 } : undefined, bidirectional: rtl, alignment: rtl ? AlignmentType.START : AlignmentType.LEFT,
    spacing: { after: heading ? 160 : 100, line: twips(size * 1.15) }, keepNext: !!heading, widowControl: true });
}

/** Reflow into real editable paragraphs, tables and images. No PDF page screenshots are used as document text. */
export async function createWordDocument(pages: WordPage[], options: { title?: string; detectTables?: boolean } = {}): Promise<{ data: Uint8Array; stats: WordStats }> {
  if (!pages.length || pages.length > WORD_LIMITS.maxPages) throw new Error(`Choose a PDF containing 1 to ${WORD_LIMITS.maxPages} pages.`);
  const characters = pages.reduce((sum, page) => sum + page.rows.reduce((n, row) => n + row.cells.reduce((m, cell) => m + cellText(cell).length, 0), 0), 0);
  if (characters > WORD_LIMITS.maxCharacters) throw new Error("This document contains too much text for one conversion. Split the PDF first.");
  const stats: WordStats = { pages: pages.length, paragraphs: 0, tables: 0, images: 0, words: 0 };
  const sections = pages.map((page, pageIndex) => {
    if (![page.width, page.height].every((n) => Number.isFinite(n) && n > 0)) throw new Error("The PDF contains an invalid page size.");
    const width = Math.max(144, Math.min(1584, page.width)), height = Math.max(144, Math.min(1584, page.height));
    const lefts = page.rows.flatMap((row) => row.cells.map((cell) => cell.left));
    const margin = Math.max(24, Math.min(60, lefts.length ? lefts.reduce((min, left) => Math.min(min, left), Infinity) : 48, width / 6));
    const contentWidth = width - margin * 2;
    const children: (Paragraph | Table)[] = [];
    for (const block of layoutWordPage(page, options.detectTables !== false)) {
      if (block.kind === "paragraph") {
        children.push(paragraph(block.cells, block.heading, block.bullet)); stats.paragraphs++;
      } else if (block.kind === "table") {
        const cells = [...block.rows[0]!.cells].sort((a, b) => a.left - b.left);
        const natural = cells.map((cell, index) => index < cells.length - 1 ? cells[index + 1]!.left - cell.left : Math.max(36, cell.width));
        const total = natural.reduce((sum, n) => sum + n, 0);
        const columns = natural.map((n) => twips(contentWidth * n / total));
        const border = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
        children.push(new Table({ width: { size: twips(contentWidth), type: WidthType.DXA }, columnWidths: columns, layout: TableLayoutType.FIXED,
          borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
          rows: block.rows.map((row, index) => new TableRow({ tableHeader: index === 0 && row.cells.every((cell) => cell.spans.some((span) => span.bold)), cantSplit: true,
            children: [...row.cells].sort((a, b) => a.left - b.left).map((cell, col) => new TableCell({ width: { size: columns[col]!, type: WidthType.DXA }, margins: { top: 80, bottom: 80, left: 100, right: 100 }, children: [paragraph([cell])] })) })) }));
        children.push(new Paragraph({ spacing: { after: 80 }, children: [] })); stats.tables++;
      } else {
        const scale = Math.min(1, contentWidth / block.image.width, Math.max(48, height - 96) / block.image.height);
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new ImageRun({ type: "png", data: block.image.data,
          transformation: { width: Math.max(1, block.image.width * scale * 96 / 72), height: Math.max(1, block.image.height * scale * 96 / 72) }, altText: { name: `Image from PDF page ${pageIndex + 1}`, description: "Embedded image from the source PDF", title: "PDF image" } })] })); stats.images++;
      }
    }
    if (!children.length) children.push(new Paragraph({ children: [] }));
    stats.words += page.rows.flatMap((row) => row.cells.map(cellText)).join(" ").trim().split(/\s+/u).filter(Boolean).length;
    const landscape = width > height;
    return { properties: { type: SectionType.NEXT_PAGE, page: { size: { width: twips(landscape ? height : width), height: twips(landscape ? width : height), orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT }, margin: { left: twips(margin), right: twips(margin), top: twips(Math.min(48, height / 8)), bottom: twips(Math.min(48, height / 8)) } } }, children };
  });
  if (!stats.words) throw new Error("No editable text was found. Enable OCR for a scanned PDF, or try a clearer scan.");
  const doc = new Document({ title: options.title ?? "Converted PDF", creator: "", description: "", styles: { default: { document: { run: { font: "Arial", size: 22, color: "000000" } } } }, sections });
  return { data: new Uint8Array(await Packer.toArrayBuffer(doc)), stats };
}
