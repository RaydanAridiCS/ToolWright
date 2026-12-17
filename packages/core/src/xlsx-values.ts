/** Turns the numbers that Excel stores into the dates and numbers that a reader expects. */

/** What a number format does to a value, as far as it changes what the value means. */
export interface ValueFormat {
  /** Shows a day, a time of day, or a length of time such as 26:30. */
  date?: boolean;
  time?: boolean;
  elapsed?: boolean;
  /** "00000" shows 123 as 00123. */
  pad?: number;
}

/** The formats that Excel knows by number and does not write into the file. */
export function builtInFormat(id: number): ValueFormat | undefined {
  if (
    (id >= 14 && id <= 17) ||
    (id >= 27 && id <= 31) ||
    id === 36 ||
    (id >= 50 && id <= 54) ||
    id === 57 ||
    id === 58
  )
    return { date: true };
  if ((id >= 18 && id <= 21) || id === 45 || id === 47) return { time: true };
  if (id === 22 || (id >= 32 && id <= 35) || id === 55 || id === 56)
    return { date: true, time: true };
  return id === 46 ? { elapsed: true } : undefined;
}

/** What a format code such as "dd.mm.yyyy" or "[h]:mm" does to a number. */
export function readFormatCode(code: string): ValueFormat | undefined {
  const bare = code.replace(/"[^"]*"|\\.|[_*]./g, "").split(";")[0]!;
  if (/\[(?:h+|m+|s+)\]/i.test(bare)) return { elapsed: true };
  const plain = bare.replace(/\[[^\]]*\]/g, "").trim();
  if (/general/i.test(plain)) return undefined;
  if (/^0{2,}$/.test(plain)) return { pad: plain.length };
  const halves = /am\/pm|a\/p/i.test(plain);
  const letters = plain.toLowerCase().replace(/am\/pm|a\/p/g, "");
  const time = halves || /[hs]/.test(letters);
  // "m" is a month, unless hours or seconds stand next to it.
  const date = /[yd]/.test(letters) || (!time && letters.includes("m"));
  return date || time
    ? { ...(date ? { date } : {}), ...(time ? { time } : {}) }
    : undefined;
}

export type DateStyle =
  "iso" | "dmy-slash" | "mdy-slash" | "dmy-dot" | "serial";

const two = (n: number) => String(n).padStart(2, "0");
const clock = (seconds: number) =>
  `${two(Math.floor(seconds / 3600))}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`;

function writeDay(y: string, m: string, d: string, style: DateStyle): string {
  if (style === "dmy-slash") return `${d}/${m}/${y}`;
  if (style === "mdy-slash") return `${m}/${d}/${y}`;
  if (style === "dmy-dot") return `${d}.${m}.${y}`;
  return `${y}-${m}-${d}`;
}

/**
 * Turns Excel's day number into a date. The usual system starts in 1900 and contains a 29 February 1900 that never was;
 * older Mac files start in 1904. Returns null for a number that is no date, and when the number itself is wanted.
 */
export function formatSerial(
  raw: string,
  format: ValueFormat,
  from1904: boolean,
  style: DateStyle,
): string | null {
  const serial = Number(raw);
  if (
    style === "serial" ||
    !Number.isFinite(serial) ||
    serial < 0 ||
    serial >= 2_958_466
  )
    return null;
  const total = Math.round(serial * 86_400);
  if (format.elapsed) return clock(total);
  const time = clock(total % 86_400);
  if (!format.date) return time;
  const days = Math.floor(total / 86_400);
  let date: string;
  if (!from1904 && days === 0) return format.time ? time : null;
  if (!from1904 && days === 60) date = writeDay("1900", "02", "29", style);
  else {
    const start = from1904
      ? Date.UTC(1904, 0, 1)
      : Date.UTC(1899, 11, days < 60 ? 31 : 30);
    const at = new Date(start + days * 86_400_000);
    date = writeDay(
      String(at.getUTCFullYear()),
      two(at.getUTCMonth() + 1),
      two(at.getUTCDate()),
      style,
    );
  }
  return format.time ? `${date} ${time}` : date;
}

/** Some programs save dates as text in ISO form, such as 2026-12-17T14:30:00. */
export function formatIsoDate(raw: string, style: DateStyle): string {
  const m =
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2})(:\d{2})?(?:\.\d+)?Z?)?$/.exec(
      raw,
    );
  if (!m) return raw;
  return (
    writeDay(m[1]!, m[2]!, m[3]!, style) +
    (m[4] ? ` ${m[4]}${m[5] ?? ":00"}` : "")
  );
}

/** Writes 1.5E+3 as 1500 without touching a digit. */
export function expandExponent(raw: string): string {
  const m = /^(-?)(\d+)(?:\.(\d*))?e([+-]?\d+)$/i.exec(raw);
  if (!m) return raw;
  const power = Number(m[4]);
  if (Math.abs(power) > 40) return raw;
  const digits = m[2]! + (m[3] ?? "");
  const point = m[2]!.length + power;
  const padded =
    point <= 0 ? "0".repeat(1 - point) + digits : digits.padEnd(point, "0");
  const place = Math.max(point, 1);
  const whole = padded.slice(0, place).replace(/^0+(?=\d)/, "");
  const rest = padded.slice(place).replace(/0+$/, "");
  return `${m[1]}${whole}${rest ? `.${rest}` : ""}`;
}

/**
 * A number as Excel shows it without a format: whole numbers with every stored digit, and fractions with 15 digits, so
 * that 0.1 + 0.2 is 0.3 and not 0.30000000000000004.
 */
export function formatNumber(raw: string): string {
  const full = expandExponent(raw);
  if (!full.includes(".") || /e/i.test(full)) return full;
  const digits = full.replace(/^-?0*\.?0*/, "").replace(".", "").length;
  const short =
    digits > 15
      ? expandExponent(String(Number(Number(full).toPrecision(15))))
      : full;
  return short.includes(".") && !/e/i.test(short)
    ? short.replace(/0+$/, "").replace(/\.$/, "")
    : short;
}
