/**
 * Pure TypeScript logic for extracting positioned PDF tables into reviewed CSV and OpenXML (.xlsx)
 * spreadsheets without any third-party spreadsheet library. Keeps identifiers, leading zeros, dates
 * and currencies as exact text so Excel, LibreOffice and Google Sheets never silently mangle them.
 */
import { strToU8, zipSync } from "fflate";
import { cellText, detectPageTables, WORD_LIMITS, type WordPage, type WordRow } from "./word-layout";

export const PDF_TABLES_LIMITS = {
  maxFileMB: WORD_LIMITS.maxFileMB,
  maxPages: WORD_LIMITS.maxPages,
  /** As many as pages, so that a long report with a table on each page fits. */
  maxTables: WORD_LIMITS.maxPages,
  maxColumns: 24,
  maxRowsPerSheet: 50_000,
} as const;

export type CsvDecimalSeparator = "." | ",";

export interface ExtractedPdfTable {
  id: string;
  /** 1-based PDF page number where the table starts. */
  pageNumber: number;
  /** 1-based last PDF page number if merged across pages. */
  endPageNumber: number;
  pageWidth: number;
  pageHeight: number;
  name: string;
  /** Horizontal span of the table in PDF points. */
  minX: number;
  maxX: number;
  /** Sorted vertical divider X coordinates (in PDF points) separating columns. */
  columnBounds: number[];
  /** Underlying positioned rows from PDF text extraction. */
  rawRows: WordRow[];
}

export interface CsvExportOptions {
  decimalSeparator?: CsvDecimalSeparator;
  /** Field delimiter. Defaults to "," for dot decimals and ";" for comma decimals. */
  delimiter?: "," | ";";
}

export interface XlsxSheet {
  name: string;
  rows: readonly (readonly string[])[];
}

export type CellValue = { kind: "number"; value: number } | { kind: "string"; value: string };

/**
 * Extract all detected tables across positioned PDF pages, with editable column boundaries.
 */
export function extractPdfTables(pages: readonly WordPage[]): ExtractedPdfTable[] {
  const tables: ExtractedPdfTable[] = [];

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const page = pages[pageIndex]!;
    const pageTables = detectPageTables(page);
    for (let t = 0; t < pageTables.length; t++) {
      if (tables.length >= PDF_TABLES_LIMITS.maxTables) return tables;
      const found = pageTables[t]!;
      let minX = Infinity;
      let maxX = 0;
      for (const row of found.rows) {
        for (const cell of row.cells) {
          minX = Math.min(minX, cell.left);
          maxX = Math.max(maxX, cell.left + Math.max(cell.width, 1));
        }
      }
      const pageNumber = pageIndex + 1;
      tables.push({
        id: `p${pageNumber}-t${t + 1}`,
        pageNumber,
        endPageNumber: pageNumber,
        pageWidth: page.width,
        pageHeight: page.height,
        name: pageTables.length === 1 ? `Page ${pageNumber}` : `Page ${pageNumber} Table ${t + 1}`,
        minX: Number.isFinite(minX) ? Math.max(0, minX - 4) : 0,
        maxX: maxX > 0 ? Math.min(page.width, maxX + 4) : page.width,
        columnBounds: [...found.columnBounds],
        rawRows: found.rows,
      });
    }
  }
  return tables;
}

/**
 * Slice positioned WordRow cells into string columns using sorted vertical column divider coordinates.
 * Moving or adding dividers immediately updates how text pieces bucket into columns.
 */
export function sliceRowsByColumns(rows: readonly WordRow[], boundaries: readonly number[]): string[][] {
  const sortedBounds = [...boundaries].filter(Number.isFinite).sort((a, b) => a - b);
  const colCount = sortedBounds.length + 1;

  return rows.map((row) => {
    const buckets: { left: number; text: string }[][] = Array.from({ length: colCount }, () => []);
    for (const cell of row.cells) {
      const text = cellText(cell).replace(/\s+/g, " ").trim();
      if (!text) continue;
      const center = cell.left + cell.width / 2;
      let col = sortedBounds.length;
      for (let i = 0; i < sortedBounds.length; i++) {
        if (center < sortedBounds[i]!) {
          col = i;
          break;
        }
      }
      buckets[col]!.push({ left: cell.left, text });
    }
    return buckets.map((items) =>
      items
        .sort((a, b) => a.left - b.left)
        .map((item) => item.text)
        .join(" ")
        .trim(),
    );
  });
}

/** True when `next` sits on the following page with the same column count and similar horizontal layout. */
export function canMergeTables(prev: ExtractedPdfTable, next: ExtractedPdfTable): boolean {
  if (next.pageNumber !== prev.endPageNumber + 1) return false;
  if (prev.columnBounds.length !== next.columnBounds.length) return false;
  for (let i = 0; i < prev.columnBounds.length; i++) {
    if (Math.abs(prev.columnBounds[i]! - next.columnBounds[i]!) > 32) return false;
  }
  return true;
}

const normalizeHeaderRow = (row: readonly string[]): string =>
  row.map((cell) => cell.trim().toLowerCase().replace(/\s+/g, " ")).join("\u0000");

/**
 * Combine two extracted tables into one continuation table, optionally removing a repeated header row
 * at the top of the second table when it matches the first table's header row.
 */
export function mergeExtractedTables(
  base: ExtractedPdfTable,
  continuation: ExtractedPdfTable,
  options: { dropRepeatedHeader?: boolean } = {},
): ExtractedPdfTable {
  const dropRepeated = options.dropRepeatedHeader ?? true;
  const baseGrid = sliceRowsByColumns(base.rawRows, base.columnBounds);
  const contGrid = sliceRowsByColumns(continuation.rawRows, base.columnBounds);
  const repeated =
    dropRepeated &&
    baseGrid.length > 0 &&
    contGrid.length > 0 &&
    normalizeHeaderRow(baseGrid[0]!) === normalizeHeaderRow(contGrid[0]!);

  const appendedRows = repeated ? continuation.rawRows.slice(1) : continuation.rawRows;
  const endPageNumber = Math.max(base.endPageNumber, continuation.endPageNumber);
  return {
    ...base,
    endPageNumber,
    name: base.pageNumber === endPageNumber ? base.name : `Pages ${base.pageNumber}-${endPageNumber}`,
    minX: Math.min(base.minX, continuation.minX),
    maxX: Math.max(base.maxX, continuation.maxX),
    rawRows: [...base.rawRows, ...appendedRows],
  };
}

/* ----------------------------------------------------------------------------------------------- */
/* Fidelity rules: preserve identifiers, leading zeros, dates and currencies as exact text         */
/* ----------------------------------------------------------------------------------------------- */

/**
 * Classify a cell value conservatively:
 * - Identifiers with leading zeros ("00481", "0123") stay strings.
 * - Long numbers (>= 12 digits, e.g. account/card/tracking IDs) stay strings to avoid scientific notation
 *   and IEEE-754 precision loss.
 * - Dates, currencies, percentages, codes and anything with non-numeric characters stay strings.
 * - Only plain short finite numbers ("-12.50", "42", "0", "0.75") become numeric spreadsheet values.
 */
export function classifyCellValue(raw: string): CellValue {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "string", value: "" };

  // Plain optional sign + digits + optional single dot decimal part. No thousands commas, currencies, slashes or spaces.
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return { kind: "string", value: trimmed };
  }

  const unsigned = trimmed.startsWith("-") ? trimmed.slice(1) : trimmed;
  const [intPart = "", fracPart = ""] = unsigned.split(".");

  // Keep leading-zero codes like "00481" or "-007" as text; "0" and "0.5" are ordinary numbers.
  if (intPart.length > 1 && intPart.startsWith("0")) {
    return { kind: "string", value: trimmed };
  }

  // Keep 12+ digit numbers (account numbers, EAN/UPC barcodes, invoice IDs) as text to avoid scientific notation.
  const totalDigits = intPart.length + fracPart.length;
  if (totalDigits >= 12) {
    return { kind: "string", value: trimmed };
  }

  const num = Number(trimmed);
  if (!Number.isFinite(num)) return { kind: "string", value: trimmed };
  return { kind: "number", value: num };
}

/* ----------------------------------------------------------------------------------------------- */
/* CSV export                                                                                      */
/* ----------------------------------------------------------------------------------------------- */

/**
 * Rewrite only plain dot-decimal numbers (like `12.50` or `-0.75`) when comma decimal separator is chosen.
 * Leaves dates (`12.05.2026`), version numbers (`1.2.3`), currencies and identifiers untouched.
 */
function formatCellForCsv(raw: string, decimalSeparator: CsvDecimalSeparator): string {
  const trimmed = raw.trim();
  if (decimalSeparator === "," && /^-?\d+\.\d+$/.test(trimmed)) {
    const unsigned = trimmed.startsWith("-") ? trimmed.slice(1) : trimmed;
    const [intPart = "", fracPart = ""] = unsigned.split(".");
    const leadingZeroCode = intPart.length > 1 && intPart.startsWith("0");
    if (!leadingZeroCode && intPart.length + fracPart.length < 12) {
      return trimmed.replace(".", ",");
    }
  }
  return trimmed;
}

function escapeCsvField(value: string, delimiter: "," | ";"): string {
  if (value.includes('"') || value.includes("\n") || value.includes("\r") || value.includes(delimiter)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

/** Serialize a table grid to RFC 4180 CSV with UTF-8 BOM-free text and configurable decimal separator. */
export function tableToCsv(rows: readonly (readonly string[])[], options: CsvExportOptions = {}): string {
  const decimalSeparator: CsvDecimalSeparator = options.decimalSeparator ?? ".";
  const delimiter: "," | ";" = options.delimiter ?? (decimalSeparator === "," ? ";" : ",");
  if (!rows.length) return "";
  return (
    rows
      .map((row) => row.map((cell) => escapeCsvField(formatCellForCsv(cell, decimalSeparator), delimiter)).join(delimiter))
      .join("\r\n") + "\r\n"
  );
}

/* ----------------------------------------------------------------------------------------------- */
/* Pure OpenXML (.xlsx) workbook generator (zero external spreadsheet dependencies)                */
/* ----------------------------------------------------------------------------------------------- */

/** Strip XML 1.0 illegal control characters and escape XML special characters. */
function escapeXml(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      const ch = text[i]!;
      if (ch === "&") out += "&amp;";
      else if (ch === "<") out += "&lt;";
      else if (ch === ">") out += "&gt;";
      else if (ch === '"') out += "&quot;";
      else if (ch === "'") out += "&apos;";
      else out += ch;
    }
  }
  return out;
}

/** Convert 0-based column index to Excel letters (0 -> A, 25 -> Z, 26 -> AA). */
export function columnLetter(index: number): string {
  let n = index + 1;
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

/** Sanitize an Excel worksheet tab name: strip forbidden chars, cap at 31 chars, ensure uniqueness. */
export function sanitizeSheetName(raw: string, used: Set<string>): string {
  let clean = raw
    .replace(/[\\/?*[\]:]/g, " ")
    .replace(/^'+|'+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) clean = "Table";
  clean = clean.slice(0, 31).trim() || "Table";

  let candidate = clean;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    const tag = ` (${suffix++})`;
    candidate = `${clean.slice(0, Math.max(1, 31 - tag.length)).trim()}${tag}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function buildWorksheetXml(rows: readonly (readonly string[])[]): string {
  if (rows.length > PDF_TABLES_LIMITS.maxRowsPerSheet) {
    throw new Error(`Sheet exceeds the ${PDF_TABLES_LIMITS.maxRowsPerSheet.toLocaleString("en-US")}-row limit.`);
  }
  const colWidths: number[] = [];
  for (const row of rows) {
    for (let c = 0; c < row.length; c++) {
      const len = (row[c] ?? "").trim().length;
      colWidths[c] = Math.min(60, Math.max(colWidths[c] ?? 10, len + 3));
    }
  }

  const colsXml = colWidths.length
    ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";

  const rowXmls: string[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    const rowNum = r + 1;
    const cellsXml: string[] = [];
    for (let c = 0; c < row.length; c++) {
      const raw = row[c] ?? "";
      if (!raw.trim()) continue;
      const ref = `${columnLetter(c)}${rowNum}`;
      const styleAttr = r === 0 ? ' s="1"' : "";
      const classified = classifyCellValue(raw);
      if (classified.kind === "number") {
        cellsXml.push(`<c r="${ref}"${styleAttr} t="n"><v>${classified.value}</v></c>`);
      } else {
        cellsXml.push(`<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(classified.value)}</t></is></c>`);
      }
    }
    rowXmls.push(`<row r="${rowNum}">${cellsXml.join("")}</row>`);
  }

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    colsXml +
    `<sheetData>${rowXmls.join("")}</sheetData>` +
    "</worksheet>"
  );
}

const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
  "</styleSheet>";

const ROOT_RELS_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
  "</Relationships>";

/**
 * Build the OOXML file entries for an `.xlsx` workbook (one worksheet per table).
 * Pass the entries into `createZip` or call `buildXlsxWorkbook` directly.
 */
export function buildXlsxEntries(sheets: readonly XlsxSheet[]): { name: string; data: Uint8Array }[] {
  if (!sheets.length) throw new Error("Select at least one table to export.");
  if (sheets.length > PDF_TABLES_LIMITS.maxTables) {
    throw new Error(`Exporting more than ${PDF_TABLES_LIMITS.maxTables} tables in one workbook is not supported.`);
  }

  const usedNames = new Set<string>();
  const normalized = sheets.map((sheet, index) => ({
    id: index + 1,
    name: sanitizeSheetName(sheet.name, usedNames),
    rows: sheet.rows,
  }));

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    normalized
      .map(
        (s) =>
          `<Override PartName="/xl/worksheets/sheet${s.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join("") +
    "</Types>";

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    "<sheets>" +
    normalized.map((s) => `<sheet name="${escapeXml(s.name)}" sheetId="${s.id}" r:id="rId${s.id}"/>`).join("") +
    "</sheets></workbook>";

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    normalized
      .map(
        (s) =>
          `<Relationship Id="rId${s.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.id}.xml"/>`,
      )
      .join("") +
    `<Relationship Id="rId${normalized.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    "</Relationships>";

  const entries: { name: string; data: Uint8Array }[] = [
    { name: "[Content_Types].xml", data: strToU8(contentTypesXml) },
    { name: "_rels/.rels", data: strToU8(ROOT_RELS_XML) },
    { name: "xl/workbook.xml", data: strToU8(workbookXml) },
    { name: "xl/_rels/workbook.xml.rels", data: strToU8(workbookRelsXml) },
    { name: "xl/styles.xml", data: strToU8(STYLES_XML) },
  ];

  for (const sheet of normalized) {
    entries.push({
      name: `xl/worksheets/sheet${sheet.id}.xml`,
      data: strToU8(buildWorksheetXml(sheet.rows)),
    });
  }

  return entries;
}

/** Build a complete `.xlsx` workbook archive as a Uint8Array. */
export function buildXlsxWorkbook(sheets: readonly XlsxSheet[]): Uint8Array {
  const entries = buildXlsxEntries(sheets);
  const archive: Record<string, Uint8Array> = {};
  for (const entry of entries) archive[entry.name] = entry.data;
  return zipSync(archive, { level: 6 });
}
