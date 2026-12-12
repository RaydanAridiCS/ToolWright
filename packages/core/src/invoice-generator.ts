/**
 * Pure TypeScript invoice arithmetic (integer minor units), JSON serialization and pdf-lib builder.
 * No React, no DOM, no network.
 */

import { PDFDocument, rgb } from "pdf-lib";
import { createTextPainter, type FontLoader, type TextPainter } from "./pdf-text";

export const INVOICE_JSON_SCHEMA = "toolwright-invoice-v1";

export const INVOICE_LIMITS = {
  maxLineItems: 100,
  maxFieldChars: 2000,
  maxJsonBytes: 2 * 1024 * 1024,
  maxLogoBytes: 5 * 1024 * 1024,
} as const;

export type InvoicePageSize = "A4" | "Letter";
export type CurrencyPosition = "prefix" | "suffix";
export type DiscountMode = "percent" | "fixed";

export interface InvoiceParty {
  name: string;
  address: string;
  taxId: string;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  /** Quantity as a numeric string or number (supports up to 3 decimal places, e.g. "2.5"). */
  quantity: string;
  /** Unit price in major currency units as a numeric string (e.g. "125.00"). */
  unitPrice: string;
  /** Tax percentage as a numeric string (e.g. "20", "7.5", "0"). */
  taxRate: string;
}

export interface InvoiceCurrency {
  symbol: string;
  position: CurrencyPosition;
  decimals: 0 | 2;
}

export interface InvoiceDiscount {
  mode: DiscountMode;
  /** Percentage (0..100) when mode is "percent", or major units when mode is "fixed". */
  value: string;
}

export interface InvoiceData {
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  pageSize: InvoicePageSize;
  currency: InvoiceCurrency;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  items: InvoiceLineItem[];
  discount: InvoiceDiscount;
  paymentDetails: string;
  notes: string;
}

export interface ComputedLineItem {
  id: string;
  description: string;
  quantityMilli: number;
  unitPriceMinor: number;
  taxRateBps: number;
  lineNetMinor: number;
}

export interface TaxBreakdownRow {
  rateBps: number;
  rateLabel: string;
  taxableMinor: number;
  taxMinor: number;
}

export interface InvoiceTotals {
  lines: ComputedLineItem[];
  subtotalMinor: number;
  discountMinor: number;
  taxableSubtotalMinor: number;
  taxBreakdown: TaxBreakdownRow[];
  totalTaxMinor: number;
  grandTotalMinor: number;
}

export interface InvoicePdfLogo {
  bytes: Uint8Array;
  mime: "image/png" | "image/jpeg";
}

export interface BuildInvoicePdfOptions {
  logo?: InvoicePdfLogo | null;
  loadFont?: FontLoader;
}

const PAGE_DIMS: Record<InvoicePageSize, [number, number]> = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
};

/** Half-away-from-zero integer rounding for financial figures. */
function roundHalfAwayFromZero(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value >= 0 ? Math.floor(value + 0.5) : Math.ceil(value - 0.5);
}

/** Parses a non-negative decimal string/number to integer minor units (e.g. "12.34" with decimals=2 -> 1234). */
export function parseAmountToMinor(raw: string | number, decimals: 0 | 2 = 2): number {
  const str = String(raw).trim().replace(/,/g, "");
  if (!str) return 0;
  const match = /^(-?\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) {
    const num = Number(str);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return roundHalfAwayFromZero(num * 10 ** decimals);
  }
  const neg = match[1]!.startsWith("-");
  if (neg) return 0;
  const whole = Number(match[1]!);
  if (!Number.isSafeInteger(whole)) return 0;
  const frac = match[2] ?? "";
  if (decimals === 0) {
    const first = frac.length > 0 ? Number(frac[0]) : 0;
    return whole + (first >= 5 ? 1 : 0);
  }
  const padded = frac.padEnd(decimals + 1, "0");
  const baseFrac = Number(padded.slice(0, decimals));
  const nextDigit = Number(padded[decimals]!);
  return whole * 100 + baseFrac + (nextDigit >= 5 ? 1 : 0);
}

/** Parses a non-negative quantity string into milli-units (scale 1000, e.g. "2.5" -> 2500). */
export function parseQuantityMilli(raw: string | number): number {
  const str = String(raw).trim().replace(/,/g, "");
  if (!str) return 0;
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return roundHalfAwayFromZero(num * 1000);
}

/** Parses a tax or discount percentage into integer basis points (1% = 100 bps, e.g. "7.5" -> 750). */
export function parsePercentBps(raw: string | number): number {
  const str = String(raw).trim().replace(/,/g, "").replace(/%$/, "");
  if (!str) return 0;
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(10_000, roundHalfAwayFromZero(num * 100));
}

export function formatBpsRate(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}%`;
}

export function formatQuantityMilli(milli: number): string {
  if (milli % 1000 === 0) return String(milli / 1000);
  return (milli / 1000).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

/** Formats integer minor units as currency text without floating-point drift. */
export function formatMoneyMinor(minor: number, currency: InvoiceCurrency): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(minor));
  let formatted: string;
  if (currency.decimals === 0) {
    formatted = abs.toLocaleString("en-US");
  } else {
    const whole = Math.floor(abs / 100);
    const frac = String(abs % 100).padStart(2, "0");
    formatted = `${whole.toLocaleString("en-US")}.${frac}`;
  }
  const sym = currency.symbol;
  if (currency.position === "suffix") {
    return `${sign}${formatted}${sym.startsWith(" ") ? sym : ` ${sym}`}`.trimEnd();
  }
  return `${sign}${sym}${formatted}`;
}

/**
 * Computes line totals, discount, per-rate tax breakdown and grand total using integer minor units.
 * Discounts are allocated proportionally across tax-rate buckets before computing each rate's tax once.
 */
export function calculateInvoiceTotals(data: InvoiceData): InvoiceTotals {
  const decimals = data.currency.decimals;
  const lines: ComputedLineItem[] = data.items.map((item) => {
    const quantityMilli = parseQuantityMilli(item.quantity);
    const unitPriceMinor = parseAmountToMinor(item.unitPrice, decimals);
    const taxRateBps = parsePercentBps(item.taxRate);
    const lineNetMinor = roundHalfAwayFromZero((quantityMilli * unitPriceMinor) / 1000);
    return {
      id: item.id,
      description: item.description,
      quantityMilli,
      unitPriceMinor,
      taxRateBps,
      lineNetMinor,
    };
  });

  let subtotalMinor = 0;
  for (const line of lines) subtotalMinor += line.lineNetMinor;

  let discountMinor = 0;
  if (subtotalMinor > 0) {
    if (data.discount.mode === "percent") {
      const bps = parsePercentBps(data.discount.value);
      discountMinor = roundHalfAwayFromZero((subtotalMinor * bps) / 10_000);
    } else {
      discountMinor = parseAmountToMinor(data.discount.value, decimals);
    }
    discountMinor = Math.min(subtotalMinor, Math.max(0, discountMinor));
  }

  const taxableSubtotalMinor = subtotalMinor - discountMinor;

  // Group line subtotals by tax rate (in basis points).
  const buckets = new Map<number, number>();
  for (const line of lines) {
    buckets.set(line.taxRateBps, (buckets.get(line.taxRateBps) ?? 0) + line.lineNetMinor);
  }

  // Allocate discount proportionally across buckets so bucket taxable totals sum to taxableSubtotalMinor.
  const bucketEntries = Array.from(buckets.entries()).sort((a, b) => a[0] - b[0]);
  const allocated = bucketEntries.map(([rateBps, grossMinor]) => {
    const share = subtotalMinor > 0 ? roundHalfAwayFromZero((grossMinor * discountMinor) / subtotalMinor) : 0;
    return { rateBps, grossMinor, discountShare: share };
  });

  if (allocated.length > 0 && discountMinor > 0) {
    const allocatedSum = allocated.reduce((acc, b) => acc + b.discountShare, 0);
    const remainder = discountMinor - allocatedSum;
    if (remainder !== 0) {
      // Assign any 1-unit rounding remainder to the largest bucket.
      let largestIdx = 0;
      for (let i = 1; i < allocated.length; i++) {
        if (allocated[i]!.grossMinor > allocated[largestIdx]!.grossMinor) largestIdx = i;
      }
      allocated[largestIdx]!.discountShare += remainder;
    }
  }

  const taxBreakdown: TaxBreakdownRow[] = [];
  let totalTaxMinor = 0;
  for (const b of allocated) {
    if (b.rateBps <= 0) continue;
    const taxableMinor = Math.max(0, b.grossMinor - b.discountShare);
    const taxMinor = roundHalfAwayFromZero((taxableMinor * b.rateBps) / 10_000);
    totalTaxMinor += taxMinor;
    taxBreakdown.push({
      rateBps: b.rateBps,
      rateLabel: formatBpsRate(b.rateBps),
      taxableMinor,
      taxMinor,
    });
  }

  const grandTotalMinor = taxableSubtotalMinor + totalTaxMinor;

  return {
    lines,
    subtotalMinor,
    discountMinor,
    taxableSubtotalMinor,
    taxBreakdown,
    totalTaxMinor,
    grandTotalMinor,
  };
}

export function createDefaultInvoice(todayIso = "2026-12-12"): InvoiceData {
  const due = addDaysIso(todayIso, 14);
  return {
    invoiceNumber: "INV-2026-001",
    issueDate: todayIso,
    dueDate: due,
    pageSize: "A4",
    currency: { symbol: "$", position: "prefix", decimals: 2 },
    seller: {
      name: "Studio Example LLC",
      address: "123 Workshop Lane\nPortland, OR 97205",
      taxId: "Tax ID: 12-3456789",
    },
    buyer: {
      name: "Client Company Inc.",
      address: "456 Market Street\nSan Francisco, CA 94105",
      taxId: "",
    },
    items: [
      { id: "item-1", description: "Design and front-end build", quantity: "12", unitPrice: "120.00", taxRate: "10" },
      { id: "item-2", description: "Accessibility review", quantity: "4", unitPrice: "95.00", taxRate: "0" },
    ],
    discount: { mode: "percent", value: "0" },
    paymentDetails: "Bank transfer within 14 days.\nReference: INV-2026-001",
    notes: "Thank you for your business.",
  };
}

function addDaysIso(iso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return d.toISOString().slice(0, 10);
}

/* ----------------------------------------------------------------------------------------------- */
/* JSON export / import                                                                             */
/* ----------------------------------------------------------------------------------------------- */

function clampStr(v: unknown, fallback = ""): string {
  if (typeof v !== "string") return fallback;
  return v.slice(0, INVOICE_LIMITS.maxFieldChars);
}

export function serializeInvoiceJson(data: InvoiceData): string {
  return JSON.stringify({ schema: INVOICE_JSON_SCHEMA, data }, null, 2) + "\n";
}

export function parseInvoiceJson(jsonText: string): InvoiceData {
  if (!jsonText.trim()) throw new Error("The JSON file is empty.");
  if (jsonText.length > INVOICE_LIMITS.maxJsonBytes) {
    throw new Error("The JSON file exceeds the 2 MB size limit.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invoice JSON must be an object.");
  }
  const root = parsed as Record<string, unknown>;
  const raw = root.schema === INVOICE_JSON_SCHEMA && root.data && typeof root.data === "object"
    ? (root.data as Record<string, unknown>)
    : root;

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  if (rawItems.length > INVOICE_LIMITS.maxLineItems) {
    throw new Error(`An invoice can contain at most ${INVOICE_LIMITS.maxLineItems} line items.`);
  }
  const items: InvoiceLineItem[] = rawItems.map((it, i) => {
    const obj = it && typeof it === "object" ? (it as Record<string, unknown>) : {};
    return {
      id: clampStr(obj.id, `item-${i + 1}`) || `item-${i + 1}`,
      description: clampStr(obj.description, ""),
      quantity: clampStr(typeof obj.quantity === "number" ? String(obj.quantity) : obj.quantity, "1"),
      unitPrice: clampStr(typeof obj.unitPrice === "number" ? String(obj.unitPrice) : obj.unitPrice, "0"),
      taxRate: clampStr(typeof obj.taxRate === "number" ? String(obj.taxRate) : obj.taxRate, "0"),
    };
  });
  if (items.length === 0) {
    items.push({ id: "item-1", description: "", quantity: "1", unitPrice: "0.00", taxRate: "0" });
  }

  const rawCur = raw.currency && typeof raw.currency === "object" ? (raw.currency as Record<string, unknown>) : {};
  const rawSeller = raw.seller && typeof raw.seller === "object" ? (raw.seller as Record<string, unknown>) : {};
  const rawBuyer = raw.buyer && typeof raw.buyer === "object" ? (raw.buyer as Record<string, unknown>) : {};
  const rawDisc = raw.discount && typeof raw.discount === "object" ? (raw.discount as Record<string, unknown>) : {};

  return {
    invoiceNumber: clampStr(raw.invoiceNumber, "INV-001"),
    issueDate: clampStr(raw.issueDate, ""),
    dueDate: clampStr(raw.dueDate, ""),
    pageSize: raw.pageSize === "Letter" ? "Letter" : "A4",
    currency: {
      symbol: clampStr(rawCur.symbol, "$").slice(0, 10) || "$",
      position: rawCur.position === "suffix" ? "suffix" : "prefix",
      decimals: rawCur.decimals === 0 ? 0 : 2,
    },
    seller: {
      name: clampStr(rawSeller.name, ""),
      address: clampStr(rawSeller.address, ""),
      taxId: clampStr(rawSeller.taxId, ""),
    },
    buyer: {
      name: clampStr(rawBuyer.name, ""),
      address: clampStr(rawBuyer.address, ""),
      taxId: clampStr(rawBuyer.taxId, ""),
    },
    items,
    discount: {
      mode: rawDisc.mode === "fixed" ? "fixed" : "percent",
      value: clampStr(typeof rawDisc.value === "number" ? String(rawDisc.value) : rawDisc.value, "0"),
    },
    paymentDetails: clampStr(raw.paymentDetails, ""),
    notes: clampStr(raw.notes, ""),
  };
}

/* ----------------------------------------------------------------------------------------------- */
/* PDF generation with pdf-lib and selectable text                                                  */
/* ----------------------------------------------------------------------------------------------- */

function wrapPainterLines(painter: TextPainter, text: string, size: number, maxWidth: number): string[] {
  const paragraphs = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (painter.slice(candidate).width(size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) out.push(current);
        // Break overly long single tokens by character if needed.
        if (painter.slice(word).width(size) <= maxWidth) {
          current = word;
        } else {
          let chunk = "";
          for (const ch of word) {
            if (chunk && painter.slice(chunk + ch).width(size) > maxWidth) {
              out.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) out.push(current);
  }
  return out;
}

/**
 * Generates an A4 or Letter PDF invoice with selectable text, metadata, optional logo,
 * and automatic pagination. Throws a readable error naming unsupported characters before
 * outputting a file if the PDF fonts cannot render a script.
 */
export async function buildInvoicePdf(data: InvoiceData, options: BuildInvoicePdfOptions = {}): Promise<Uint8Array> {
  if (data.items.length === 0) throw new Error("Add at least one line item before generating a PDF.");
  if (data.items.length > INVOICE_LIMITS.maxLineItems) {
    throw new Error(`An invoice can contain at most ${INVOICE_LIMITS.maxLineItems} line items.`);
  }

  const totals = calculateInvoiceTotals(data);
  const doc = await PDFDocument.create();
  const invTitle = data.invoiceNumber.trim() ? `Invoice ${data.invoiceNumber.trim()}` : "Invoice";
  doc.setTitle(invTitle);
  if (data.seller.name.trim()) doc.setAuthor(data.seller.name.trim());
  doc.setSubject(`Invoice ${data.invoiceNumber.trim() || ""}`.trim());
  doc.setCreator("Toolwright Invoice Generator");
  doc.setProducer("Toolwright (pdf-lib)");
  doc.setCreationDate(new Date());

  // Validate and prepare painters for every text string up front so unprintable scripts fail clearly.
  const allStrings = [
    "INVOICE",
    "BILL TO",
    "From",
    "Bill to",
    "Invoice #",
    "Issue date",
    "Due date",
    "Description",
    "Qty",
    "Unit price",
    "Tax",
    "Amount",
    "Subtotal",
    "Discount",
    "Total",
    "PAYMENT DETAILS",
    "NOTES",
    "Item",
    "0123456789.,-%:() ",
    data.invoiceNumber,
    data.issueDate,
    data.dueDate,
    data.currency.symbol,
    data.seller.name,
    data.seller.address,
    data.seller.taxId,
    data.buyer.name,
    data.buyer.address,
    data.buyer.taxId,
    data.paymentDetails,
    data.notes,
    ...data.items.map((it) => it.description),
    ...totals.taxBreakdown.map((t) => `Tax (${t.rateLabel})`),
  ]
    .filter((s) => s.length > 0)
    .join(" ")
    .replace(/[\t\r\n\u00a0]+/g, " ");

  const regularPainter = await createTextPainter(doc, allStrings || "INVOICE", {
    bold: false,
    loadFont: options.loadFont,
    label: "Invoice text",
  });
  const boldPainter = await createTextPainter(doc, allStrings || "INVOICE", {
    bold: true,
    loadFont: options.loadFont,
    label: "Invoice text",
  });

  const [pageW, pageH] = PAGE_DIMS[data.pageSize];
  const margin = 48;
  const contentW = pageW - margin * 2;
  const ink = { r: 0.11, g: 0.1, b: 0.08 };
  const muted = { r: 0.36, g: 0.34, b: 0.29 };
  const accent = { r: 0.04, g: 0.42, b: 0.33 };
  const ruleColor = rgb(0.81, 0.78, 0.71);
  const headerFill = rgb(0.95, 0.94, 0.9);

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const drawText = (
    text: string,
    x: number,
    yPos: number,
    size: number,
    bold = false,
    color = ink,
    align: "left" | "right" = "left",
  ) => {
    if (!text) return;
    const p = (bold ? boldPainter : regularPainter).slice(text);
    const drawX = align === "right" ? x - p.width(size) : x;
    p.draw(page, { x: drawX, y: yPos, size, color });
  };

  // Optional logo in top-left.
  let logoHeight = 0;
  if (options.logo) {
    if (options.logo.bytes.length > INVOICE_LIMITS.maxLogoBytes) {
      throw new Error("Logo image exceeds the 5 MB limit.");
    }
    const embedded =
      options.logo.mime === "image/png"
        ? await doc.embedPng(options.logo.bytes)
        : await doc.embedJpg(options.logo.bytes);
    const maxW = 130;
    const maxH = 54;
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height, 1);
    const lw = embedded.width * scale;
    const lh = embedded.height * scale;
    page.drawImage(embedded, { x: margin, y: y - lh, width: lw, height: lh });
    logoHeight = lh + 10;
  }

  // Header right: INVOICE title and metadata.
  drawText("INVOICE", pageW - margin, y - 20, 22, true, accent, "right");
  let metaY = y - 38;
  if (data.invoiceNumber.trim()) {
    drawText(`Invoice #: ${data.invoiceNumber.trim()}`, pageW - margin, metaY, 9.5, true, ink, "right");
    metaY -= 14;
  }
  if (data.issueDate.trim()) {
    drawText(`Issue date: ${data.issueDate.trim()}`, pageW - margin, metaY, 9, false, muted, "right");
    metaY -= 13;
  }
  if (data.dueDate.trim()) {
    drawText(`Due date: ${data.dueDate.trim()}`, pageW - margin, metaY, 9, false, muted, "right");
    metaY -= 13;
  }

  // Seller block on the left.
  let sellerY = y - Math.max(logoHeight, 4);
  if (data.seller.name.trim()) {
    drawText(data.seller.name.trim(), margin, sellerY - 12, 13, true, ink);
    sellerY -= 18;
  }
  for (const line of wrapPainterLines(regularPainter, data.seller.address, 9, contentW * 0.52)) {
    if (line) drawText(line, margin, sellerY - 9, 9, false, muted);
    sellerY -= 12.5;
  }
  if (data.seller.taxId.trim()) {
    drawText(data.seller.taxId.trim(), margin, sellerY - 9, 9, false, muted);
    sellerY -= 13;
  }

  y = Math.min(sellerY, metaY) - 18;
  page.drawLine({ start: { x: margin, y }, end: { x: pageW - margin, y }, thickness: 0.75, color: ruleColor });
  y -= 18;

  // Bill-to block.
  drawText("BILL TO", margin, y, 8.5, true, muted);
  y -= 14;
  if (data.buyer.name.trim()) {
    drawText(data.buyer.name.trim(), margin, y, 11, true, ink);
    y -= 15;
  }
  for (const line of wrapPainterLines(regularPainter, data.buyer.address, 9.5, contentW * 0.6)) {
    if (line) drawText(line, margin, y, 9.5, false, muted);
    y -= 13;
  }
  if (data.buyer.taxId.trim()) {
    drawText(data.buyer.taxId.trim(), margin, y, 9, false, muted);
    y -= 13;
  }

  y -= 16;

  // Column X positions.
  const colDescX = margin + 6;
  const colQtyRight = margin + contentW * 0.6;
  const colUnitRight = margin + contentW * 0.75;
  const colTaxRight = margin + contentW * 0.85;
  const colAmtRight = pageW - margin - 6;
  const descMaxW = colQtyRight - colDescX - 36;

  const drawTableHeader = () => {
    page.drawRectangle({ x: margin, y: y - 20, width: contentW, height: 22, color: headerFill });
    const textY = y - 13;
    drawText("Description", colDescX, textY, 9, true, ink);
    drawText("Qty", colQtyRight, textY, 9, true, ink, "right");
    drawText("Unit price", colUnitRight, textY, 9, true, ink, "right");
    drawText("Tax", colTaxRight, textY, 9, true, ink, "right");
    drawText("Amount", colAmtRight, textY, 9, true, ink, "right");
    y -= 28;
  };

  const ensureSpace = (neededHeight: number, repeatTableHeader = false) => {
    if (y - neededHeight < margin + 16) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
      if (repeatTableHeader) drawTableHeader();
    }
  };

  drawTableHeader();

  for (const line of totals.lines) {
    const descLines = wrapPainterLines(regularPainter, line.description || "Item", 9.5, descMaxW);
    const rowHeight = Math.max(20, descLines.length * 13 + 8);
    ensureSpace(rowHeight, true);

    const rowTopY = y - 2;
    for (let i = 0; i < descLines.length; i++) {
      drawText(descLines[i]!, colDescX, rowTopY - i * 13, 9.5, false, ink);
    }
    drawText(formatQuantityMilli(line.quantityMilli), colQtyRight, rowTopY, 9.5, false, ink, "right");
    drawText(formatMoneyMinor(line.unitPriceMinor, data.currency), colUnitRight, rowTopY, 9.5, false, ink, "right");
    drawText(formatBpsRate(line.taxRateBps), colTaxRight, rowTopY, 9.5, false, muted, "right");
    drawText(formatMoneyMinor(line.lineNetMinor, data.currency), colAmtRight, rowTopY, 9.5, true, ink, "right");

    y -= rowHeight;
    page.drawLine({ start: { x: margin, y: y + 4 }, end: { x: pageW - margin, y: y + 4 }, thickness: 0.5, color: ruleColor });
  }

  // Totals block.
  const summaryRows = 2 + (totals.discountMinor > 0 ? 1 : 0) + totals.taxBreakdown.length;
  ensureSpace(summaryRows * 18 + 36, false);
  y -= 10;

  const summaryLabelX = margin + contentW * 0.58;
  const drawSummaryRow = (label: string, val: string, bold = false, large = false) => {
    const sz = large ? 12 : 9.5;
    drawText(label, summaryLabelX, y, sz, bold, bold ? ink : muted);
    drawText(val, colAmtRight, y, sz, bold, large ? accent : ink, "right");
    y -= large ? 22 : 16;
  };

  drawSummaryRow("Subtotal", formatMoneyMinor(totals.subtotalMinor, data.currency));
  if (totals.discountMinor > 0) {
    const discLabel =
      data.discount.mode === "percent"
        ? `Discount (${formatBpsRate(parsePercentBps(data.discount.value))})`
        : "Discount";
    drawSummaryRow(discLabel, `-${formatMoneyMinor(totals.discountMinor, data.currency)}`);
  }
  for (const tax of totals.taxBreakdown) {
    drawSummaryRow(`Tax (${tax.rateLabel})`, formatMoneyMinor(tax.taxMinor, data.currency));
  }
  page.drawLine({ start: { x: summaryLabelX, y: y + 10 }, end: { x: pageW - margin, y: y + 10 }, thickness: 1, color: ruleColor });
  y -= 4;
  drawSummaryRow("Total", formatMoneyMinor(totals.grandTotalMinor, data.currency), true, true);

  // Payment details and notes.
  if (data.paymentDetails.trim()) {
    const payLines = wrapPainterLines(regularPainter, data.paymentDetails, 9, contentW);
    ensureSpace(24 + payLines.length * 13, false);
    y -= 8;
    drawText("PAYMENT DETAILS", margin, y, 8.5, true, muted);
    y -= 14;
    for (const pl of payLines) {
      if (pl) drawText(pl, margin, y, 9, false, ink);
      y -= 13;
    }
  }

  if (data.notes.trim()) {
    const noteLines = wrapPainterLines(regularPainter, data.notes, 9, contentW);
    ensureSpace(24 + noteLines.length * 13, false);
    y -= 8;
    drawText("NOTES", margin, y, 8.5, true, muted);
    y -= 14;
    for (const nl of noteLines) {
      if (nl) drawText(nl, margin, y, 9, false, muted);
      y -= 13;
    }
  }

  return doc.save();
}
