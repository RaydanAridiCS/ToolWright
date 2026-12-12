import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  buildInvoicePdf,
  calculateInvoiceTotals,
  createDefaultInvoice,
  formatMoneyMinor,
  parseAmountToMinor,
  parseInvoiceJson,
  serializeInvoiceJson,
  type InvoiceData,
} from "../src/invoice-generator";

describe("invoice-generator integer minor-unit arithmetic", () => {
  it("computes hand-checked totals with mixed tax rates and a percentage discount without float drift", () => {
    // Line 1: 3 × 33.33 = 99.99 @ 20% tax
    // Line 2: 2.5 × 40.00 = 100.00 @ 5% tax
    // Line 3: 1 × 50.01 = 50.01 @ 0% tax
    // Subtotal = 250.00 (25000 minor)
    // Discount 10% = 25.00 (2500 minor) -> taxable subtotal = 225.00
    // Proportional discount shares:
    //   0% bucket (5001): round(5001 * 2500 / 25000) = 500 -> taxable 4501 -> tax 0
    //   5% bucket (10000): round(10000 * 2500 / 25000) = 1000 -> taxable 9000 -> tax 450 (4.50)
    //   20% bucket (9999): round(9999 * 2500 / 25000) = 1000 -> taxable 8999 -> tax 1800 (18.00)
    // Total tax = 2250 (22.50), Grand total = 22500 + 2250 = 24750 (247.50)
    const invoice: InvoiceData = {
      ...createDefaultInvoice(),
      items: [
        { id: "1", description: "Consulting", quantity: "3", unitPrice: "33.33", taxRate: "20" },
        { id: "2", description: "Books", quantity: "2.5", unitPrice: "40.00", taxRate: "5" },
        { id: "3", description: "Exempt pass-through", quantity: "1", unitPrice: "50.01", taxRate: "0" },
      ],
      discount: { mode: "percent", value: "10" },
    };

    const totals = calculateInvoiceTotals(invoice);
    expect(totals.subtotalMinor).toBe(25_000);
    expect(totals.discountMinor).toBe(2_500);
    expect(totals.taxableSubtotalMinor).toBe(22_500);
    expect(totals.taxBreakdown).toEqual([
      { rateBps: 500, rateLabel: "5%", taxableMinor: 9_000, taxMinor: 450 },
      { rateBps: 2000, rateLabel: "20%", taxableMinor: 8_999, taxMinor: 1_800 },
    ]);
    expect(totals.totalTaxMinor).toBe(2_250);
    expect(totals.grandTotalMinor).toBe(24_750);
  });

  it("handles classic binary floating-point traps (0.10 + 0.20 = 0.30, 19.99 × 3 = 59.97) and fixed discounts", () => {
    const invoice: InvoiceData = {
      ...createDefaultInvoice(),
      items: [
        { id: "1", description: "A", quantity: "1", unitPrice: "0.10", taxRate: "0" },
        { id: "2", description: "B", quantity: "1", unitPrice: "0.20", taxRate: "0" },
        { id: "3", description: "C", quantity: "3", unitPrice: "19.99", taxRate: "7.5" },
      ],
      discount: { mode: "fixed", value: "5.00" },
    };
    const totals = calculateInvoiceTotals(invoice);
    expect(totals.lines[0]!.lineNetMinor).toBe(10);
    expect(totals.lines[1]!.lineNetMinor).toBe(20);
    expect(totals.lines[2]!.lineNetMinor).toBe(5_997);
    expect(totals.subtotalMinor).toBe(6_027);
    expect(totals.discountMinor).toBe(500);
    expect(totals.taxableSubtotalMinor).toBe(5_527);
    expect(parseAmountToMinor("0.10", 2) + parseAmountToMinor("0.20", 2)).toBe(30);
  });

  it("caps fixed discounts at the subtotal and formats prefix, suffix and zero-decimal currencies", () => {
    const invoice: InvoiceData = {
      ...createDefaultInvoice(),
      currency: { symbol: "€", position: "suffix", decimals: 2 },
      items: [{ id: "1", description: "Small item", quantity: "1", unitPrice: "10.00", taxRate: "0" }],
      discount: { mode: "fixed", value: "99.00" },
    };
    const totals = calculateInvoiceTotals(invoice);
    expect(totals.discountMinor).toBe(1_000);
    expect(totals.grandTotalMinor).toBe(0);
    expect(formatMoneyMinor(123_456, { symbol: "€", position: "suffix", decimals: 2 })).toBe("1,234.56 €");
    expect(formatMoneyMinor(15_000, { symbol: "¥", position: "prefix", decimals: 0 })).toBe("¥15,000");
  });
});

describe("invoice JSON export / import", () => {
  it("round-trips invoice data cleanly and rejects empty, invalid or oversized JSON", () => {
    const original = createDefaultInvoice("2026-12-12");
    original.invoiceNumber = "INV-9001";
    original.currency = { symbol: "£", position: "prefix", decimals: 2 };
    const json = serializeInvoiceJson(original);
    const restored = parseInvoiceJson(json);
    expect(restored).toEqual(original);

    expect(() => parseInvoiceJson("")).toThrow(/empty/i);
    expect(() => parseInvoiceJson("{not json")).toThrow(/Invalid JSON/i);
    expect(() => parseInvoiceJson("123")).toThrow(/must be an object/i);
    expect(() => parseInvoiceJson("x".repeat(2 * 1024 * 1024 + 10))).toThrow(/limit/i);
  });
});

describe("buildInvoicePdf", () => {
  it("builds a valid A4 or Letter PDF with selectable metadata and paginates long item lists", async () => {
    const single = createDefaultInvoice("2026-12-12");
    single.pageSize = "Letter";
    const bytes = await buildInvoicePdf(single);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Invoice INV-2026-001");
    expect(doc.getPage(0).getWidth()).toBeCloseTo(612, 1);
    expect(doc.getPage(0).getHeight()).toBeCloseTo(792, 1);

    // 40 line items should cleanly paginate to 2+ pages on A4.
    const multi: InvoiceData = {
      ...createDefaultInvoice("2026-12-12"),
      pageSize: "A4",
      items: Array.from({ length: 40 }, (_, i) => ({
        id: `row-${i}`,
        description: `Deliverable package number ${i + 1} with detailed scope`,
        quantity: "1",
        unitPrice: "100.00",
        taxRate: "10",
      })),
    };
    const multiBytes = await buildInvoicePdf(multi);
    const multiDoc = await PDFDocument.load(multiBytes);
    expect(multiDoc.getPageCount()).toBeGreaterThanOrEqual(2);
  });

  it("refuses text the PDF fonts cannot print with a readable message before download", async () => {
    const invoice = createDefaultInvoice("2026-12-12");
    invoice.seller.name = "فاتورة شركة"; // Arabic without font support yet (task 031)
    await expect(buildInvoicePdf(invoice)).rejects.toThrow(/cannot print|cannot be printed/i);
  });
});
