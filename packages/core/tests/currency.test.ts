import { describe, expect, it } from "vitest";
import { CURRENCIES, currencyDecimals, currencySymbol, formatMoney, formatMoneyWhole, readCurrency } from "../src/currency";

describe("currency", () => {
  it.each([
    ["USD", 2, "$", "$1,234.57", "$1,235"],
    ["EUR", 2, "€", "€1,234.57", "€1,235"],
    ["JPY", 0, "¥", "¥1,235", "¥1,235"],
    ["KWD", 3, "KWD", "KWD\u00A01,234.568", "KWD\u00A01,235"],
  ])("%s has %i decimals and the symbol %s", (code, decimals, symbol, exact, whole) => {
    expect(currencyDecimals(code)).toBe(decimals);
    expect(currencySymbol(code)).toBe(symbol);
    expect(formatMoney(1234.5678, code)).toBe(exact);
    expect(formatMoneyWhole(1234.5678, code)).toBe(whole);
  });

  it("keeps the sign in front, and US dollars when no currency is given", () => {
    expect(formatMoney(-5)).toBe("-$5.00");
    expect(formatMoney(-5, "EUR")).toBe("-€5.00");
  });

  it("knows every currency on the list, each once", () => {
    const codes = CURRENCIES.map(({ code }) => code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(Intl.supportedValuesOf("currency")).toContain(code);
  });

  it("takes anything unknown for US dollars", () => {
    expect(readCurrency("KWD")).toBe("KWD");
    for (const bad of ["kwd", "XXX", "", null, undefined, 3, {}, "__proto__"]) expect(readCurrency(bad)).toBe("USD");
  });
});
