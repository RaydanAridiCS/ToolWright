/**
 * Reads Excel workbooks (.xlsx, .xlsm): the list of sheets, then the rows of one sheet at a time. Only the parts that
 * are needed are unpacked. It has no DOM, so it can run in a worker, and it never keeps all cells of a sheet in memory.
 * Formulas are not calculated; the value that the last program saved is used.
 */
import {
  FILE_LIMITS,
  FileLimitError,
  checkArchiveSafety,
  checkXmlEntitySafety,
} from "./file-limits";
import { identifyFile } from "./file-type";
import { attr, scanXml, type XmlHandler } from "./xml-scan";
import {
  builtInFormat,
  expandExponent,
  readFormatCode,
  type ValueFormat,
} from "./xlsx-values";
import { ZipError, extractZipEntry, type ZipIndexEntry } from "./zip-files";

export interface XlsxCell {
  /** 0 for column A. */
  col: number;
  kind: "text" | "number" | "boolean" | "error" | "iso-date";
  raw: string;
  format?: ValueFormat;
}

export interface SheetFacts {
  /** Number of the last row with something in it. */
  rows: number;
  cols: number;
  /** Rows and cells with something in them. */
  filledRows: number;
  cells: number;
  /** Formulas without a saved value, and the first few places. */
  uncalculated: number;
  uncalculatedAt: string[];
  errors: number;
  merged: number;
  hiddenRows: number;
  hiddenCols: number;
  /** Whole numbers of 16 digits or more. Excel keeps 15. */
  longNumbers: number;
  /** Texts that start like a formula. */
  risky: number;
}

const LAST_COL = 16_384;
const LAST_ROW = 1_048_576;

/** 0 for "A1", 27 for "AB7", or -1. */
export function columnIndex(ref: string): number {
  let n = 0;
  let i = 0;
  for (; i < ref.length; i++) {
    const c = ref.charCodeAt(i) & ~32;
    if (c < 65 || c > 90) break;
    n = n * 26 + c - 64;
  }
  return i && n <= LAST_COL ? n - 1 : -1;
}

export function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** A text that a spreadsheet would run as a formula. Plain numbers such as -5 or +1,5 are left alone. */
export const startsLikeFormula = (text: string) =>
  /^\s*[=+\-@]/.test(text) && !/^\s*[+-]?\d[\d.,]*\s*$/.test(text);

const isOn = (value: string | undefined) => value === "1" || value === "true";

/** Excel writes characters that XML does not allow as _x000D_. */
const unescapeExcel = (text: string) =>
  (text.includes("_x")
    ? text.replace(/_x([\da-f]{4})_/gi, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      )
    : text
  ).replace(/\r\n?/g, "\n");

/** Joins the target of a relationship onto the folder of the part that names it. */
function resolve(from: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const piece of target.split("/")) {
    if (piece === "..") parts.pop();
    else if (piece && piece !== ".") parts.push(piece);
  }
  return parts.join("/");
}

const NOT_EXCEL: Record<string, string> = {
  xls: "This is an old Excel file (.xls), which this page cannot read. Open it in Excel or LibreOffice, save it as .xlsx and try again.",
  "office-locked":
    "This file is protected with a password. Open it in Excel, remove the password, save a copy and try again.",
  xlsb: "This is an Excel binary workbook (.xlsb), which this page cannot read. Save it as .xlsx and try again.",
  ods: "This is an OpenDocument spreadsheet (.ods), which this page cannot read. Save it as .xlsx and try again.",
};

/** Refuses other files with a sentence that says what they are. */
export async function checkIsXlsx(
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  if (bytes.length === 0) throw new Error("This file is empty.");
  const { kind } = await identifyFile(
    name,
    bytes.length,
    async (start, length) => bytes.subarray(start, start + length),
  );
  if (kind && /^(?:xlsx|xlsm|zip)$/.test(kind.id)) return;
  throw new Error(
    (kind && NOT_EXCEL[kind.id]) ??
      (kind
        ? `This is not an Excel workbook. The content is "${kind.name}".`
        : "This is not an Excel workbook."),
  );
}

/** Says in plain words which size limit a file goes over, or nothing if the problem is another one. */
function limitReached(err: unknown): Error | null {
  if (!(err instanceof FileLimitError || err instanceof ZipError)) return null;
  const { maxEntryBytes, maxTotalExtractedBytes, maxCompressionRatio } = FILE_LIMITS.xlsx;
  const mb = (bytes: number) => `${bytes / 1024 / 1024} MB`;
  if (/zip bomb/i.test(err.message)) return new FileLimitError(`This file unpacks to more than ${maxCompressionRatio} times its size, as a ZIP bomb does, so it was refused.`);
  if (/extraction limit|expanded beyond/i.test(err.message)) return new FileLimitError(`A part of this workbook is larger than ${mb(maxEntryBytes)} when unpacked, which is more than this page reads. Split it into smaller workbooks.`);
  if (/expands beyond/i.test(err.message)) return new FileLimitError(`This workbook is larger than ${mb(maxTotalExtractedBytes)} when unpacked, which is more than this page reads. Split it into smaller workbooks.`);
  return /limit/i.test(err.message) ? err : null;
}

interface Relation {
  id: string;
  type: string;
  target: string;
}

export class XlsxBook {
  readonly sheets: { name: string; hidden: boolean }[] = [];
  /** Sheets that hold only a chart or a dialog. */
  readonly otherSheets: number;
  readonly from1904: boolean;
  private readonly parts = new Map<string, ZipIndexEntry>();
  private readonly paths: string[] = [];
  private readonly stringsPath: string | undefined;
  private readonly stylesPath: string | undefined;
  private strings: string[] | null = null;
  private formats: (ValueFormat | undefined)[] | null = null;
  private last: { path: string; xml: string } | null = null;

  constructor(private readonly bytes: Uint8Array) {
    try {
      for (const entry of checkArchiveSafety(bytes, "xlsx").entries)
        if (!entry.isDirectory)
          this.parts.set(entry.safePath.toLowerCase(), entry);
    } catch (err) {
      const limit = limitReached(err);
      if (limit) throw limit;
      throw new Error(
        "This file is damaged and could not be opened. Open it in Excel, save it again and try once more.",
        { cause: err },
      );
    }
    const main =
      this.relations("").find((r) => /\/officeDocument$/.test(r.type))
        ?.target ?? "xl/workbook.xml";
    const workbook = this.read(main);
    if (!workbook)
      throw new Error(
        "There is no workbook in this file. Choose an Excel file that ends in .xlsx.",
      );
    const relations = this.relations(main);
    const found: { name: string; hidden: boolean; id: string }[] = [];
    let from1904 = false;
    scanXml(workbook, {
      open(name, attrs) {
        if (name === "sheet")
          found.push({
            name: attr(attrs, "name") ?? `Sheet${found.length + 1}`,
            hidden: /hidden$/i.test(attr(attrs, "state") ?? ""),
            id: attr(attrs, "id") ?? "",
          });
        // Excel adds a second element with this name, without the date system, in its list of extensions.
        else if (name === "workbookPr") from1904 ||= isOn(attr(attrs, "date1904"));
      },
    });
    this.from1904 = from1904;
    for (const sheet of found) {
      const relation = relations.find((r) => r.id === sheet.id);
      if (
        !relation ||
        !/\/worksheet$/.test(relation.type) ||
        !this.parts.has(relation.target.toLowerCase())
      )
        continue;
      this.sheets.push({ name: sheet.name, hidden: sheet.hidden });
      this.paths.push(relation.target);
    }
    this.otherSheets = found.length - this.sheets.length;
    this.stringsPath = relations.find((r) =>
      /\/sharedStrings$/.test(r.type),
    )?.target;
    this.stylesPath = relations.find((r) => /\/styles$/.test(r.type))?.target;
    if (!this.sheets.length)
      throw new Error("This workbook has no sheet with cells in it.");
  }

  private read(path: string): string | null {
    const entry = this.parts.get(path.toLowerCase());
    if (!entry) return null;
    const { maxEntryBytes, maxCompressionRatio } = FILE_LIMITS.xlsx;
    let data: Uint8Array;
    try {
      data = extractZipEntry(this.bytes, entry, { maxEntryBytes, maxCompressionRatio });
    } catch (err) {
      throw limitReached(err) ?? new Error("A part of this workbook is damaged. Open it in Excel, save it again and try once more.", { cause: err });
    }
    const encoding =
      data[0] === 0xff && data[1] === 0xfe
        ? "utf-16le"
        : data[0] === 0xfe && data[1] === 0xff
          ? "utf-16be"
          : "utf-8";
    const xml = new TextDecoder(encoding).decode(data);
    checkXmlEntitySafety(xml);
    return xml;
  }

  private relations(part: string): Relation[] {
    const slash = part.lastIndexOf("/") + 1;
    const out: Relation[] = [];
    scanXml(
      this.read(`${part.slice(0, slash)}_rels/${part.slice(slash)}.rels`) ?? "",
      {
        open(name, attrs) {
          if (name === "Relationship")
            out.push({
              id: attr(attrs, "Id") ?? "",
              type: attr(attrs, "Type") ?? "",
              target: resolve(part, attr(attrs, "Target") ?? ""),
            });
        },
      },
    );
    return out;
  }

  /** Texts are kept once for the whole workbook, and cells point at them by number. */
  private loadStrings(): string[] {
    if (this.strings) return this.strings;
    const list: string[] = [];
    let text = "";
    let inText = false;
    let reading = 0; // inside a reading aid for Japanese or Chinese, which is not part of the text
    scanXml((this.stringsPath && this.read(this.stringsPath)) || "", {
      open(name) {
        if (name === "si") text = "";
        else if (name === "t") inText = reading === 0;
        else if (name === "rPh") reading++;
      },
      close(name) {
        if (name === "si") list.push(unescapeExcel(text));
        else if (name === "t") inText = false;
        else if (name === "rPh") reading--;
      },
      text(t) {
        if (inText) text += t;
      },
    });
    return (this.strings = list);
  }

  /** The number format of each cell style. */
  private loadFormats(): (ValueFormat | undefined)[] {
    if (this.formats) return this.formats;
    const own = new Map<number, ValueFormat | undefined>();
    const list: (ValueFormat | undefined)[] = [];
    let inCells = false;
    scanXml((this.stylesPath && this.read(this.stylesPath)) || "", {
      open(name, attrs) {
        if (name === "cellXfs") inCells = true;
        else if (name === "numFmt" && !inCells)
          own.set(
            Number(attr(attrs, "numFmtId")),
            readFormatCode(attr(attrs, "formatCode") ?? ""),
          );
        else if (name === "xf" && inCells) {
          const id = Number(attr(attrs, "numFmtId") ?? 0);
          list.push(own.has(id) ? own.get(id) : builtInFormat(id));
        }
      },
      close(name) {
        if (name === "cellXfs") inCells = false;
      },
    });
    return (this.formats = list);
  }

  private loadSheet(sheet: number): string {
    const path = this.paths[sheet];
    if (!path) throw new Error("This sheet does not exist.");
    if (this.last?.path !== path) {
      this.last = null;
      this.last = { path, xml: this.read(path) ?? "" };
    }
    return this.last.xml;
  }

  /**
   * Calls `onRow` for each row that has something in it, from top to bottom. Return false to stop; the facts then cover
   * only the part that was read.
   */
  scan(
    sheet: number,
    onRow: (row: number, cells: XlsxCell[]) => boolean | void,
  ): SheetFacts {
    const strings = this.loadStrings();
    const formats = this.loadFormats();
    const facts: SheetFacts = {
      rows: 0,
      cols: 0,
      filledRows: 0,
      cells: 0,
      uncalculated: 0,
      uncalculatedAt: [],
      errors: 0,
      merged: 0,
      hiddenRows: 0,
      hiddenCols: 0,
      longNumbers: 0,
      risky: 0,
    };
    let row = 0;
    let col = -1;
    let cells: XlsxCell[] = [];
    let inRows = false;
    let cell: {
      type: string;
      style: number;
      value: string | null;
      inline: string | null;
      formula: boolean;
    } | null = null;
    let into: "value" | "inline" | null = null;
    let reading = 0;

    const finish = (c: NonNullable<typeof cell>) => {
      let kind: XlsxCell["kind"] = "text";
      let raw = c.value ?? "";
      if (c.type === "s") raw = (raw.trim() && strings[Number(raw)]) || "";
      else if (c.type === "inlineStr") raw = unescapeExcel(c.inline ?? raw);
      else if (c.type === "str") raw = unescapeExcel(raw);
      else {
        raw = raw.trim();
        if (c.type === "b")
          [kind, raw] = [
            "boolean",
            raw && (isOn(raw.toLowerCase()) ? "TRUE" : "FALSE"),
          ];
        else if (c.type === "e") kind = "error";
        else if (c.type === "d") kind = "iso-date";
        // A value that is no number, from a faulty program, is kept as text.
        else if (!raw || /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw))
          kind = "number";
      }
      if (c.formula && (c.value === null || (!raw && kind !== "text"))) {
        facts.uncalculated++;
        if (facts.uncalculatedAt.length < 5)
          facts.uncalculatedAt.push(`${columnName(col)}${row}`);
      }
      if (!raw) return;
      const format = kind === "number" ? formats[c.style] : undefined;
      cells.push({ col, kind, raw, ...(format ? { format } : {}) });
      facts.cells++;
      facts.cols = Math.max(facts.cols, col + 1);
      if (kind === "error") facts.errors++;
      else if (kind === "text" && startsLikeFormula(raw)) facts.risky++;
      else if (
        kind === "number" &&
        !format &&
        raw.length > 15 &&
        /^-?\d{16,}$/.test(expandExponent(raw))
      )
        facts.longNumbers++;
    };

    const handler: XmlHandler = {
      open(name, attrs) {
        if (cell) {
          if (name === "v") [into, cell.value] = ["value", ""];
          else if (name === "t" && reading === 0)
            [into, cell.inline] = ["inline", cell.inline ?? ""];
          else if (name === "f") cell.formula = true;
          else if (name === "rPh") reading++;
        } else if (inRows && name === "c") {
          const ref = columnIndex(attr(attrs, "r") ?? "");
          col = ref >= 0 ? ref : col + 1;
          if (col < LAST_COL)
            cell = {
              type: attr(attrs, "t") ?? "n",
              style: Number(attr(attrs, "s") ?? 0),
              value: null,
              inline: null,
              formula: false,
            };
        } else if (inRows && name === "row") {
          const ref = Number(attr(attrs, "r"));
          row =
            Number.isInteger(ref) && ref > row && ref <= LAST_ROW
              ? ref
              : row + 1;
          col = -1;
          cells = [];
          if (isOn(attr(attrs, "hidden"))) facts.hiddenRows++;
        } else if (name === "sheetData") inRows = true;
        else if (name === "mergeCell") facts.merged++;
        else if (name === "col" && !inRows && isOn(attr(attrs, "hidden"))) {
          const [from, to] = [
            Number(attr(attrs, "min")),
            Math.min(LAST_COL, Number(attr(attrs, "max"))),
          ];
          if (to >= from) facts.hiddenCols += to - from + 1;
        }
      },
      close(name) {
        if (cell) {
          if (name === "v" || name === "t") into = null;
          else if (name === "rPh") reading--;
          else if (name === "c") {
            finish(cell);
            cell = null;
          }
        } else if (inRows && name === "row") {
          if (!cells.length) return;
          facts.rows = row;
          facts.filledRows++;
          if (onRow(row, cells) === false) handler.done = true;
        } else if (name === "sheetData") inRows = false;
      },
      text(t) {
        if (!cell || !into) return;
        if (into === "value") cell.value += t;
        else cell.inline += t;
      },
    };
    scanXml(this.loadSheet(sheet), handler);
    return facts;
  }
}
