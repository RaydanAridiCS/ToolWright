/** Currencies that the money calculators can show. Only the symbol and the decimals differ: nothing is converted. */
export const CURRENCIES = [
  { code: "USD", name: "US dollar" },
  { code: "EUR", name: "Euro" },
  { code: "GBP", name: "British pound" },
  { code: "CHF", name: "Swiss franc" },
  { code: "JPY", name: "Japanese yen" },
  { code: "AED", name: "UAE dirham" },
  { code: "AUD", name: "Australian dollar" },
  { code: "BHD", name: "Bahraini dinar" },
  { code: "BRL", name: "Brazilian real" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "CZK", name: "Czech koruna" },
  { code: "DKK", name: "Danish krone" },
  { code: "EGP", name: "Egyptian pound" },
  { code: "HKD", name: "Hong Kong dollar" },
  { code: "ILS", name: "Israeli shekel" },
  { code: "INR", name: "Indian rupee" },
  { code: "JOD", name: "Jordanian dinar" },
  { code: "KRW", name: "South Korean won" },
  { code: "KWD", name: "Kuwaiti dinar" },
  { code: "MAD", name: "Moroccan dirham" },
  { code: "MXN", name: "Mexican peso" },
  { code: "NOK", name: "Norwegian krone" },
  { code: "NZD", name: "New Zealand dollar" },
  { code: "OMR", name: "Omani rial" },
  { code: "PHP", name: "Philippine peso" },
  { code: "PLN", name: "Polish zloty" },
  { code: "QAR", name: "Qatari riyal" },
  { code: "SAR", name: "Saudi riyal" },
  { code: "SEK", name: "Swedish krona" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "THB", name: "Thai baht" },
  { code: "TND", name: "Tunisian dinar" },
  { code: "TRY", name: "Turkish lira" },
  { code: "ZAR", name: "South African rand" },
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number]["code"];
export const CURRENCY_CODES = CURRENCIES.map(({ code }) => code) as [CurrencyCode, ...CurrencyCode[]];
export const DEFAULT_CURRENCY: CurrencyCode = "USD";

/** A code from a link or from storage is untrusted, so anything unknown counts as US dollars. */
export function readCurrency(value: unknown): CurrencyCode {
  return CURRENCY_CODES.find((code) => code === value) ?? DEFAULT_CURRENCY;
}

const formatters = new Map<string, Intl.NumberFormat>();
/** Making a formatter is slow and a schedule can have 1,500 rows, so each one is made once. */
function format(currency: string, whole = false): Intl.NumberFormat {
  const key = `${currency}${whole ? " whole" : ""}`;
  let made = formatters.get(key);
  if (!made) {
    made = new Intl.NumberFormat("en-US", { style: "currency", currency, ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}) });
    formatters.set(key, made);
  }
  return made;
}

/** How many decimals its amounts have: 2 for most, 0 for the yen, 3 for the Kuwaiti dinar. */
export function currencyDecimals(currency: string): number {
  return format(currency).resolvedOptions().maximumFractionDigits ?? 2;
}

/** "$", "€", "CA$", or the code where there is no symbol, such as "KWD". */
export function currencySymbol(currency: string): string {
  return format(currency).formatToParts(0).find(({ type }) => type === "currency")?.value ?? currency;
}

export function formatMoney(value: number, currency: string = DEFAULT_CURRENCY): string {
  return format(currency).format(value);
}

/** Rounded to a whole amount, for an estimate where the small change would only look exact. */
export function formatMoneyWhole(value: number, currency: string = DEFAULT_CURRENCY): string {
  return format(currency, true).format(Math.round(value));
}
