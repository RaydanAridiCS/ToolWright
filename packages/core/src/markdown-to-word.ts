/**
 * Markdown to Word: builds a real .docx with Word's own heading styles (so the navigation pane and a table of contents
 * work), numbered and bulleted lists, tables, links, code and quotes. Word lays out and shapes the text itself, so
 * every script prints, including Arabic and Hebrew (written right to left) and Chinese, Japanese and Korean.
 */
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
  type ILevelsOptions, type ParagraphChild,
} from "docx";
import { documentStats, documentTitle, parseMarkdownDocument, type MdAlign, type MdBlock, type MdDocumentStats, type MdInline } from "./markdown-document";

export type MarkdownWordPageSize = "a4" | "letter";
export interface MarkdownWordOptions { title?: string; pageSize?: MarkdownWordPageSize }

const PAGE = { a4: { width: 11906, height: 16838 }, letter: { width: 12240, height: 15840 } } as const;
const MARGIN = 1440;
const INK = "1F2328", MUTED = "59636E", RULE = "D0D7DE", CODE_BG = "F3F4F6";
const CODE_FONT = "Consolas";
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;
const isRtl = (text: string) => {
  const letters = Array.from(text).filter((ch) => /\p{L}/u.test(ch));
  return letters.length > 0 && letters.filter((ch) => RTL.test(ch)).length > letters.length / 2;
};
const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6] as const;
const HEADING_SIZES = [36, 30, 26, 24, 22, 21];
const INDENT = 720;

interface Context { indent: number; quote: boolean; depth: number; tight: boolean }
interface Numbering { reference: string; levels: ILevelsOptions[] }

class Builder {
  readonly numberings: Numbering[] = [];
  private lists = 0;

  runs(inlines: MdInline[], base: { bold?: boolean; color?: string; size?: number } = {}): ParagraphChild[] {
    const out: ParagraphChild[] = [];
    for (const run of inlines) {
      if (run.text) {
        const text = new TextRun({
          text: run.text, bold: base.bold || run.bold, italics: run.italic, strike: run.strike, size: run.code ? (base.size ?? 22) - 2 : base.size,
          color: run.href ? undefined : base.color, style: run.href ? "Hyperlink" : undefined, rightToLeft: RTL.test(run.text) || undefined,
          font: run.code ? { name: CODE_FONT } : undefined, shading: run.code ? { type: ShadingType.CLEAR, fill: CODE_BG, color: "auto" } : undefined,
        });
        out.push(run.href ? new ExternalHyperlink({ link: run.href, children: [text] }) : text);
      }
      if (run.br) out.push(new TextRun({ text: "", break: 1 }));
    }
    return out;
  }

  /** One numbering definition per ordered list, so each list starts at its own number. */
  orderedList(start: number): string {
    const reference = `md-ordered-${++this.lists}`;
    const formats = [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN];
    this.numberings.push({ reference, levels: Array.from({ length: 9 }, (_, level) => ({
      level, format: formats[level % 3]!, text: `%${level + 1}.`, alignment: AlignmentType.START, start: level === 0 ? start : 1,
      style: { paragraph: { indent: { left: INDENT * (level + 1), hanging: 360 } } },
    })) });
    return reference;
  }

  paragraph(inlines: MdInline[], ctx: Context, extra: Partial<ConstructorParameters<typeof Paragraph>[0] & object> = {}): Paragraph {
    const text = inlines.map((run) => run.text).join("");
    const rtl = isRtl(text);
    return new Paragraph({
      children: this.runs(inlines, { color: ctx.quote ? MUTED : undefined }),
      bidirectional: rtl || undefined,
      spacing: { after: ctx.tight ? 40 : 160 },
      indent: ctx.indent ? { left: ctx.indent } : undefined,
      border: ctx.quote ? { left: { style: BorderStyle.SINGLE, size: 18, color: RULE, space: 10 } } : undefined,
      ...extra,
    });
  }

  blocks(blocks: MdBlock[], ctx: Context, out: (Paragraph | Table)[] = [], width = 0): (Paragraph | Table)[] {
    for (const block of blocks) {
      switch (block.kind) {
        case "heading": {
          const text = block.inlines.map((run) => run.text).join("");
          out.push(new Paragraph({ heading: HEADINGS[block.level - 1], children: this.runs(block.inlines), bidirectional: isRtl(text) || undefined, indent: ctx.indent ? { left: ctx.indent } : undefined }));
          break;
        }
        case "paragraph":
          out.push(this.paragraph(block.inlines, ctx));
          break;
        case "list": {
          const reference = block.ordered ? this.orderedList(block.start) : "md-bullets";
          const level = Math.min(8, ctx.depth);
          const inner: Context = { ...ctx, indent: INDENT * (level + 1) + (ctx.quote ? INDENT / 2 : 0), depth: ctx.depth + 1, tight: !block.loose };
          for (const item of block.items) {
            const [first, ...rest] = item.blocks;
            const lead: MdInline[] = item.checked === null ? [] : [{ text: item.checked ? "☒ " : "☐ " }];
            const head = first?.kind === "paragraph" ? first.inlines : [];
            const numbering = item.checked === null ? { reference, level } : undefined;
            out.push(this.paragraph([...lead, ...head], inner, { numbering, indent: numbering ? undefined : { left: inner.indent } }));
            this.blocks(first?.kind === "paragraph" ? rest : item.blocks, inner, out, width);
          }
          break;
        }
        case "code": {
          const lines = block.text.replace(/\n$/, "").split("\n");
          out.push(new Paragraph({
            children: lines.map((line, i) => new TextRun({ text: line, break: i ? 1 : undefined, font: { name: CODE_FONT }, size: 20, color: INK })),
            shading: { type: ShadingType.CLEAR, fill: CODE_BG, color: "auto" }, spacing: { after: 160, line: 260 },
            indent: ctx.indent ? { left: ctx.indent } : undefined,
            border: ctx.quote ? { left: { style: BorderStyle.SINGLE, size: 18, color: RULE, space: 10 } } : undefined,
          }));
          break;
        }
        case "quote":
          this.blocks(block.blocks, { ...ctx, quote: true, indent: ctx.indent + INDENT / 2, tight: false }, out, width);
          break;
        case "table":
          out.push(this.table(block, ctx, width));
          out.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
          break;
        case "rule":
          out.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: RULE, space: 1 } }, spacing: { after: 200 } }));
          break;
      }
    }
    return out;
  }

  table(block: Extract<MdBlock, { kind: "table" }>, ctx: Context, width: number): Table {
    const columns = Math.max(1, block.header.length);
    const available = width - ctx.indent;
    const columnWidths = Array.from({ length: columns }, () => Math.floor(available / columns));
    const border = { style: BorderStyle.SINGLE, size: 4, color: RULE };
    const align = (a: MdAlign) => (a === "center" ? AlignmentType.CENTER : a === "right" ? AlignmentType.RIGHT : undefined);
    const row = (cells: MdInline[][], header: boolean) => new TableRow({
      tableHeader: header, cantSplit: true,
      children: columnWidths.map((w, c) => {
        const inlines = cells[c] ?? [];
        const text = inlines.map((run) => run.text).join("");
        return new TableCell({
          width: { size: w, type: WidthType.DXA }, margins: { top: 60, bottom: 60, left: 100, right: 100 },
          shading: header ? { type: ShadingType.CLEAR, fill: CODE_BG, color: "auto" } : undefined,
          children: [new Paragraph({ children: this.runs(inlines, { bold: header }), alignment: align(block.align[c] ?? null), bidirectional: isRtl(text) || undefined, spacing: { after: 0 } })],
        });
      }),
    });
    return new Table({
      width: { size: available, type: WidthType.DXA }, columnWidths, indent: ctx.indent ? { size: ctx.indent, type: WidthType.DXA } : undefined,
      borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
      rows: [row(block.header, true), ...block.rows.map((cells) => row(cells, false))],
    });
  }
}

const BULLET_TEXT = ["•", "◦", "▪"];

/** Build a .docx from Markdown. Throws an Error with a message for the reader when it cannot. */
export async function markdownToWord(markdown: string, options: MarkdownWordOptions = {}): Promise<{ data: Uint8Array; stats: MdDocumentStats }> {
  const blocks = parseMarkdownDocument(markdown);
  if (!blocks.length) throw new Error("Add some Markdown first.");
  const page = PAGE[options.pageSize ?? "a4"];
  const builder = new Builder();
  const children = builder.blocks(blocks, { indent: 0, quote: false, depth: 0, tight: false }, [], page.width - MARGIN * 2);
  const title = options.title?.trim() || documentTitle(blocks) || "Document";
  const doc = new Document({
    title, creator: "", description: "",
    styles: {
      default: { document: { run: { font: "Calibri", size: 22, color: INK }, paragraph: { spacing: { line: 276 } } } },
      paragraphStyles: HEADING_SIZES.map((size, i) => ({
        id: `Heading${i + 1}`, name: `Heading ${i + 1}`, basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size, bold: true, color: INK }, paragraph: { spacing: { before: i < 2 ? 360 : 240, after: 120 }, keepNext: true, keepLines: true, outlineLevel: i },
      })),
    },
    numbering: {
      config: [
        { reference: "md-bullets", levels: Array.from({ length: 9 }, (_, level) => ({ level, format: LevelFormat.BULLET, text: BULLET_TEXT[level % 3]!, alignment: AlignmentType.START, style: { paragraph: { indent: { left: INDENT * (level + 1), hanging: 360 } } } })) },
        ...builder.numberings,
      ],
    },
    sections: [{ properties: { page: { size: { width: page.width, height: page.height }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } }, children }],
  });
  return { data: new Uint8Array(await Packer.toArrayBuffer(doc)), stats: documentStats(blocks) };
}
