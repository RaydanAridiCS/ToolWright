/**
 * PowerPoint (.pptx) to Markdown: the slide model the browser reader fills in, and the Markdown written from it. Each
 * slide becomes a level-2 heading with its title, then its text in reading order: bullets keep their indent levels,
 * numbered points stay numbered, tables become Markdown tables, and speaker notes can follow as a quote.
 */
import { escapeMarkdown } from "./pdf-to-markdown";

export const PPTX_MAX_MB = 100;

export interface PptxRun { text: string; bold?: boolean; italic?: boolean; href?: string; br?: boolean }
export type PptxBlock =
  | { kind: "paragraph"; runs: PptxRun[]; level: number; list: "bullet" | "number" | null }
  | { kind: "table"; rows: PptxRun[][][] }
  | { kind: "image"; alt: string };
export interface PptxSlide { number: number; title: PptxRun[]; blocks: PptxBlock[]; notes: string; hidden: boolean }

export interface PptxMarkdownOptions {
  /** "Slide 3: Title" rather than just the title. */
  slideNumbers: boolean;
  /** Speaker notes after each slide, as a quote. */
  notes: boolean;
  /** A line for each picture that has a description (alt text). */
  images: boolean;
  /** Include slides hidden in the presentation. */
  hidden: boolean;
}
export const DEFAULT_PPTX_OPTIONS: PptxMarkdownOptions = { slideNumbers: true, notes: true, images: true, hidden: false };

export interface PptxMarkdownStats { slides: number; hiddenSkipped: number; listItems: number; tables: number; notes: number; images: number }

/** Throws a message a person can act on when the file is not a .pptx this tool can read. `head` is the first bytes. */
export function checkPptxFile(name: string, bytes: number, head: Uint8Array): void {
  if (!Number.isFinite(bytes) || bytes <= 0) throw new Error("This file is empty. Choose a presentation with content.");
  if (bytes > PPTX_MAX_MB * 1024 * 1024) throw new Error(`Choose a presentation smaller than ${PPTX_MAX_MB} MB.`);
  const zip = head[0] === 0x50 && head[1] === 0x4b;
  const old = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
  if (old || (/\.ppt$/i.test(name) && !zip)) throw new Error("This is an old .ppt file. Open it in PowerPoint, Keynote or LibreOffice, save it as .pptx, and try again.");
  if (!zip) throw new Error("This is not a PowerPoint .pptx file. Choose a file saved by PowerPoint, Google Slides, Keynote or LibreOffice as .pptx.");
}

const safeHref = (href: string | undefined) => (href && /^(https?:\/\/|mailto:)/i.test(href.trim()) ? href.trim() : undefined);
const plain = (runs: PptxRun[]) => runs.map((run) => (run.br ? "\n" : run.text)).join("");

/** Runs as inline Markdown. Emphasis markers hug the text, so " **bold** " never becomes "** bold **". */
export function runsToMarkdown(runs: PptxRun[], breakAs = "  \n"): string {
  let out = "";
  let group: PptxRun[] = [];
  const flush = () => {
    if (!group.length) return;
    const first = group[0]!;
    const text = group.map((run) => run.text).join("");
    const lead = text.match(/^\s*/)![0], trail = text.slice(lead.length).match(/\s*$/)![0];
    const core = text.slice(lead.length, text.length - trail.length);
    if (!core) { out += text; group = []; return; }
    let md = escapeMarkdown(core);
    if (first.bold && first.italic) md = `***${md}***`;
    else if (first.bold) md = `**${md}**`;
    else if (first.italic) md = `*${md}*`;
    const href = safeHref(first.href);
    if (href) md = `[${md}](${href.replace(/[()\s]/g, encodeURIComponent)})`;
    out += lead + md + trail;
    group = [];
  };
  for (const run of runs) {
    if (run.br) { flush(); out = out.replace(/[ \t]+$/, "") + breakAs; continue; }
    const last = group[group.length - 1];
    if (last && (!!last.bold !== !!run.bold || !!last.italic !== !!run.italic || last.href !== run.href)) flush();
    group.push(run);
  }
  flush();
  // Collapse spaces, but leave the two spaces of a hard line break before its newline.
  return out.replace(/[ \t]+(?!\n)/g, " ").trim();
}

function table(rows: PptxRun[][][]): string {
  const width = Math.max(...rows.map((row) => row.length));
  const cell = (runs: PptxRun[] | undefined) => runsToMarkdown(runs ?? [], "<br>").replace(/\|/g, "\\|") || " ";
  const line = (row: PptxRun[][]) => `| ${Array.from({ length: width }, (_, c) => cell(row[c])).join(" | ")} |`;
  return [line(rows[0]!), `| ${Array(width).fill("---").join(" | ")} |`, ...rows.slice(1).map(line)].join("\n");
}

export function slidesToMarkdown(slides: readonly PptxSlide[], options: Partial<PptxMarkdownOptions> = {}): { markdown: string; stats: PptxMarkdownStats } {
  const o = { ...DEFAULT_PPTX_OPTIONS, ...options };
  const stats: PptxMarkdownStats = { slides: 0, hiddenSkipped: 0, listItems: 0, tables: 0, notes: 0, images: 0 };
  const parts: string[] = [];
  for (const slide of slides) {
    if (slide.hidden && !o.hidden) { stats.hiddenSkipped++; continue; }
    stats.slides++;
    const title = runsToMarkdown(slide.title, " ");
    parts.push(`## ${o.slideNumbers ? `Slide ${slide.number}${title ? `: ${title}` : ""}` : title || `Slide ${slide.number}`}`);
    // Consecutive list items form one list; numbering restarts after any other block.
    let list: string[] = [];
    const counters: number[] = [];
    const kinds: string[] = [];
    const endList = () => { if (list.length) parts.push(list.join("\n")); list = []; counters.length = 0; kinds.length = 0; };
    for (const block of slide.blocks) {
      if (block.kind === "paragraph") {
        const text = runsToMarkdown(block.runs);
        if (!text) continue;
        if (!block.list) { endList(); parts.push(text); continue; }
        const level = Math.max(0, Math.min(8, block.level));
        // Deeper levels restart under each new item; a switch between bullets and numbers restarts the count.
        counters.length = level + 1;
        kinds.length = level + 1;
        if (kinds[level] !== block.list) counters[level] = 0;
        kinds[level] = block.list;
        counters[level] = (counters[level] ?? 0) + 1;
        const marker = block.list === "number" ? `${counters[level]}.` : "-";
        list.push(`${"   ".repeat(level)}${marker} ${text.replace(/\n/g, `\n${"   ".repeat(level + 1)}`)}`);
        stats.listItems++;
      } else if (block.kind === "table") {
        endList();
        if (block.rows.length && block.rows.some((row) => row.some((cell) => plain(cell).trim()))) { parts.push(table(block.rows)); stats.tables++; }
      } else {
        endList();
        stats.images++;
        if (o.images && block.alt.trim()) parts.push(`*Image: ${escapeMarkdown(block.alt.trim().replace(/\s+/g, " "))}*`);
      }
    }
    endList();
    const notes = slide.notes.trim();
    if (o.notes && notes) {
      parts.push(notes.split(/\r?\n/).map((line, i) => `> ${i === 0 ? "**Notes:** " : ""}${escapeMarkdown(line.trim())}`.trimEnd()).join("\n"));
      stats.notes++;
    }
  }
  const markdown = parts.join("\n\n").trim();
  return { markdown: markdown ? `${markdown}\n` : "", stats };
}
