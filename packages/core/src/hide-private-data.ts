/**
 * Hide Private Data Before AI: finds personal data and keys in a text by their pattern, puts numbered placeholders in
 * their place, and puts the real values back into the answer. It finds patterns, not meaning: names are found only when
 * the visitor types them.
 *
 * Key formats, from the providers' own documentation (all read 2026-12-17):
 * - AWS access key IDs start with AKIA or ASIA:
 *   https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_identifiers.html
 * - GitHub tokens start with ghp_, github_pat_, gho_, ghu_, ghs_ or ghr_; ghs_ tokens may hold a JWT:
 *   https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-authentication-to-github
 * - Google API keys, example AIzaSyDaGmWKa4JsXZ-HjGw7ISLn_3namBGewQe: https://docs.cloud.google.com/docs/authentication/api-keys
 * - Stripe secret and restricted keys (sk_live_, sk_test_, rk_live_) and webhook secrets (whsec_):
 *   https://docs.stripe.com/keys and https://docs.stripe.com/webhooks
 * - Slack tokens start with xoxb-, xoxp-, xwfp-, xapp- or xoxe: https://docs.slack.dev/authentication/tokens
 * - GitLab tokens start with glpat-, gloas-, gldt-, glrt-, glrtr- or glcbt-: https://docs.gitlab.com/security/tokens/
 * - Claude API keys start with sk-ant-: https://platform.claude.com/docs/en/manage-claude/admin-api
 * - Azure Storage connection strings hold AccountKey=:
 *   https://learn.microsoft.com/en-us/azure/storage/common/storage-configure-connection-string
 * - Private key blocks: RFC 7468, https://www.rfc-editor.org/rfc/rfc7468. JWTs: RFC 7519, three base64url parts, the
 *   first a JSON object, so it starts with "eyJ".
 */

export type PrivateKind = "email" | "phone" | "card" | "iban" | "ip" | "link" | "key" | "password" | "name" | "company" | "other";

export const PRIVATE_KINDS: Record<PrivateKind, { tag: string; name: string }> = {
  email: { tag: "EMAIL", name: "Email address" },
  phone: { tag: "PHONE", name: "Phone number" },
  card: { tag: "CARD", name: "Card number" },
  iban: { tag: "IBAN", name: "Bank account (IBAN)" },
  ip: { tag: "IP", name: "IP address" },
  link: { tag: "LINK", name: "Link with a token or password" },
  key: { tag: "KEY", name: "Key or token" },
  password: { tag: "PASSWORD", name: "Password" },
  name: { tag: "NAME", name: "Name" },
  company: { tag: "COMPANY", name: "Company" },
  other: { tag: "PRIVATE", name: "Other" },
};

export type WordKind = Extract<PrivateKind, "name" | "company" | "other">;

export interface PrivateWord {
  text: string;
  kind: WordKind;
}

export interface PrivateMatch {
  index: number;
  length: number;
  kind: PrivateKind;
  value: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Checks

/** The check digit of a card number (Luhn). Takes digits only. */
export function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (i % 2 === 1) n = n > 4 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return digits.length > 0 && sum % 10 === 0;
}

/** The two check digits of an IBAN (ISO 7064, modulo 97). Takes it without spaces. */
export function passesIbanCheck(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  let rest = 0;
  for (const c of iban.slice(4) + iban.slice(0, 4)) {
    const n = c >= "A" ? c.charCodeAt(0) - 55 : c.charCodeAt(0) - 48;
    rest = (rest * (n > 9 ? 100 : 10) + n) % 97;
  }
  return rest === 1;
}

function isIpv6(text: string): boolean {
  if (!/\d/.test(text) || text === "::1") return false;
  const halves = text.split("::");
  if (halves.length > 2) return false;
  const groups = halves.flatMap((half) => (half ? half.split(":") : []));
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return false;
  return halves.length === 2 ? groups.length >= 2 && groups.length <= 7 : groups.length === 8;
}

// ---------------------------------------------------------------------------------------------------------------
// Patterns. Every one starts at a boundary and has a limit on its length, so a huge text stays quick.

const EMAIL = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.){1,8}\p{L}{2,24}(?![\p{L}\p{N}])/gu;

const PRIVATE_KEY_BLOCK = /-----BEGIN ([A-Z0-9 ]{0,30}PRIVATE KEY(?: BLOCK)?)-----(?:[\s\S]{0,20000}?-----END \1-----|(?:\s{0,4}[A-Za-z0-9+/=]{20,100}){0,400})/g;
const KEYS: RegExp[] = [
  /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{2,}(?:\.[A-Za-z0-9_-]*){1,3}/g,
  /(?<![A-Za-z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9])(?:gh[pousr]_|github_pat_)[A-Za-z0-9_.-]{20,}/g,
  /(?<![A-Za-z0-9])AIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/g,
  /(?<![A-Za-z0-9])(?:[sr]k_(?:live|test)_|whsec_)[A-Za-z0-9]{10,}/g,
  /(?<![A-Za-z0-9])(?:xox[bpe]|xwfp|xapp|xoxe\.xox[bp]|xoxe\.xapp)-[A-Za-z0-9-]{10,}/g,
  /(?<![A-Za-z0-9])gl(?:pat|oas|dt|rt|rtr|cbt)-[A-Za-z0-9_.-]{15,}/g,
  /(?<![A-Za-z0-9])sk-ant-[A-Za-z0-9_-]{10,}/g,
];
/** "password: …", "api_key=…", "Authorization: Bearer …". Only the value after the label is hidden. */
const LABELLED =
  /(?<![\p{L}\p{N}])(?:bearer\s|(?<label>pass(?:code|phrase|wort)|pwd|kennwort|mot de passe|contraseña|[\w-]{0,40}(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)|AccountKey)["'`*]{0,3}\s?(?:[:=]|=>|\bis\b)\s?(?:bearer\s)?)["'`*]{0,3}(?<value>[^\s"'`<>]{6,400})/giu;
/** No provider's format: a long word that mixes small letters, capitals and digits is a key more often than not. */
const RANDOM_WORD = /(?<![\p{L}\p{N}_/+=.-])[A-Za-z0-9_-]{32,400}(?![\p{L}\p{N}_/+=-])/gu;

const URL_LIKE = /(?<![A-Za-z0-9])[a-z][a-z0-9+.-]{1,20}:\/\/[^\s<>"'`]{3,4000}/gi;
/** Names of parameters in an address whose value gives access. */
export const SECRET_PARAM = /token|secret|signature|passw|credential|session|api[-_]?key|access[-_]?key|^(?:key|sig|auth|code|sid|jwt|otp|pwd|pin|invite)$/i;

const IPV4 = /(?<![\d.]|\bv|\bversion )(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d]|\.\d)/gi;
const IPV6 = /(?<![\p{L}\p{N}:.])[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?![\p{L}\p{N}]|:[0-9a-f:])/giu;

const IBAN_START = /(?<![\p{L}\p{N}])[A-Z]{2}\d{2}(?:[ \u00A0]?[A-Z0-9]){11,30}/gu;
const DIGIT_RUN = /(?<![\p{L}\p{N}.,])\d{1,19}(?:[ \u00A0-]\d{1,19}){0,40}(?![\p{L}\p{N}])/gu;

const SEP = " \\u00A0\\u202F./-";
const PHONES: RegExp[] = [
  // International: +44 (0)20 7946 0958, 0049 30 123456
  new RegExp(`(?<![\\p{L}\\p{N}+])(?:\\+|00(?=[1-9]))\\(?\\d{1,15}(?:[()${SEP}]{1,3}\\d{1,12}){0,7}(?![\\p{L}\\p{N}])`, "gu"),
  // North America: (212) 555-0123, 212-555-0123
  new RegExp(`(?<![\\p{L}\\p{N}(.-])(?:1[${SEP}])?(?:\\([2-9]\\d{2}\\) ?|[2-9]\\d{2}[${SEP}])[2-9]\\d{2}[ .-]\\d{4}(?![\\p{L}\\p{N}]|-\\d)`, "gu"),
  // With a leading zero: 06 12 34 56 78, 020 7946 0958, 0612345678
  new RegExp(`(?<![\\p{L}\\p{N}.,:/-])\\(?0[1-9]\\d{0,10}(?:[()${SEP}]{1,2}\\d{2,10}){0,4}(?![\\p{L}\\p{N}]|[.,:/-]\\d)`, "gu"),
];
/** "Tel: 70 123 456": with a label in front, a short number counts too. */
const LABELLED_PHONE = new RegExp(`(?<![\\p{L}\\p{N}])(?:tel(?:ephone|efon)?|phone|mobile|mob|cell|fax|whatsapp|hotline)(?: (?:no|number|nr))?[.:]{0,2} ?(?<value>\\+?\\(?\\d{1,15}(?:[()${SEP}]{1,3}\\d{1,12}){0,7})(?![\\p{L}\\p{N}])`, "giu");
/** 17.12.2026, 2026-12-17, 01/02/2026 10:30: a date is not a phone number. */
const DATE_START = /^\(?(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})(?!\d)/;

const digitsOf = (text: string) => text.replace(/\D/g, "");
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
/** A sentence's punctuation is not part of the link or the secret before it. A "!" at the end of a password may be. */
const trimEnd = (text: string, marks = /[.,;:!?'"*]+$/) => {
  let out = text.replace(marks, "");
  while (/[)\]}]$/.test(out) && !/[([{]/.test(out)) out = out.slice(0, -1).replace(marks, "");
  return out;
};

/** True for a link that gives access by itself: a token or a password in it, or a long random part in the path. */
export function linkHoldsSecret(url: string): boolean {
  if (/^[a-z][a-z0-9+.-]*:\/\/[^\s/?#@]*:[^\s/?#@]+@/i.test(url)) return true;
  if (!/^https?:/i.test(url)) return false;
  const rest = url.replace(/^https?:\/\/[^/?#]*/i, "");
  const path = rest.split(/[?#]/, 1)[0]!;
  for (const pair of rest.slice(path.length).split(/[?#&;]/)) {
    const at = pair.indexOf("=");
    if (at > 0 && pair.length - at > 6 && SECRET_PARAM.test(pair.slice(0, at))) return true;
  }
  return path.split(/[/_-]/).some((part) => part.length >= 16 && /\d/.test(part) && /[A-Za-z]/.test(part) && /^[A-Za-z0-9]+$/.test(part));
}

/** Languages written without spaces between words, where a name can stand against any other letter. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** Private key blocks and the key formats of the providers named above. */
export function findKnownKeys(text: string): { index: number; value: string }[] {
  const found = Array.from(text.matchAll(PRIVATE_KEY_BLOCK), (m) => ({ index: m.index, value: m[0].trimEnd() }));
  for (const pattern of KEYS) for (const m of text.matchAll(pattern)) found.push({ index: m.index, value: m[0].replace(/[.-]+$/, "") });
  return found;
}

export function findPrivateData(text: string, words: readonly PrivateWord[] = []): PrivateMatch[] {
  const found: (PrivateMatch & { rank: number })[] = [];
  const add = (index: number, value: string, kind: PrivateKind, rank = 0) => {
    if (value) found.push({ index, length: value.length, kind, value, rank });
  };

  for (const w of words) {
    const word = w.text.trim();
    if (word.length < 2) continue;
    const body = word.split(/\s+/).map(escapeRegExp).join("\\s+");
    const [before, after] = NO_SPACES.test(word) ? ["", ""] : ["(?<![\\p{L}\\p{N}_])", "(?![\\p{L}\\p{N}_])"];
    for (const m of text.matchAll(new RegExp(before + body + after, "giu"))) add(m.index, m[0], w.kind);
  }

  for (const { index, value } of findKnownKeys(text)) add(index, value, "key");
  for (const m of text.matchAll(URL_LIKE)) {
    const url = trimEnd(m[0]);
    if (linkHoldsSecret(url)) add(m.index, url, "link");
  }
  for (const m of text.matchAll(LABELLED)) {
    const value = trimEnd(m.groups!.value!, /[.,;:]+$/);
    // "Password: required" is a sentence, not a password.
    if (value.length < 6 || !/[\d\W_]/.test(value) || /^[\p{L}]+[-/][\p{L}]+$/u.test(value) || /^[[({<]/.test(value)) continue;
    add(m.index + m[0].lastIndexOf(m.groups!.value!), value, /pass|pwd|kennwort|contraseña/i.test(m.groups!.label ?? "") ? "password" : "key", 1);
  }
  for (const m of text.matchAll(RANDOM_WORD)) if (/[a-z]/.test(m[0]) && /[A-Z]/.test(m[0]) && /\d/.test(m[0])) add(m.index, m[0], "key", 2);

  for (const m of text.matchAll(EMAIL)) add(m.index, m[0], "email");
  for (const m of text.matchAll(IBAN_START)) {
    // The match can run on into the next word, so the longest part with the right check digits counts.
    for (let end = m[0].length; end >= 15; end--) {
      if (/[A-Z0-9]/.test(m[0][end] ?? "") || /[ \u00A0]/.test(m[0][end - 1]!)) continue;
      const value = m[0].slice(0, end);
      if (passesIbanCheck(value.replace(/[ \u00A0]/g, ""))) {
        add(m.index, value, "iban");
        break;
      }
    }
  }
  for (const m of text.matchAll(DIGIT_RUN)) if (m[0].length >= 13) addCards(m[0], m.index, (index, value) => add(index, value, "card"));
  for (const m of text.matchAll(IPV4)) if (!/^(?:127\.0\.0\.1|0\.0\.0\.0|255\.)/.test(m[0])) add(m.index, m[0], "ip");
  for (const m of text.matchAll(IPV6)) {
    const value = m[0].replace(/(?<!:):$/, ""); // "2001:db8::1: refused"
    if (isIpv6(value)) add(m.index, value, "ip");
  }

  const addPhone = (index: number, raw: string, least: number) => {
    const value = raw.replace(/[^\d)]+$/, "");
    const digits = digitsOf(value).length;
    if (digits < least || digits > 15 || DATE_START.test(value)) return;
    add(index, value, "phone", 1);
  };
  for (const [i, pattern] of PHONES.entries()) for (const m of text.matchAll(pattern)) if (i < 2 || digitsOf(m[0]).length <= 11) addPhone(m.index, m[0], i === 2 ? 9 : 8);
  for (const m of text.matchAll(LABELLED_PHONE)) addPhone(m.index + m[0].lastIndexOf(m.groups!.value!), m.groups!.value!, 6);

  // Where two overlap, the longer one covers more; of two equal ones, the more certain one.
  found.sort((a, b) => b.length - a.length || a.rank - b.rank || a.index - b.index);
  const taken = new Taken();
  const kept: PrivateMatch[] = [];
  for (const { rank: _, ...match } of found) if (taken.add(match.index, match.index + match.length)) kept.push(match);
  return kept.sort((a, b) => a.index - b.index);
}

/** Card numbers inside a run of digit groups, such as "order 12 4111 1111 1111 1111 exp 12". */
function addCards(run: string, at: number, add: (index: number, value: string) => void): void {
  const groups = Array.from(run.matchAll(/\d+/g), (m) => ({ start: m.index, end: m.index + m[0].length, digits: m[0] }));
  for (let i = 0; i < groups.length; i++) {
    if (!/[2-6]/.test(groups[i]!.digits[0]!)) continue;
    let digits = "";
    let best = -1;
    for (let j = i; j < groups.length && digits.length < 19; j++) {
      digits += groups[j]!.digits;
      if (digits.length >= 13 && digits.length <= 19 && !/^(\d)\1+$/.test(digits) && passesLuhn(digits)) best = j;
    }
    if (best >= 0) {
      add(at + groups[i]!.start, run.slice(groups[i]!.start, groups[best]!.end));
      i = best;
    }
  }
}

/** Ranges already used, kept sorted so that a text with many matches stays quick. */
class Taken {
  private readonly starts: number[] = [];
  private readonly ends: number[] = [];
  add(start: number, end: number): boolean {
    let lo = 0;
    let hi = this.starts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.starts[mid]! < start) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && this.ends[lo - 1]! > start) return false;
    if (lo < this.starts.length && this.starts[lo]! < end) return false;
    this.starts.splice(lo, 0, start);
    this.ends.splice(lo, 0, end);
    return true;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Placeholders

/** Which placeholder stands for which value: "ann@example.com" → "[EMAIL_1]". */
export type PlaceholderMap = ReadonlyMap<string, string>;

const TAGS = Object.values(PRIVATE_KINDS).map((k) => k.tag).join("|");

/**
 * Gives every value a numbered placeholder, the same value always the same one. Values in `known` keep theirs, so an
 * earlier answer can still be restored. A number the text already uses, as in a literal "[EMAIL_1]", is not given out.
 */
export function assignPlaceholders(matches: readonly PrivateMatch[], text: string, known: PlaceholderMap = new Map()): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set(known.values());
  for (const m of text.matchAll(new RegExp(`(${TAGS})[ _-]?(\\d{1,6})`, "gi"))) used.add(`[${m[1]!.toUpperCase()}_${Number(m[2])}]`);
  const next = new Map<string, number>();
  for (const { value, kind } of matches) {
    if (out.has(value)) continue;
    const before = known.get(value);
    if (before) {
      out.set(value, before);
      continue;
    }
    const { tag } = PRIVATE_KINDS[kind];
    let n = next.get(tag) ?? 1;
    while (used.has(`[${tag}_${n}]`)) n++;
    next.set(tag, n + 1);
    out.set(value, `[${tag}_${n}]`);
  }
  return out;
}

export interface HiddenText {
  text: string;
  /** Where the placeholders are in the new text. */
  marks: { index: number; length: number; value: string; kind: PrivateKind }[];
}

/** Puts the placeholders in. Values in `keep` stay as they are. */
export function hidePrivateData(text: string, matches: readonly PrivateMatch[], placeholders: PlaceholderMap, keep: ReadonlySet<string> = new Set()): HiddenText {
  const parts: string[] = [];
  const marks: HiddenText["marks"] = [];
  let at = 0;
  let length = 0;
  for (const m of matches) {
    const placeholder = placeholders.get(m.value);
    if (!placeholder || keep.has(m.value)) continue;
    const between = text.slice(at, m.index);
    marks.push({ index: length + between.length, length: placeholder.length, value: m.value, kind: m.kind });
    parts.push(between, placeholder);
    length += between.length + placeholder.length;
    at = m.index + m.length;
  }
  parts.push(text.slice(at));
  return { text: parts.join(""), marks };
}

export interface RestoredText {
  text: string;
  /** How many placeholders were replaced by their value. */
  restored: number;
  /** Placeholders in the answer that stand for nothing in the list, as they are written there. */
  unknown: string[];
  /** Placeholders in the list that the answer does not use. */
  missing: string[];
}

/**
 * The forms an AI tool turns "[EMAIL_1]" into: other brackets, small letters, a space or a hyphen, an escaped underscore,
 * or no brackets. Without brackets the underscore is needed, so "phone 1" in a sentence stays what it is.
 */
const INNER = `(${TAGS})(?:\\\\?[_-]|[ \\u00A0])?(\\d{1,6})`;
const PLACEHOLDER = new RegExp(
  [
    `\\\\?\\[ ?${INNER} ?\\\\?\\]`,
    `\\{\\{? ?${INNER} ?\\}\\}?`,
    `<<? ?${INNER} ?>>?`,
    `&lt; ?${INNER} ?&gt;`,
    `\\(\\(? ?${INNER} ?\\)\\)?`,
    `[［【「〔] ?${INNER} ?[］】」〕]`,
    `(?<![\\p{L}\\p{N}_])(${TAGS})\\\\?_(\\d{1,6})(?![\\p{L}\\p{N}_])`,
  ].join("|"),
  "giu",
);

/** Puts the real values back. `pairs` is the map from value to placeholder that the text went out with. */
export function restorePrivateData(answer: string, pairs: PlaceholderMap): RestoredText {
  const values = new Map(Array.from(pairs, ([value, placeholder]) => [placeholder, value]));
  const seen = new Set<string>();
  const unknown = new Set<string>();
  let restored = 0;
  const text = answer.replace(PLACEHOLDER, (written: string, ...groups: unknown[]) => {
    const parts = groups.slice(0, -2).filter((g): g is string => typeof g === "string");
    const placeholder = `[${parts[0]!.toUpperCase()}_${Number(parts[1])}]`;
    const value = values.get(placeholder);
    if (value === undefined) {
      unknown.add(written);
      return written;
    }
    seen.add(placeholder);
    restored++;
    return value;
  });
  return { text, restored, unknown: [...unknown], missing: [...values.keys()].filter((p) => !seen.has(p)) };
}
