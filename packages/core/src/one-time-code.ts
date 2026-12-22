/**
 * 2FA Code Generator: time-based one-time codes (RFC 6238, built on RFC 4226) with Web Crypto, setup keys in Base32
 * (RFC 4648) and otpauth:// links. The key stays in memory. No message of this file repeats any of it.
 */

export type OtpAlgorithm = "SHA-1" | "SHA-256" | "SHA-512";
export const OTP_ALGORITHMS: readonly OtpAlgorithm[] = ["SHA-1", "SHA-256", "SHA-512"];
export const OTP_LIMITS = { minDigits: 6, maxDigits: 8, minPeriod: 5, maxPeriod: 3600, keyBytes: 256, searchSeconds: 3600 } as const;

export interface OtpSettings {
  algorithm: OtpAlgorithm;
  digits: number;
  /** Seconds that one code is valid. */
  period: number;
}
export const OTP_DEFAULTS: Readonly<OtpSettings> = { algorithm: "SHA-1", digits: 6, period: 30 };

/* ----------------------------------------------------------------------------------------------- */
/* Setup keys                                                                                       */
/* ----------------------------------------------------------------------------------------------- */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function toBase32(bytes: Uint8Array): string {
  let out = "";
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(value >> bits) & 31];
    }
    value &= (1 << bits) - 1;
  }
  return bits ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}

export type ReadKey = { ok: true; bytes: Uint8Array; oddLength: boolean } | { ok: false; error: string };

const LOOKS_LIKE: Record<string, string> = { "0": "the letter O", "1": "the letter I or L", "8": "the letter B" };

/** Reads a setup key as services print it: in groups, in small letters, with or without = at the end. */
export function readKey(text: string): ReadKey {
  const clean = text.replace(/[\s\u00a0-]+/g, "").replace(/=+$/, "").toUpperCase();
  if (!clean) return { ok: false, error: "There is no setup key." };
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (let i = 0; i < clean.length; i++) {
    const at = ALPHABET.indexOf(clean[i] as string);
    if (at < 0) {
      const meant = LOOKS_LIKE[clean[i] as string];
      return { ok: false, error: `Character ${i + 1} does not occur in setup keys, which use the letters A to Z and the digits 2 to 7.${meant ? ` It may be ${meant}.` : ""}` };
    }
    value = (value << 5) | at;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 255);
    }
    value &= (1 << bits) - 1;
  }
  if (!out.length) return { ok: false, error: "The setup key is too short." };
  if (out.length > OTP_LIMITS.keyBytes) return { ok: false, error: "This is too long for a setup key." };
  // These lengths cannot come from whole bytes, so a character was lost or added.
  return { ok: true, bytes: Uint8Array.from(out), oddLength: [1, 3, 6].includes(clean.length % 8) };
}

/** "ABCD EFGH IJKL", for reading and typing. */
export const groupKey = (key: string): string => key.replace(/[\s=-]+/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");

export interface OtpSetup extends OtpSettings {
  /** The key as Base32, without spaces. */
  key: string;
  issuer: string;
  account: string;
}
export type ReadSetup = { ok: true; setup: OtpSetup; fromLink: boolean } | { ok: false; error: string };

const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** Reads a setup key, or the otpauth:// link that stands in the QR code of a service. */
export function readSetup(text: string): ReadSetup {
  const input = text.trim();
  const no = (error: string): ReadSetup => ({ ok: false, error });
  if (/^otpauth-migration:/i.test(input)) return no("This is the export of an authenticator app. It holds several accounts in a form that this page does not read.");
  const link = /^otpauth:\/\/([^/?#]*)\/?([^?#]*)\??([^#]*)/i.exec(input);
  if (!link) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) return no("This link does not start with otpauth://, so there is no setup key in it.");
    const key = readKey(input);
    return key.ok ? { ok: true, fromLink: false, setup: { ...OTP_DEFAULTS, key: input.replace(/[\s\u00a0=-]+/g, "").toUpperCase(), issuer: "", account: "" } } : key;
  }
  const [, type = "", path = "", query = ""] = link;
  if (type.toLowerCase() === "hotp") return no("This link is for codes that count up with each use. This page makes codes that depend on the time.");
  if (type.toLowerCase() !== "totp") return no("This otpauth:// link is of a kind that this page does not know.");
  const params = new URLSearchParams(query);
  const key = readKey(params.get("secret") ?? "");
  if (!key.ok) return no(params.get("secret") ? `The key in this link cannot be read. ${key.error}` : "There is no key in this link.");
  const algorithm = OTP_ALGORITHMS.find((name) => name.replace("-", "") === (params.get("algorithm") ?? "SHA1").toUpperCase().replace(/^HMAC|-/g, ""));
  if (!algorithm) return no("This link asks for a kind of code that this page does not know.");
  const whole = (name: string, or: number, min: number, max: number) => {
    const value = params.get(name);
    if (value === null || value === "") return or;
    return /^\d{1,5}$/.test(value) && Number(value) >= min && Number(value) <= max ? Number(value) : null;
  };
  const digits = whole("digits", OTP_DEFAULTS.digits, OTP_LIMITS.minDigits, OTP_LIMITS.maxDigits);
  if (digits === null) return no("This link asks for a number of digits other than 6, 7 or 8.");
  const period = whole("period", OTP_DEFAULTS.period, OTP_LIMITS.minPeriod, OTP_LIMITS.maxPeriod);
  if (period === null) return no(`This link has a period outside ${OTP_LIMITS.minPeriod} to ${OTP_LIMITS.maxPeriod} seconds.`);
  const label = decode(path);
  const colon = label.indexOf(":");
  return {
    ok: true,
    fromLink: true,
    setup: {
      algorithm,
      digits,
      period,
      key: (params.get("secret") as string).replace(/[\s\u00a0=-]+/g, "").toUpperCase(),
      issuer: params.get("issuer") || (colon >= 0 ? label.slice(0, colon).trim() : ""),
      account: (colon >= 0 ? label.slice(colon + 1) : label).trim(),
    },
  };
}

/** The link that goes into the QR code. */
export function otpauthLink({ key, issuer, account, algorithm, digits, period }: OtpSetup): string {
  // A colon separates the two names, so neither may hold one.
  const plain = (text: string) => encodeURIComponent(text.replaceAll(":", " ").trim());
  const label = [plain(issuer), plain(account || "test")].filter(Boolean).join(":");
  const params = [`secret=${key}`, ...(issuer.trim() ? [`issuer=${plain(issuer)}`] : []), `algorithm=${algorithm.replace("-", "")}`, `digits=${digits}`, `period=${period}`];
  return `otpauth://totp/${label}?${params.join("&")}`;
}

/** RFC 6238 asks for a key as long as the result of its hash. */
const KEY_BYTES: Record<OtpAlgorithm, number> = { "SHA-1": 20, "SHA-256": 32, "SHA-512": 64 };
export const newKey = (algorithm: OtpAlgorithm): string => toBase32(crypto.getRandomValues(new Uint8Array(KEY_BYTES[algorithm])));

/* ----------------------------------------------------------------------------------------------- */
/* Codes                                                                                            */
/* ----------------------------------------------------------------------------------------------- */

/** Makes the code of any period. It keeps the imported key, because a check asks for hundreds of codes. */
export type CodeMaker = (counter: number) => Promise<string>;

export async function codeMaker(key: Uint8Array, { algorithm, digits }: Pick<OtpSettings, "algorithm" | "digits">): Promise<CodeMaker> {
  const hmac = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: algorithm }, false, ["sign"]);
  return async (counter) => {
    const message = new DataView(new ArrayBuffer(8));
    message.setBigUint64(0, BigInt(counter));
    const mac = new DataView(await crypto.subtle.sign("HMAC", hmac, message.buffer));
    const offset = mac.getUint8(mac.byteLength - 1) & 15;
    return String((mac.getUint32(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
  };
}

export const counterAt = (now: number, period: number): number => Math.floor(now / 1000 / period);
export const secondsLeft = (now: number, period: number): number => period - (Math.floor(now / 1000) % period);

export type CheckedCode =
  | { kind: "now" }
  /**
   * The code belongs to another time. The clock that made it is off by a number of seconds between `from` and `to`,
   * compared with this device. Negative numbers mean that it is behind.
   */
  | { kind: "off"; periods: number; from: number; to: number }
  | { kind: "none" }
  | { kind: "length"; digits: number };

/** Looks for a code in the hour before and after now, the nearest time first. */
export async function checkCode(make: CodeMaker, typed: string, now: number, { digits, period }: Pick<OtpSettings, "digits" | "period">): Promise<CheckedCode> {
  const code = typed.replace(/[\s\u00a0-]+/g, "");
  if (!/^\d+$/.test(code) || code.length !== digits) return { kind: "length", digits };
  const current = counterAt(now, period);
  if ((await make(current)) === code) return { kind: "now" };
  const seconds = Math.floor(now / 1000);
  for (let step = 1; step <= Math.ceil(OTP_LIMITS.searchSeconds / period); step++) {
    for (const periods of [-step, step]) {
      const counter = current + periods;
      if (counter < 0 || (await make(counter)) !== code) continue;
      const from = counter * period - seconds;
      return { kind: "off", periods, from, to: from + period - 1 };
    }
  }
  return { kind: "none" };
}
