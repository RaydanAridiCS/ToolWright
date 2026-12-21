"use client";

import { useEffect, useRef } from "react";
import { Field, Select } from "@toolwright/ui";
import { CURRENCIES, currencySymbol, formatMoney, formatMoneyWhole, readCurrency, type CurrencyCode } from "@toolwright/core/currency";

const CURRENCY_KEY = "tw-currency";

/**
 * The currency of a money calculator. `place` puts a code into the tool's own shared state, so a link carries it.
 * A page opened without a link starts with the currency chosen last, in this tool or in another one. A link keeps the
 * currency it was made with, and opening one does not change what is remembered.
 */
export function useCurrency(inState: string, place: (code: CurrencyCode) => void): { currency: CurrencyCode; symbol: string; choose: (code: string) => void } {
  const placeRef = useRef(place);
  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).has("s")) return;
    try {
      const saved = window.localStorage.getItem(CURRENCY_KEY);
      if (saved !== null) placeRef.current(readCurrency(saved));
    } catch {
      // Storage is blocked: start with US dollars.
    }
  }, []);

  const currency = readCurrency(inState);
  return {
    currency,
    symbol: currencySymbol(currency),
    choose: (code) => {
      const next = readCurrency(code);
      place(next);
      try {
        window.localStorage.setItem(CURRENCY_KEY, next);
      } catch {
        // Storage is blocked: the choice holds for this page.
      }
    },
  };
}

/** An amount in large type. On a narrow screen the line breaks after a code such as "KWD", never inside the number. */
export function Money({ value, currency, whole = false }: { value: number; currency: string; whole?: boolean }) {
  const parts = (whole ? formatMoneyWhole : formatMoney)(value, currency).split("\u00A0");
  return (
    <>
      {parts.length > 1 ? `${parts[0]} ` : null}
      <span data-money className="inline-block">
        {parts.at(-1)}
      </span>
    </>
  );
}

export function CurrencyField({ currency, choose, className }: { currency: CurrencyCode; choose: (code: string) => void; className?: string }) {
  return (
    <Field label="Currency" hint="Changes the symbol and the decimals. Amounts are not converted." className={className}>
      {(id) => (
        <Select id={id} value={currency} onChange={(e) => choose(e.target.value)}>
          {CURRENCIES.map(({ code, name }) => (
            <option key={code} value={code}>
              {code} · {name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
