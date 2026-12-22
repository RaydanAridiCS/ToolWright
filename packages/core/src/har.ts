/**
 * HAR files (a recording of browser traffic, as JSON): reading and listing them, and taking the secrets out.
 * Pure TypeScript: no React, no DOM, no network.
 *
 * Cleaning works in two steps. First every text in the file is searched for cookies, authorization headers, tokens in
 * addresses, and keys in bodies. Then each value that was found is replaced everywhere, also where nothing names it: a
 * session cookie that a script repeats in a body goes too. The same value gets the same number, so that a support team
 * still sees which requests belong together.
 */
import { generateCurl } from "./fetch-to-curl";
import { SECRET_PARAM, findKnownKeys } from "./hide-private-data";

export const HAR_LIMITS = { entries: 100_000, bodyShown: 200_000 } as const;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const isObject = (value: unknown): value is JsonObject => value !== null && typeof value === "object" && !Array.isArray(value);
const objectOf = (value: Json | undefined): JsonObject => (isObject(value) ? value : {});
const listOf = (value: Json | undefined): JsonObject[] => (Array.isArray(value) ? value.filter(isObject) : []);
const textOf = (value: Json | undefined): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const numberOf = (value: Json | undefined): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

export interface Har {
  root: JsonObject;
  entries: JsonObject[];
  /** How far the file moves its lines in, or nothing when it is written without line breaks. The cleaned file does the same. */
  indent: string;
}

/** Reads a HAR file. Throws an error with a message for the reader when it is not one. */
export function parseHar(text: string): Har {
  let root: Json;
  try {
    root = JSON.parse(text.replace(/^\ufeff/, "")) as Json;
  } catch {
    throw new Error(/^\s*\{/.test(text) ? "This file stops or breaks in the middle. Export the HAR file again." : "This is not a HAR file.");
  }
  const log = isObject(root) ? root.log : undefined;
  if (!isObject(root) || !isObject(log) || !Array.isArray(log.entries)) throw new Error("This is not a HAR file: it has no list of requests.");
  if (log.entries.length > HAR_LIMITS.entries) throw new Error(`This file has ${log.entries.length.toLocaleString("en-US")} requests. This page works with up to ${HAR_LIMITS.entries.toLocaleString("en-US")}.`);
  if (!log.entries.every(isObject)) throw new Error("This HAR file is damaged: some of its requests cannot be read.");
  return { root, entries: log.entries as JsonObject[], indent: /^\ufeff?\s*\{\r?\n([ \t]{1,10})"/.exec(text)?.[1] ?? "" };
}

/** What a program that opens HAR files needs and does not find, such as "entries[2].request.url". At most 20. */
export function harProblems({ root, entries }: Har): string[] {
  const missing: string[] = [];
  const need = (holder: Json | undefined, at: string, fields: Record<string, "text" | "number" | "list" | "object">) => {
    for (const [name, kind] of Object.entries(fields)) {
      const value = isObject(holder) ? holder[name] : undefined;
      const fits = kind === "text" ? typeof value === "string" : kind === "number" ? typeof value === "number" : kind === "list" ? Array.isArray(value) : isObject(value);
      if (!fits && missing.length < 20) missing.push(`${at}${name}`);
    }
  };
  need(root.log, "log.", { version: "text", creator: "object", entries: "list" });
  entries.forEach((entry, i) => {
    const at = `entries[${i}].`;
    need(entry, at, { startedDateTime: "text", time: "number", request: "object", response: "object", timings: "object" });
    need(entry.request, `${at}request.`, { method: "text", url: "text", httpVersion: "text", cookies: "list", headers: "list", queryString: "list" });
    need(entry.response, `${at}response.`, { status: "number", statusText: "text", httpVersion: "text", cookies: "list", headers: "list", content: "object", redirectURL: "text" });
  });
  return missing;
}

/* ----------------------------------------------------------------------------------------------- */
/* The list                                                                                         */
/* ----------------------------------------------------------------------------------------------- */

export type HarType = "page" | "data" | "script" | "style" | "image" | "font" | "media" | "socket" | "other";

export interface HarRow {
  /** Place in the file, from 0. */
  index: number;
  method: string;
  url: string;
  host: string;
  /** The address without scheme and host. */
  path: string;
  /** 0 when there was no answer. */
  status: number;
  type: HarType;
  /** Bytes of the body. Null when the file does not say. */
  size: number | null;
  /** Milliseconds. Null when the file does not say. */
  time: number | null;
}

export function splitUrl(url: string): { host: string; path: string } {
  const match = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#@]*@)?([^/?#]*)(.*)$/is.exec(url);
  return match ? { host: (match[1] as string).toLowerCase(), path: match[2] || "/" } : { host: "", path: url };
}

const mimeOf = (entry: JsonObject) => (textOf(objectOf(objectOf(entry.response).content).mimeType).split(";")[0] as string).trim().toLowerCase();

function typeOf(entry: JsonObject): HarType {
  const url = textOf(objectOf(entry.request).url);
  if (/^wss?:/i.test(url)) return "socket";
  const mime = mimeOf(entry);
  if (/^(?:text\/html|application\/xhtml)/.test(mime)) return "page";
  if (/javascript|ecmascript/.test(mime)) return "script";
  if (mime === "text/css") return "style";
  if (mime.startsWith("image/")) return "image";
  if (/^font\/|font-|opentype/.test(mime)) return "font";
  if (/^(?:audio|video)\//.test(mime)) return "media";
  if (/json|xml|graphql|^text\/(?:plain|csv|event-stream)|x-www-form-urlencoded|protobuf|grpc/.test(mime)) return "data";
  return "other";
}

export function harRow(entry: JsonObject, index: number): HarRow {
  const request = objectOf(entry.request);
  const response = objectOf(entry.response);
  const url = textOf(request.url);
  const size = numberOf(objectOf(response.content).size);
  const time = numberOf(entry.time);
  return { index, method: textOf(request.method) || "GET", url, ...splitUrl(url), status: numberOf(response.status) ?? 0, type: typeOf(entry), size: size !== null && size >= 0 ? size : null, time: time !== null && time >= 0 ? time : null };
}

export interface HarQuery {
  search: string;
  type: HarType | "all";
  /** "failed" is no answer, or a status of 400 and up. */
  status: "all" | "ok" | "redirect" | "failed";
  host: string;
  sort: { by: "index" | "status" | "size" | "time"; down: boolean };
}

/** Numbers of the rows that fit, in the order asked for. Rows without a value come last either way. */
export function queryHar(rows: readonly HarRow[], { search, type, status, host, sort }: HarQuery): number[] {
  const wanted = search.trim().toLowerCase();
  const fits = (row: HarRow) => {
    if (type !== "all" && row.type !== type) return false;
    if (host && row.host !== host) return false;
    if (status === "ok" && !(row.status >= 100 && row.status < 300)) return false;
    if (status === "redirect" && !(row.status >= 300 && row.status < 400)) return false;
    if (status === "failed" && !(row.status === 0 || row.status >= 400)) return false;
    return !wanted || row.url.toLowerCase().includes(wanted) || row.method.toLowerCase() === wanted || String(row.status) === wanted;
  };
  const found = rows.filter(fits);
  const { by, down } = sort;
  found.sort((a, b) => {
    const x = a[by];
    const y = b[by];
    if (x === null || y === null) return x === y ? a.index - b.index : x === null ? 1 : -1;
    return (down ? y - x : x - y) || a.index - b.index;
  });
  return found.map(({ index }) => index);
}

/* ----------------------------------------------------------------------------------------------- */
/* One request                                                                                      */
/* ----------------------------------------------------------------------------------------------- */

export interface HarPair {
  name: string;
  value: string;
}
export interface HarBody {
  mime: string;
  /** The text, cut at `HAR_LIMITS.bodyShown`. Null when there is none, or when it is not text. */
  text: string | null;
  /** Characters of the whole text. */
  length: number;
  /** Why there is no text. */
  missing: "none" | "binary" | null;
}
export interface HarDetails {
  row: HarRow;
  started: string;
  version: string;
  statusText: string;
  requestHeaders: HarPair[];
  responseHeaders: HarPair[];
  query: HarPair[];
  sent: HarBody;
  received: HarBody;
  /** The phases of the request in milliseconds, in their order. Phases that did not take place are left out. */
  timings: { name: string; ms: number }[];
  curl: string;
}

const isTextMime = (mime: string) => !/^(?:image\/(?!svg)|audio\/|video\/|font\/)|octet-stream|zip|pdf|wasm|woff|protobuf|grpc/i.test(mime);
const pairsOf = (value: Json | undefined): HarPair[] => listOf(value).map((item) => ({ name: textOf(item.name), value: textOf(item.value) }));

/** The text behind Base64, or null when it is not UTF-8 text. */
function fromBase64(text: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(text.replace(/\s+/g, "")), (ch) => ch.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}
function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

function bodyOf(holder: JsonObject): HarBody {
  const mime = textOf(holder.mimeType);
  let text = typeof holder.text === "string" ? holder.text : "";
  if (!text && Array.isArray(holder.params) && holder.params.length) text = pairsOf(holder.params).map(({ name, value }) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join("&");
  if (!text) return { mime, text: null, length: 0, missing: "none" };
  const plain = holder.encoding === "base64" ? (isTextMime(mime) ? fromBase64(text) : null) : text;
  if (plain === null) return { mime, text: null, length: 0, missing: "binary" };
  return { mime, text: plain.slice(0, HAR_LIMITS.bodyShown), length: plain.length, missing: null };
}

const PHASES = ["blocked", "dns", "connect", "ssl", "send", "wait", "receive"];

export function harDetails(entry: JsonObject, index: number): HarDetails {
  const request = objectOf(entry.request);
  const response = objectOf(entry.response);
  const timings = objectOf(entry.timings);
  const row = harRow(entry, index);
  const requestHeaders = pairsOf(request.headers);
  const sent = bodyOf(objectOf(request.postData));
  // curl works these out itself, and names with a colon belong to HTTP/2 and are not headers.
  const headers = requestHeaders.filter(({ name }) => !/^(?::|content-length$|host$)/i.test(name));
  const whole = objectOf(request.postData);
  const body = typeof whole.text === "string" && whole.text ? whole.text : (sent.text ?? "");
  return {
    row,
    started: textOf(entry.startedDateTime),
    version: textOf(request.httpVersion),
    statusText: textOf(response.statusText),
    requestHeaders,
    responseHeaders: pairsOf(response.headers),
    query: pairsOf(request.queryString),
    sent,
    received: bodyOf(objectOf(response.content)),
    timings: PHASES.flatMap((name) => {
      const ms = numberOf(timings[name]);
      return ms !== null && ms >= 0 ? [{ name, ms }] : [];
    }),
    curl: generateCurl({ url: row.url, method: row.method.toUpperCase(), headers, body: body ? { kind: "text", value: body } : undefined, followRedirects: false, warnings: [] }),
  };
}

/* ----------------------------------------------------------------------------------------------- */
/* What is secret                                                                                   */
/* ----------------------------------------------------------------------------------------------- */

export type SecretKind = "cookie" | "header" | "address" | "body";
export interface FoundSecret {
  /** Kind and name together, to choose what stays. */
  key: string;
  kind: SecretKind;
  name: string;
  /** Places in which it stands. */
  places: number;
  /** Different values. */
  values: number;
  /** The first request with it, from 0. -1 when it stands outside the requests. */
  first: number;
}

/** A piece of a text that holds a secret. */
interface Span {
  start: number;
  end: number;
  key: string;
  value: string;
  /** The piece that goes when secrets are removed and not masked: name, value and separator. Null for bodies. */
  whole: [start: number, end: number] | null;
}

const HEADER_NAME = /authorization$|(?:^|[-_])auth(?:$|[-_])|token|secret|session|signature|api[-_]?key|access[-_]?key|passw|credential|csrf|xsrf|jwt/i;
const HARMLESS_HEADER = /^(?:access-control-|sec-|www-|proxy-authenticate)/i;
const SCHEME = /^(?:Basic|Bearer|Digest|Negotiate|NTLM|Token|ApiKey|Key|DPoP|Hawk|OAuth|GoogleLogin|AWS4-HMAC-SHA256)\s+/i;
/** Names in a body. Shorter than the list for addresses, because "code" and "key" are everyday words in JSON. */
const BODY_NAME = /token|secret|passw|credential|session_?-?id|api[-_]?key|access[-_]?key|private[-_]?key|^(?:jwt|otp|pwd|sid|auth|authorization|cookie)$/i;
/** token_type, passwordPolicy, sessionIdLength: about a secret, and not one. */
const ABOUT_SECRET = /(?:type|types|expiry|expires|expires_?(?:in|at|on)|expiration|count|length|limit|policy|name|url|uri|endpoint|label|placeholder|hint|required|enabled|valid)$/i;
/** The start of a pair in JSON, also in JSON that is itself a text in JSON, where every quote has backslashes. */
const JSON_NAME = /(?<!\\)(\\{0,15})"([^"\\]{1,80})\1"\s{0,8}:\s{0,8}(?:(\1")|(\d{4,20})(?=[\s,}\]]))/g;

/** Where the JSON text that starts at `from` ends. `depth` is the number of backslashes before its own quotes. */
function endOfJsonText(text: string, from: number, depth: number): number {
  for (let quote = text.indexOf('"', from); quote >= 0; quote = text.indexOf('"', quote + 1)) {
    let slashes = 0;
    while (quote - slashes > from && text[quote - slashes - 1] === "\\") slashes++;
    if (slashes % (2 * (depth + 1)) === depth) return quote - depth;
  }
  return -1;
}

/**
 * Fit to be looked for in the whole file. Everyday words, addresses and host names are not: a cookie that remembers
 * "https://example.com/" must not take that address out of every request.
 */
function isDistinct(value: string): boolean {
  if (value.length < 8 || /\s/.test(value)) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) || /^(?:[a-z0-9-]{1,63}\.){1,6}[a-z]{2,12}$/.test(value) || /^HTTP\/\d/i.test(value)) return false;
  return /\d/.test(value) ? /\p{L}/u.test(value) || value.length >= 16 : value.length >= 12 && /[^\p{L}]/u.test(value) && !/^[A-Za-z]+(?:[/_-][A-Za-z]+)*$/.test(value);
}

/** The secrets of one address: a password before the host, and parameters whose name or value gives them away. */
function addressSpans(url: string, from = 0): Span[] {
  const spans: Span[] = [];
  const login = /^[a-z][a-z0-9+.-]*:\/\/([^\s/?#@]*):([^\s/?#@]+)@/i.exec(url);
  if (login) {
    const end = login[0].length - 1;
    const start = end - (login[2] as string).length;
    spans.push({ start: from + start, end: from + end, key: "address:password", value: login[2] as string, whole: [from + end - (login[2] as string).length - (login[1] as string).length - 1, from + end + 1] });
  }
  for (const pair of url.matchAll(/([?#&;])([^=?#&;]{1,100})=([^?#&;]*)/g)) {
    const [text, , name, value] = pair as unknown as [string, string, string, string];
    if (!value || !(SECRET_PARAM.test(name) || findKnownKeys(value).some((key) => key.value.length >= value.length * 0.8))) continue;
    if (ABOUT_SECRET.test(name)) continue;
    const start = from + pair.index + 1;
    const end = from + pair.index + text.length;
    spans.push({ start: end - value.length, end, key: `address:${name}`, value, whole: [start, end + (/[&;]/.test(url[pair.index + text.length] ?? "") ? 1 : 0)] });
  }
  return spans;
}

/** Secrets that stand anywhere in a text: addresses with tokens, named values in JSON and forms, and known key formats. */
function textSpans(text: string, kind: "body" | "address", light: boolean): Span[] {
  const spans: Span[] = [];
  const add = (start: number, value: string, name: string) => {
    if (value) spans.push({ start, end: start + value.length, key: `${kind}:${name}`, value, whole: null });
  };
  if (text.includes("://")) for (const match of text.matchAll(/(?<![A-Za-z0-9])[a-z][a-z0-9+.-]{1,20}:\/\/[^\s<>"'`\\]{3,8000}/gi)) spans.push(...addressSpans(match[0], match.index).map((span) => ({ ...span, whole: null })));
  if (!light) {
    const named = (name: string, value: string, start: number) => {
      if (value.length < 4 || !BODY_NAME.test(name) || ABOUT_SECRET.test(name) || /^(?:bearer|basic|true|false|null|undefined)$/i.test(value)) return;
      add(start, value, name);
    };
    for (const match of text.matchAll(JSON_NAME)) {
      const [whole, slashes, name, quote, digits] = match as unknown as [string, string, string, string | undefined, string | undefined];
      if (!BODY_NAME.test(name)) continue;
      const start = match.index + whole.length - (digits?.length ?? 0);
      const end = quote ? endOfJsonText(text, start, slashes.length) : match.index + whole.length;
      if (end > start) named(name, text.slice(start, end), start);
    }
    // A form with parts: the value stands below an empty line.
    for (const match of text.matchAll(/\bname="([^"\r\n]{1,100})"[^\r\n]{0,300}\r?\n(?:[^\r\n]{1,300}\r?\n){0,5}\r?\n([^\r\n]{1,8000})\r?\n--/g)) {
      const [whole, name, value] = match as unknown as [string, string, string];
      named(name, value, match.index + whole.lastIndexOf(value));
    }
    for (const match of text.matchAll(/<([\w.:-]{1,80})>([^<>]{1,8000})<\/\1>/g)) named(match[1] as string, match[2] as string, match.index + (match[1] as string).length + 2);
    for (const match of text.matchAll(/<(?:input|meta)\b[^<>]{0,9000}>/gi)) {
      const name = /\sname\s?=\s?["']([^"']{1,100})["']/i.exec(match[0])?.[1];
      const value = /\s(?:value|content)\s?=\s?["']([^"']+)["']/i.exec(match[0]);
      if (name && value) named(name, value[1] as string, match.index + value.index + value[0].length - 1 - (value[1] as string).length);
    }
    if (/^[^\s=&]{1,100}=[^\s]*$/.test(text)) {
      for (const pair of text.matchAll(/(?:^|&)([^=&]{1,100})=([^&]+)/g)) {
        const [whole, name, value] = pair as unknown as [string, string, string];
        if (SECRET_PARAM.test(name) && !ABOUT_SECRET.test(name)) add(pair.index + whole.length - value.length, value, name);
      }
    }
  }
  for (const key of findKnownKeys(text)) add(key.index, key.value, "key or token");
  return tidySpans(spans);
}

/** In order, and without overlaps: the longer one stays. */
function tidySpans(spans: Span[]): Span[] {
  if (spans.length < 2) return spans;
  const kept: Span[] = [];
  for (const span of spans.sort((a, b) => a.start - b.start || b.end - a.end)) {
    const last = kept[kept.length - 1];
    if (!last || span.start >= last.end) kept.push(span);
    else if (span.end - span.start > last.end - last.start) kept[kept.length - 1] = span;
  }
  return kept;
}

/** Finds any of many values in one pass over a text, by the hash of their first 8 characters. */
class ValueFinder {
  private readonly byStart = new Map<string, { value: string; id: string }[]>();
  private readonly marks = new Uint8Array(1 << 16);
  private static readonly WINDOW = 8;
  private static readonly TOP = 31 ** 7 % 2 ** 32;
  size = 0;

  add(value: string, id: string) {
    if (value.length < ValueFinder.WINDOW) return;
    const start = value.slice(0, ValueFinder.WINDOW);
    const list = this.byStart.get(start) ?? [];
    if (list.some((item) => item.value === value)) return;
    list.push({ value, id });
    list.sort((a, b) => b.value.length - a.value.length);
    this.byStart.set(start, list);
    let hash = 0;
    for (let i = 0; i < ValueFinder.WINDOW; i++) hash = (Math.imul(hash, 31) + start.charCodeAt(i)) | 0;
    this.marks[(hash ^ (hash >>> 16)) & 0xffff] = 1;
    this.size++;
  }

  find(text: string): { start: number; end: number; id: string }[] {
    const found: { start: number; end: number; id: string }[] = [];
    if (!this.size || text.length < ValueFinder.WINDOW) return found;
    let hash = 0;
    let free = 0;
    for (let i = 0; i < text.length; i++) {
      if (i >= ValueFinder.WINDOW) hash = (hash - Math.imul(text.charCodeAt(i - ValueFinder.WINDOW), ValueFinder.TOP)) | 0;
      hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
      const start = i - ValueFinder.WINDOW + 1;
      if (start < free || this.marks[(hash ^ (hash >>> 16)) & 0xffff] === 0) continue;
      const match = this.byStart.get(text.slice(start, i + 1))?.find(({ value }) => text.startsWith(value, start));
      if (!match) continue;
      free = start + match.value.length;
      found.push({ start, end: free, id: match.id });
    }
    return found;
  }
}

/** The ways in which a value is written in other places: in an address, in JSON, or read out of an address. */
function spellings(value: string): string[] {
  const forms = new Set([value, encodeURIComponent(value.replace(/\p{Surrogate}/gu, "\ufffd")), JSON.stringify(value).slice(1, -1), value.replace(/\//g, "\\/")]);
  try {
    forms.add(decodeURIComponent(value.replace(/\+/g, " ")));
    forms.add(decodeURIComponent(value));
  } catch {
    // Not written the way of an address.
  }
  return [...forms];
}

export interface CleanOptions {
  /** Mask puts a number in the place of a value. Remove takes the header, cookie or parameter out; bodies are masked. */
  mode: "mask" | "remove";
  /** Keys of what stays as it is. */
  keep: readonly string[];
  /** Hosts whose requests are left out. */
  dropHosts: readonly string[];
  /** Takes the text of all bodies out. */
  dropBodies: boolean;
}
export interface CleanedHar {
  text: string;
  requests: number;
  dropped: number;
  /** Places in which something was replaced or removed. */
  changes: number;
  /** Values that were looked for in the new file, and how many of them are still there. */
  checked: number;
  left: number;
}

export class HarCleaner {
  private readonly spans = new Map<JsonObject, Map<string, Span[]>>();
  /** Cookies, parameters and form fields that hold a secret, to be taken out as a whole. */
  private readonly items = new Map<JsonObject, string>();
  private readonly numbers = new Map<string, number>();
  private readonly secrets = new Map<string, FoundSecret & { seen: Set<string> }>();
  private readonly encoded = new Map<JsonObject, string>();

  constructor(private readonly har: Har) {
    har.entries.forEach((entry, i) => this.scanEntry(entry, i));
    const { entries: _, ...log } = objectOf(har.root.log);
    this.scanRest(log, -1);
    // `log` is a copy, but what is nested in it is not. The texts of the log itself hold versions and comments.
    this.scanRest({ ...har.root, log: null }, -1);
  }

  private note(holder: JsonObject, field: string, spans: Span[], entry: number) {
    if (!spans.length) return;
    let fields = this.spans.get(holder);
    if (!fields) this.spans.set(holder, (fields = new Map()));
    fields.set(field, spans);
    for (const { key, value } of spans) {
      const id = key.toLowerCase();
      let secret = this.secrets.get(id);
      if (!secret) {
        const [kind, ...name] = key.split(":");
        this.secrets.set(id, (secret = { key: id, kind: kind as SecretKind, name: name.join(":"), places: 0, values: 0, first: entry, seen: new Set() }));
      }
      secret.places++;
      secret.seen.add(value);
      if (!this.numbers.has(value)) this.numbers.set(value, this.numbers.size + 1);
    }
  }

  private scanEntry(entry: JsonObject, i: number) {
    const done = new Set<JsonObject>();
    const pair = (item: JsonObject, kind: SecretKind, secret: (name: string) => boolean) => {
      done.add(item);
      const name = textOf(item.name);
      const value = item.value;
      if (typeof value !== "string" || !value) return;
      if (!secret(name)) return this.scanText(item, "value", i, "address");
      this.note(item, "value", [{ start: 0, end: value.length, key: `${kind}:${name}`, value, whole: [0, value.length] }], i);
      this.items.set(item, `${kind}:${name}`.toLowerCase());
    };
    for (const message of [objectOf(entry.request), objectOf(entry.response)]) {
      for (const cookie of listOf(message.cookies)) pair(cookie, "cookie", () => true);
      for (const parameter of listOf(message.queryString)) pair(parameter, "address", (name) => SECRET_PARAM.test(name) && !ABOUT_SECRET.test(name));
      for (const header of listOf(message.headers)) {
        done.add(header);
        this.scanHeader(header, i);
      }
      for (const field of listOf(objectOf(message.postData).params)) pair(field, "body", (name) => SECRET_PARAM.test(name) && !ABOUT_SECRET.test(name));
    }
    this.scanRest(entry, i, done);
  }

  private scanHeader(header: JsonObject, i: number) {
    const name = textOf(header.name);
    const value = header.value;
    if (typeof value !== "string" || !value) return;
    const lower = name.toLowerCase();
    if (lower === "cookie" || lower === "set-cookie") {
      const spans: Span[] = [];
      // Several Set-Cookie headers can stand in one value, a line for each. Only the first pair of a line is the cookie.
      const pattern = lower === "cookie" ? /(?:^|;)\s*([^=;\s]+)=([^;]*)/g : /(?:^|\n)\s*([^=;\s]+)=([^;\n]*)[^\n]*/g;
      for (const match of value.matchAll(pattern)) {
        const [text, cookie, secret] = match as unknown as [string, string, string];
        if (!secret) continue;
        const start = match.index + text.indexOf("=") + 1;
        spans.push({ start, end: start + secret.length, key: `cookie:${cookie}`, value: secret, whole: [match.index, match.index + text.length] });
      }
      return this.note(header, "value", spans, i);
    }
    if (HEADER_NAME.test(name) && !HARMLESS_HEADER.test(name)) {
      const scheme = SCHEME.exec(value)?.[0].length ?? 0;
      const secret = value.slice(scheme);
      const spans: Span[] = [{ start: scheme, end: value.length, key: `header:${lower}`, value: secret, whole: [0, value.length] }];
      this.note(header, "value", spans, i);
      // The password inside Basic is a secret of its own, wherever else it stands.
      const login = /^basic\s/i.test(value) ? fromBase64(secret) : null;
      const password = login?.slice(login.indexOf(":") + 1);
      if (password && login?.includes(":") && !this.numbers.has(password)) this.numbers.set(password, this.numbers.size + 1);
      return;
    }
    this.scanText(header, "value", i, "address");
  }

  private scanText(holder: JsonObject, field: string, i: number, kind: "body" | "address", light = false) {
    let text = holder[field];
    if (typeof text !== "string" || text.length < 6) return;
    if (field === "text" && holder.encoding === "base64") {
      const plain = isTextMime(textOf(holder.mimeType)) ? fromBase64(text) : null;
      if (plain === null) return;
      this.encoded.set(holder, plain);
      text = plain;
    }
    this.note(holder, field, /^(?:[a-z][a-z0-9+.-]*:\/\/|\/)\S+$/i.test(text) ? tidySpans([...addressSpans(text), ...textSpans(text, kind, true)]) : textSpans(text, kind, light), i);
  }

  private scanRest(node: Json, i: number, done?: ReadonlySet<JsonObject>) {
    if (Array.isArray(node)) return node.forEach((item) => this.scanRest(item, i, done));
    if (!isObject(node) || done?.has(node)) return;
    const mime = textOf(node.mimeType);
    const binary = field(node, "text") && node.encoding === "base64" && !isTextMime(mime);
    for (const [name, value] of Object.entries(node)) {
      if (typeof value === "string") {
        // Scripts and styles are long and hold names such as "token" everywhere: only known key formats count there.
        if (!(name === "text" && binary)) this.scanText(node, name, i, name === "text" || name === "data" ? "body" : "address", name === "text" && /javascript|css|font/i.test(mime));
      } else this.scanRest(value, i, done);
    }
  }

  /** What was found, by kind, the most frequent first. */
  found(): FoundSecret[] {
    const order: SecretKind[] = ["cookie", "header", "address", "body"];
    return [...this.secrets.values()].map(({ seen, ...secret }) => ({ ...secret, values: seen.size })).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.places - a.places || (a.name < b.name ? -1 : 1));
  }

  clean({ mode, keep, dropHosts, dropBodies }: CleanOptions): CleanedHar {
    const kept = new Set(keep);
    const hosts = new Set(dropHosts);
    const stays = new Set<string>();
    for (const { key, seen } of this.secrets.values()) if (kept.has(key)) for (const value of seen) stays.add(value);
    const finder = new ValueFinder();
    const hidden = new Set<string>();
    for (const [value, number] of this.numbers) {
      if (stays.has(value) || !isDistinct(value)) continue;
      hidden.add(value);
      for (const form of spellings(value)) if (isDistinct(form)) finder.add(form, `HIDDEN_${number}`);
    }

    let changes = 0;
    const rewrite = (text: string, spans: readonly Span[]): string => {
      const own = spans.filter(({ key }) => !kept.has(key.toLowerCase()));
      const cuts = own.map((span) => (mode === "remove" && span.whole ? { start: span.whole[0], end: span.whole[1], put: "" } : { start: span.start, end: span.end, put: `HIDDEN_${this.numbers.get(span.value)}` }));
      for (const { start, end, id } of finder.find(text)) if (!cuts.some((cut) => start < cut.end && end > cut.start)) cuts.push({ start, end, put: id });
      if (!cuts.length) return text;
      changes += cuts.length;
      cuts.sort((a, b) => a.start - b.start);
      let out = "";
      let at = 0;
      for (const cut of cuts) {
        if (cut.start < at) continue;
        out += text.slice(at, cut.start) + cut.put;
        at = cut.end;
      }
      out += text.slice(at);
      if (mode === "mask" || !own.some(({ whole }) => whole)) return out;
      // What stood between the parts that are gone.
      return out.replace(/^[;\s]+/, "").replace(/([?#])[&;]+/g, "$1").replace(/[?&#;\s]+$/, "").replace(/\?(?=#)/g, "");
    };

    const copy = (node: Json): Json => {
      if (typeof node === "string") return rewrite(node, []);
      if (Array.isArray(node)) {
        return node.flatMap((item): Json[] => {
          const secret = isObject(item) ? this.items.get(item) : undefined;
          if (mode === "remove" && secret && !kept.has(secret)) {
            changes++;
            return [];
          }
          const next = copy(item);
          // A header of which nothing is left.
          if (mode === "remove" && isObject(item) && isObject(next) && this.spans.has(item) && item.value !== "" && next.value === "") return [];
          return [next];
        });
      }
      if (!isObject(node)) return node;
      const fields = this.spans.get(node);
      const out: JsonObject = {};
      for (const [name, value] of Object.entries(node)) {
        const field = finder.find(name).length ? rewrite(name, []) : name;
        let next: Json;
        if (typeof value !== "string") next = copy(value);
        else if (name === "text" && this.encoded.has(node)) {
          const plain = this.encoded.get(node) as string;
          const text = rewrite(plain, fields?.get(name) ?? []);
          next = text === plain ? value : toBase64(text);
        } else if (name === "text" && node.encoding === "base64") next = value;
        else next = rewrite(value, fields?.get(name) ?? []);
        // Keeps "__proto__" a name like any other.
        Object.defineProperty(out, field, { value: next, enumerable: true, configurable: true, writable: true });
      }
      return out;
    };

    const entries: Json[] = [];
    for (const entry of this.har.entries) {
      if (hosts.size && hosts.has(splitUrl(textOf(objectOf(entry.request).url)).host)) continue;
      entries.push(copy(dropBodies ? withoutBodies(entry) : entry));
    }
    const log = objectOf(this.har.root.log);
    const root = Object.fromEntries(Object.entries(this.har.root).map(([name, value]) => [name, name === "log" ? Object.fromEntries(Object.entries(log).map(([key, item]) => [key, key === "entries" ? entries : copy(item)])) : copy(value)])) as JsonObject;
    const text = JSON.stringify(root, null, this.har.indent);

    // Proof by searching: the text of the new file, and the bodies that are written in Base64.
    const left = new Set(finder.find(text).map(({ id }) => id));
    for (const entry of entries as JsonObject[]) {
      const content = objectOf(objectOf(entry.response).content);
      if (content.encoding === "base64" && isTextMime(textOf(content.mimeType))) for (const { id } of finder.find(fromBase64(textOf(content.text)) ?? "")) left.add(id);
    }
    return { text, requests: entries.length, dropped: this.har.entries.length - entries.length, changes, checked: hidden.size, left: left.size };
  }
}

const field = (node: JsonObject, name: string) => typeof node[name] === "string";

/** A copy of a request without the text of its bodies. Sizes and types stay. */
function withoutBodies(entry: JsonObject): JsonObject {
  const request = objectOf(entry.request);
  const response = objectOf(entry.response);
  const out: JsonObject = { ...entry };
  if (isObject(request.postData)) {
    const { mimeType } = request.postData;
    out.request = { ...request, postData: { mimeType: mimeType ?? "", text: "" } };
  }
  if (isObject(response.content)) {
    const { text: _, encoding: __, ...content } = response.content;
    out.response = { ...response, content };
  }
  if (Array.isArray(entry._webSocketMessages)) out._webSocketMessages = [];
  return out;
}
