/**
 * A CV as data, the file it is saved in, and its PDF. Pure TypeScript with pdf-lib: no React, no DOM, no network.
 *
 * The PDF is planned as a list of rows first. Rows that belong together (a heading and what follows it, a job and its
 * first line) are marked, so that no page ends between them. Then the rows are written in the order in which they are
 * read, so that copied text and programs that read the file get the same order. Both layouts have one column. No date
 * stands at the far end of a line and no heading in the middle: pdftotext takes those for a column of their own and moves
 * them away from the text they belong to.
 */
import { PDFDocument, PDFString, rgb, type PDFPage } from "pdf-lib";
import { hasRtl, paragraphDirection, rtlScriptOf, visualRuns, type TextDirection } from "./bidi-text";
import { PdfError } from "./pdf";
import { createTextPainter, type FontLoader, type TextPainter } from "./pdf-text";

export const CV_SCHEMA = "toolwright-cv-v1";
export const CV_LIMITS = { fileBytes: 1024 * 1024, line: 300, text: 3000, entries: 20, pairs: 20, pages: 20 } as const;

export type CvPageSize = "A4" | "Letter";
/** "modern" is set in Helvetica from the side, "classic" in Times with the name in the middle. */
export type CvLayout = "modern" | "classic";
export type CvDirection = "auto" | TextDirection;

export interface CvEntry {
  id: number;
  title: string;
  place: string;
  from: string;
  to: string;
  /** One point per line. */
  text: string;
}
/** A language and its level, or the name of a link and its address. */
export interface CvPair {
  id: number;
  name: string;
  value: string;
}
interface Head {
  /** The heading as printed. None is printed when it is empty. */
  title: string;
  shown: boolean;
}
export type CvSection =
  | (Head & { kind: "contact"; email: string; phone: string; address: string })
  | (Head & { kind: "summary" | "skills"; text: string })
  | (Head & { kind: "work" | "education"; entries: CvEntry[] })
  | (Head & { kind: "languages" | "links"; pairs: CvPair[] });
export type CvKind = CvSection["kind"];

export interface Cv {
  name: string;
  role: string;
  pageSize: CvPageSize;
  layout: CvLayout;
  direction: CvDirection;
  /** One of each kind, in the order in which they are printed. */
  sections: CvSection[];
}

const emptyEntry = (id: number): CvEntry => ({ id, title: "", place: "", from: "", to: "", text: "" });
const emptyPair = (id: number): CvPair => ({ id, name: "", value: "" });
const nextId = (list: readonly { id: number }[]) => list.reduce((most, { id }) => Math.max(most, id), 0) + 1;
export const addEntry = (entries: readonly CvEntry[]): CvEntry[] => [...entries, emptyEntry(nextId(entries))];
export const addPair = (pairs: readonly CvPair[]): CvPair[] => [...pairs, emptyPair(nextId(pairs))];

/** A CV without any text of the person, with English headings. */
export function emptyCv(): Cv {
  return {
    name: "",
    role: "",
    pageSize: "A4",
    layout: "modern",
    direction: "auto",
    sections: [
      { kind: "contact", title: "", shown: true, email: "", phone: "", address: "" },
      { kind: "summary", title: "Summary", shown: true, text: "" },
      { kind: "work", title: "Work experience", shown: true, entries: [emptyEntry(1)] },
      { kind: "education", title: "Education", shown: true, entries: [emptyEntry(1)] },
      { kind: "skills", title: "Skills", shown: true, text: "" },
      { kind: "languages", title: "Languages", shown: true, pairs: [emptyPair(1)] },
      { kind: "links", title: "Links", shown: true, pairs: [emptyPair(1)] },
    ],
  };
}

/** Takes the person's text out and keeps the headings, their order and the look of the page. */
export function clearCv(cv: Cv): Cv {
  const empty = emptyCv().sections;
  return { ...cv, name: "", role: "", sections: cv.sections.map(({ kind, title, shown }) => ({ ...(empty.find((s) => s.kind === kind) as CvSection), title, shown })) };
}

/** Invented people, for trying the page. */
export function sampleCv(language: "english" | "arabic"): Cv {
  const english = language === "english";
  const pick = <T,>(en: T, ar: T) => (english ? en : ar);
  return {
    name: pick("Mira Talvane", "ليان السروجي"),
    role: pick("Librarian and workshop leader", "أمينة مكتبة ومدربة ورش عمل"),
    pageSize: "A4",
    layout: "modern",
    direction: "auto",
    sections: [
      { kind: "contact", title: "", shown: true, email: pick("mira@example.com", "layan@example.com"), phone: "+1 555 0100", address: pick("Oakmere", "مدينة الميناء") },
      {
        kind: "summary",
        title: pick("Summary", "نبذة"),
        shown: true,
        text: pick("Librarian with nine years in public libraries. I run reading groups, look after a local history collection and teach people how to search well.", "أمينة مكتبة بخبرة تسع سنوات في المكتبات العامة. أدير مجموعات القراءة وأعتني بمجموعة التاريخ المحلي وأعلّم الزوار طرق البحث."),
      },
      {
        kind: "work",
        title: pick("Work experience", "الخبرة العملية"),
        shown: true,
        entries: [
          {
            id: 1,
            title: pick("Senior librarian", "أمينة مكتبة أولى"),
            place: pick("Blue Lantern Library, Oakmere", "مكتبة الفانوس الأزرق، مدينة الميناء"),
            from: "2021",
            to: pick("today", "الآن"),
            text: pick("Lead a team of six and plan the opening hours of two branches.\nStarted a repair evening that now runs every month.\nMoved the catalogue of 40,000 books to a new system.", "أقود فريقًا من ستة أشخاص وأخطط لساعات عمل فرعين.\nأطلقت أمسية إصلاح تقام الآن كل شهر.\nنقلت فهرس 40,000 كتاب إلى نظام جديد."),
          },
          {
            id: 2,
            title: pick("Librarian", "أمينة مكتبة"),
            place: pick("Oakmere College", "كلية الميناء"),
            from: "2017",
            to: "2021",
            text: pick("Taught first-year students how to find and cite sources.\nLooked after 3,000 maps and letters.", "علّمت طلاب السنة الأولى كيفية العثور على المصادر وتوثيقها.\nاعتنيت بثلاثة آلاف خريطة ورسالة."),
          },
        ],
      },
      { kind: "education", title: pick("Education", "التعليم"), shown: true, entries: [{ id: 1, title: pick("Degree in library science", "إجازة في علم المكتبات"), place: pick("Oakmere College", "كلية الميناء"), from: "2013", to: "2017", text: "" }] },
      { kind: "skills", title: pick("Skills", "المهارات"), shown: true, text: pick("Cataloguing, teaching, planning events\nSpreadsheets, SQL", "الفهرسة، التدريب، تنظيم الفعاليات\nجداول البيانات، SQL") },
      {
        kind: "languages",
        title: pick("Languages", "اللغات"),
        shown: true,
        pairs: [
          { id: 1, name: pick("English", "العربية"), value: pick("first language", "اللغة الأم") },
          { id: 2, name: pick("Arabic", "الإنجليزية"), value: pick("good", "جيدة جدًا") },
        ],
      },
      { kind: "links", title: pick("Links", "روابط"), shown: true, pairs: [{ id: 1, name: pick("Website", "الموقع"), value: pick("example.com/mira", "example.com/layan") }] },
    ],
  };
}

/* ----------------------------------------------------------------------------------------------- */
/* The file                                                                                         */
/* ----------------------------------------------------------------------------------------------- */

export const serializeCv = (cv: Cv): string => `${JSON.stringify({ schema: CV_SCHEMA, data: cv }, null, 2)}\n`;

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const line = (value: unknown) => (typeof value === "string" ? value.slice(0, CV_LIMITS.line) : "");
const long = (value: unknown) => (typeof value === "string" ? value.slice(0, CV_LIMITS.text) : "");
const oneOf = <T extends string>(value: unknown, options: readonly T[]): T => options.find((option) => option === value) ?? (options[0] as T);

function readList<T>(value: unknown, most: number, what: string, read: (item: Json, id: number) => T): T[] {
  const list = Array.isArray(value) ? value : [];
  if (list.length > most) throw new Error(`This file has ${list.length} ${what} in one section. This page works with up to ${most}.`);
  return list.map((item, i) => read(object(item), i + 1));
}

/** Reads a file made by `serializeCv`. Anything unknown in it is dropped, and what is missing is empty. */
export function parseCv(text: string): Cv {
  if (text.length > CV_LIMITS.fileBytes) throw new Error("This file is too large for a saved CV.");
  let root: Json;
  try {
    root = object(JSON.parse(text));
  } catch {
    root = {};
  }
  if (root.schema !== CV_SCHEMA) throw new Error("This is not a CV that was saved with this page.");
  const data = object(root.data);
  const given = (Array.isArray(data.sections) ? data.sections : []).map(object);
  const empty = emptyCv().sections;
  const read = (base: CvSection, from: Json | undefined): CvSection => {
    if (!from) return { ...base, shown: false };
    const head = { title: line(from.title), shown: from.shown !== false };
    switch (base.kind) {
      case "contact":
        return { kind: base.kind, ...head, email: line(from.email), phone: line(from.phone), address: line(from.address) };
      case "summary":
      case "skills":
        return { kind: base.kind, ...head, text: long(from.text) };
      case "work":
      case "education":
        return { kind: base.kind, ...head, entries: readList(from.entries, CV_LIMITS.entries, "entries", (item, id) => ({ id, title: line(item.title), place: line(item.place), from: line(item.from), to: line(item.to), text: long(item.text) })) };
      case "languages":
      case "links":
        return { kind: base.kind, ...head, pairs: readList(from.pairs, CV_LIMITS.pairs, "lines", (item, id) => ({ id, name: line(item.name), value: line(item.value) })) };
    }
  };
  // The order of the file, then the kinds that it does not have, left out of the page.
  const kinds = [...new Set([...given.map((section) => section.kind), ...empty.map(({ kind }) => kind)])];
  return {
    name: line(data.name),
    role: line(data.role),
    pageSize: oneOf<CvPageSize>(data.pageSize, ["A4", "Letter"]),
    layout: oneOf<CvLayout>(data.layout, ["modern", "classic"]),
    direction: oneOf<CvDirection>(data.direction, ["auto", "ltr", "rtl"]),
    sections: kinds.flatMap((kind) => {
      const base = empty.find((section) => section.kind === kind);
      return base ? [read(base, given.find((section) => section.kind === kind))] : [];
    }),
  };
}

/** The name of the file without its ending, such as "Mira-Talvane-CV". */
export function cvFileName(cv: Cv): string {
  const name = cv.name.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return name ? `${name}-CV` : "CV";
}

/* ----------------------------------------------------------------------------------------------- */
/* What is printed                                                                                  */
/* ----------------------------------------------------------------------------------------------- */

/** One line of text: control characters and invisible direction marks out, any run of spaces to one. */
const tidy = (text: string) => text.replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, "").replace(/[\s\p{Cc}]+/gu, " ").trim();
const linesOf = (text: string) => text.split(/\r\n?|\n/).map(tidy).filter(Boolean);
/** People who type their own bullet get one bullet, not two. */
const point = (text: string) => text.replace(/^[•*–-]\s+/, "");

type Printed =
  | { kind: "contact"; title: string; items: { text: string; href?: string; digits?: boolean }[] }
  | { kind: "text"; title: string; lines: string[] }
  | { kind: "entries"; title: string; entries: { title: string; place: string; dates: string; points: string[] }[] }
  | { kind: "pairs"; title: string; inline: boolean; pairs: { name: string; value: string; href?: string }[] };

/** The address behind a link, or undefined when the text is not a web or mail address. */
export function cvLink(text: string): string | undefined {
  const value = tidy(text);
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(value)) return `mailto:${encodeURI(value)}`;
  if (!/^(https?:\/\/)?[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(:\d+)?([/?#]\S*)?$/iu.test(value)) return undefined;
  try {
    // Round brackets and backslashes end or escape a text in a PDF.
    return new URL(/^https?:/i.test(value) ? value : `https://${value}`).href.replace(/[()\\]/g, (ch) => `%${ch.charCodeAt(0).toString(16)}`);
  } catch {
    return undefined;
  }
}

/** The sections that have something to print, without empty fields. */
function printed(cv: Cv): Printed[] {
  return cv.sections.flatMap((section): Printed[] => {
    if (!section.shown) return [];
    const title = tidy(section.title);
    switch (section.kind) {
      case "contact": {
        const items = [{ text: tidy(section.email), href: cvLink(section.email) }, { text: tidy(section.phone), digits: true }, { text: tidy(section.address) }].filter(({ text }) => text);
        return items.length ? [{ kind: "contact", title, items }] : [];
      }
      case "summary":
      case "skills": {
        const lines = linesOf(section.text);
        return lines.length ? [{ kind: "text", title, lines }] : [];
      }
      case "work":
      case "education": {
        const entries = section.entries
          .map((entry) => ({ title: tidy(entry.title), place: tidy(entry.place), dates: [tidy(entry.from), tidy(entry.to)].filter(Boolean).join(" – "), points: linesOf(entry.text).map(point) }))
          .filter((entry) => entry.title || entry.place || entry.dates || entry.points.length);
        return entries.length ? [{ kind: "entries", title, entries }] : [];
      }
      case "languages":
      case "links": {
        const links = section.kind === "links";
        const pairs = section.pairs.map((pair) => ({ name: tidy(pair.name), value: tidy(pair.value), href: links ? cvLink(pair.value) : undefined })).filter((pair) => pair.name || pair.value);
        return pairs.length ? [{ kind: "pairs", title, inline: !links, pairs }] : [];
      }
    }
  });
}

function textsOf(cv: Cv, sections: Printed[]): string[] {
  return [
    tidy(cv.name),
    tidy(cv.role),
    ...sections.flatMap((section) => {
      if (section.kind === "contact") return [section.title, ...section.items.map(({ text }) => text)];
      if (section.kind === "text") return [section.title, ...section.lines];
      if (section.kind === "pairs") return [section.title, ...section.pairs.flatMap(({ name, value }) => [name, value])];
      return [section.title, ...section.entries.flatMap((entry) => [entry.title, entry.place, entry.dates, ...entry.points])];
    }),
  ].filter(Boolean);
}

/** Has this CV anything to print? */
export const isEmptyCv = (cv: Cv): boolean => textsOf({ ...cv, sections: [] }, printed(cv).map((s) => ({ ...s, title: "" }))).length === 0;

/** The way the page runs: as chosen, or the way most letters of the headings run, or else of the name, or of all text. */
export function cvDirection(cv: Cv): TextDirection {
  if (cv.direction !== "auto") return cv.direction;
  const sections = printed(cv);
  for (const text of [sections.map(({ title }) => title).join(""), cv.name + cv.role, textsOf(cv, sections).join("")]) {
    const letters = [...text].filter((ch) => /\p{L}/u.test(ch));
    if (letters.length) return letters.filter((ch) => rtlScriptOf(ch)).length * 2 > letters.length ? "rtl" : "ltr";
  }
  return "ltr";
}

/* ----------------------------------------------------------------------------------------------- */
/* The PDF                                                                                          */
/* ----------------------------------------------------------------------------------------------- */

const PAGES: Record<CvPageSize, [width: number, height: number]> = { A4: [595.28, 841.89], Letter: [612, 792] };
const MARGIN = 54;
const SIZE = 10.5;
/** The spaces fill the way to the text, so that no program splits the two. */
const BULLET = "•  ";
const LEADING = 1.4;
const INK = { r: 0.1, g: 0.1, b: 0.1 };
const MUTED = { r: 0.33, g: 0.33, b: 0.33 };

interface Look {
  size: number;
  bold?: boolean;
  color?: typeof INK;
  centred?: boolean;
}
/** A piece of a line that keeps its own direction, such as a phone number between Arabic words. */
interface Piece extends Look {
  text: string;
  dir: TextDirection;
  href?: string;
}
interface Row {
  /** Space above it. Left out at the top of a page. */
  gap: number;
  height: number;
  /** No page ends between this row and the next one. */
  keep: boolean;
  draw(page: PDFPage, top: number): void;
}

export interface CvPdf {
  data: Uint8Array;
  pages: number;
}

/** Prints the CV. Throws a PdfError with a message for the reader when there is nothing to print or a letter has no font. */
export async function buildCvPdf(cv: Cv, options: { loadFont?: FontLoader } = {}): Promise<CvPdf> {
  if (isEmptyCv(cv)) throw new PdfError("Write your name or fill in a section first.");
  const sections = printed(cv);
  const dir = cvDirection(cv);
  const rtl = dir === "rtl";
  const doc = await PDFDocument.create();
  // Both weights get the whole text, so that both choose the same family of fonts.
  const all = [...textsOf(cv, sections), "• · – :"].join(" ");
  const classic = cv.layout === "classic";
  const font = (bold: boolean) => createTextPainter(doc, all, { bold, family: classic ? "serif" : "sans", loadFont: options.loadFont, label: "Your CV", rightToLeft: true });
  const regular = await font(false);
  const strong = await font(true);

  /** The direction in which a line is put in order. Digits alone follow the page, unless the caller knows better. */
  const directionOf = (text: string, digits: TextDirection = dir): TextDirection => {
    if (hasRtl(text)) return rtl ? "rtl" : paragraphDirection(text);
    return /\p{L}/u.test(text) ? "ltr" : digits;
  };
  /**
   * The parts of one line in the order in which they are read, each with its place from the left end. The page looks the
   * same in any order, but programs that read a PDF take the parts as they were written: "about 40 books" in Arabic
   * would come out as "books 40 about". Signs stand apart, because the Arabic font leaves some of them to another font.
   */
  const place = (text: string, look: Look, base: TextDirection) => {
    const parts: { painter: TextPainter; start: number; x: number }[] = [];
    let width = 0;
    for (const run of visualRuns(text, base)) {
      const source = text.slice(run.start, run.end);
      const pieces = run.rtl ? (source.match(/[\p{P}\p{S}]+|[^\p{P}\p{S}]+/gu) ?? []).reverse() : [source];
      let end = run.end;
      for (const piece of pieces) {
        const painter = (look.bold ? strong : regular).slice(piece, run.rtl ? "rtl" : "ltr");
        parts.push({ painter, start: end - piece.length, x: width });
        end -= piece.length;
        width += painter.width(look.size);
      }
    }
    return { parts: parts.sort((a, b) => a.start - b.start), width };
  };
  const widthOf = (piece: Piece) => place(piece.text, piece, piece.dir).width;
  const widthOfAll = (pieces: Piece[]) => pieces.reduce((sum, piece) => sum + widthOf(piece), 0);
  const heightOf = (look: Look) => look.size * LEADING;

  const [pageWidth, pageHeight] = PAGES[cv.pageSize];
  const full = pageWidth - MARGIN * 2;

  /** Draws pieces one after the other from the side where the page starts. */
  const drawPieces = (page: PDFPage, pieces: Piece[], top: number, indent = 0) => {
    let at = pieces[0]?.centred ? (full - widthOfAll(pieces)) / 2 : indent;
    for (const piece of pieces) {
      const { parts, width } = place(piece.text, piece, piece.dir);
      const x = MARGIN + (rtl ? full - at - width : at);
      const y = top - heightOf(piece) / 2 - piece.size * 0.34;
      for (const part of parts) part.painter.draw(page, { x: x + part.x, y, size: piece.size, color: piece.color ?? INK });
      if (piece.href) {
        const annotation = doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [x, y - piece.size * 0.25, x + width, y + piece.size * 0.9], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(piece.href) } });
        page.node.addAnnot(doc.context.register(annotation));
      }
      at += width;
    }
  };

  /** Breaks a text into lines. A word that is wider than the line is broken between its letters. */
  const wrap = (text: string, look: Look, base: TextDirection, width: number): string[] => {
    const fits = (part: string) => place(part, look, base).width <= width;
    const lines: string[] = [];
    let current = "";
    for (const word of text.split(" ")) {
      const longer = current ? `${current} ${word}` : word;
      if (fits(longer)) {
        current = longer;
        continue;
      }
      if (current) lines.push(current);
      current = "";
      for (const ch of fits(word) ? [word] : word) {
        if (current && !fits(current + ch)) {
          lines.push(current);
          current = "";
        }
        current += ch;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  /** A text as rows. Two lines at least stay together on each side of a page break. */
  const paragraph = (text: string, look: Look, more: { gap?: number; bullet?: boolean; href?: string } = {}): Row[] => {
    const base = directionOf(text);
    const indent = more.bullet ? place(BULLET, look, dir).width : 0;
    const lines = wrap(text, look, base, full - indent);
    return lines.map((part, i) => ({
      gap: i === 0 ? (more.gap ?? 0) : 0,
      height: heightOf(look),
      keep: i < lines.length - 1 && (i === 0 || i === lines.length - 2),
      draw(page, top) {
        if (more.bullet && i === 0) drawPieces(page, [{ ...look, text: BULLET, dir }], top);
        drawPieces(page, [{ ...look, text: part, dir: base, href: more.href }], top, indent);
      },
    }));
  };

  /** Short items one after the other, with a dot between them, or each on a line of its own. */
  const items = (list: Piece[][], inline: boolean): Row[] => {
    const rows: Row[] = [];
    let current: Piece[] = [];
    const flush = () => {
      const pieces = current;
      if (pieces.length) rows.push({ gap: 0, height: heightOf(pieces[0] as Piece), keep: false, draw: (page, top) => drawPieces(page, pieces, top) });
      current = [];
    };
    for (const item of list) {
      const { size, color, centred } = item[0] as Piece;
      if (widthOfAll(item) > full) {
        flush();
        rows.push(...paragraph(item.map(({ text }) => text).join(""), { size, color, centred }, { href: item.find(({ href }) => href)?.href }));
        continue;
      }
      const joined: Piece[] = current.length ? [...current, { size, color, centred, text: " · ", dir }, ...item] : item;
      if (current.length && (!inline || widthOfAll(joined) > full)) {
        flush();
        current = item;
      } else current = joined;
    }
    flush();
    return rows;
  };

  const entryRows = (entry: Extract<Printed, { kind: "entries" }>["entries"][number], gap: number): Row[] => {
    const rows = entry.title ? paragraph(entry.title, { size: SIZE, bold: true }) : [];
    const color = entry.title ? MUTED : INK;
    rows.push(...items([entry.place, entry.dates].filter(Boolean).map((text) => [{ text, dir: directionOf(text), size: SIZE, color }]), true));
    // The title, the place and the first point stay on one page.
    for (const row of rows) row.keep = true;
    for (const text of entry.points) rows.push(...paragraph(text, { size: SIZE }, { bullet: true, gap: 2 }));
    (rows[0] as Row).gap = gap;
    (rows[rows.length - 1] as Row).keep = false;
    return rows;
  };

  const contentRows = (section: Printed): Row[] => {
    if (section.kind === "text") return section.lines.flatMap((text, i) => paragraph(text, { size: SIZE }, { gap: i ? 2 : 0 }));
    if (section.kind === "entries") return section.entries.flatMap((entry, i) => entryRows(entry, i ? 9 : 0));
    if (section.kind === "contact") {
      const centred = classic && !section.title;
      return items(section.items.map(({ text, href, digits }) => [{ text, href, dir: directionOf(text, digits ? "ltr" : dir), size: SIZE, centred }]), true);
    }
    return items(
      section.pairs.map(({ name, value, href }) => {
        const pieces: Piece[] = [];
        if (name) pieces.push({ text: name, dir: directionOf(name), size: SIZE });
        if (name && value) pieces.push({ text: ": ", dir, size: SIZE });
        if (value) pieces.push({ text: value, dir: directionOf(value), href, size: SIZE });
        return pieces;
      }),
      section.inline,
    );
  };

  const rows: Row[] = [];
  if (tidy(cv.name)) rows.push(...paragraph(tidy(cv.name), { size: 21, bold: true, centred: classic }));
  if (tidy(cv.role)) rows.push(...paragraph(tidy(cv.role), { size: 12.5, color: MUTED, centred: classic }));
  // The name does not stay alone at the end of a page.
  for (const row of rows) row.keep = true;
  let headed = false;
  for (const section of sections) {
    const gap = rows.length === 0 ? 0 : headed || section.title ? 15 : 5;
    const content = contentRows(section);
    if (section.title) {
      const heading = paragraph(section.title, { size: 12.5, bold: true }, { gap });
      for (const row of heading) row.keep = true;
      const last = heading[heading.length - 1] as Row;
      const { draw, height } = last;
      last.height = height + 7;
      last.draw = (page, top) => {
        draw(page, top);
        const y = top - height - 2;
        page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + full, y }, thickness: 0.6, color: rgb(0.6, 0.6, 0.6) });
      };
      rows.push(...heading);
      headed = true;
    } else (content[0] as Row).gap = gap;
    rows.push(...content);
  }
  (rows[rows.length - 1] as Row).keep = false;

  let page: PDFPage | null = null;
  let y = 0;
  const top = pageHeight - MARGIN;
  const addPage = () => {
    if (doc.getPageCount() >= CV_LIMITS.pages) throw new PdfError(`This CV is longer than ${CV_LIMITS.pages} pages. Shorten it first.`);
    y = top;
    return doc.addPage([pageWidth, pageHeight]);
  };
  for (let i = 0; i < rows.length; ) {
    let end = i;
    while ((rows[end] as Row).keep) end++;
    const group = rows.slice(i, end + 1);
    const height = group.reduce((sum, row) => sum + row.gap + row.height, 0);
    if (!page || (y < top && y - height < MARGIN)) page = addPage();
    for (const row of group) {
      // Rows that belong together and still need more than a page go on to the next one.
      if (y < top && y - row.gap - row.height < MARGIN) page = addPage();
      if (y < top) y -= row.gap;
      row.draw(page, y);
      y -= row.height;
    }
    i = end + 1;
  }

  doc.setTitle(cvFileName(cv).replace(/-/g, " "), { showInWindowTitleBar: true });
  if (tidy(cv.name)) doc.setAuthor(tidy(cv.name));
  doc.setCreator("Toolwright");
  doc.setProducer("Toolwright");
  return { data: await doc.save({ useObjectStreams: true }), pages: doc.getPageCount() };
}
