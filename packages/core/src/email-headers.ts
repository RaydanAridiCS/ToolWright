/**
 * Reads the headers of an email: the route, the results of SPF, DKIM and DMARC as the receiving server wrote them, and
 * the addresses that can differ. Nothing is looked up and no signature is verified. Result names follow RFC 8601.
 */
import { registered } from "./link-signs";

/** Far more than the headers of any email. */
export const MAX_EMAIL_HEADER_CHARS = 1_000_000;
const MAX_HEADERS = 2_000;
const MAX_STEPS = 100;

export interface EmailHeader {
  name: string;
  /** Unfolded, as it stands in the mail. */
  value: string;
  /** With encoded words turned into text. */
  decoded: string;
}

export interface MailAddress {
  name: string;
  address: string;
  domain: string;
}

export interface RouteStep {
  /** The server that wrote this line. */
  by?: string;
  /** The name the other side gave for itself. */
  from?: string;
  /** The name that belongs to its address, where the server looked it up. */
  reverse?: string;
  ip?: string;
  /** Milliseconds since 1970. Missing when there is no readable time. */
  time?: number;
  /** The date as it is written. */
  date: string;
  /** Seconds since the step before. A negative number means that the clocks disagree. */
  delay?: number;
  problem?: string;
  /** Written by the server at the top or by others of the same domain, so a sender cannot have made it up. */
  reliable: boolean;
}

export interface CheckResult {
  method: "SPF" | "DKIM" | "DMARC";
  /** "pass", "fail", … in lower case, or "not recorded". */
  result: string;
  domain?: string;
  /** One sentence. */
  meaning: string;
}

export interface AddressCheck {
  id: "reply-to" | "return-path" | "signed";
  label: string;
  value: string;
  relation: "same" | "other" | "none";
  /** What it means compared with the From line. */
  note: string;
}

export interface EmailReport {
  headers: EmailHeader[];
  subject?: string;
  to?: string;
  /** The date the sender's program wrote. */
  date?: string;
  from: MailAddress[];
  /** Oldest step first. */
  steps: RouteStep[];
  /** The server whose lines are taken as reliable. */
  ownServer?: string;
  /** The step in which the mail arrived from outside, as an index into `steps`. */
  handover?: number;
  checks: CheckResult[];
  /** Who wrote the results, or undefined when there are none. */
  checkedBy?: string;
  /** The results stand below the reliable part, so the sender may have written them. */
  checksClaimed: boolean;
  /** Servers whose results were left out. */
  otherResults: string[];
  addresses: AddressCheck[];
  /** What was wrong with the paste and how it was read. */
  repairs: string[];
}

// ---------------------------------------------------------------------------------------------------------------
// Lines to headers

const NAME = /^([A-Za-z][A-Za-z0-9_.-]{0,76})[ \t]*:(?!\/\/)/;
const KNOWN = /^(?:received|from|to|cc|subject|date|message-id|return-path|reply-to|delivered-to|sender|mime-version|authentication-results|received-spf|dkim-signature|arc-[a-z-]+|x-[a-z0-9-]+)$/i;

interface Block {
  headers: { name: string; value: string }[];
  /** Lines before the first header. */
  skipped: number;
  /** Lines that should have been indented. */
  joined: number;
}

function readBlock(lines: string[]): Block {
  const block: Block = { headers: [], skipped: 0, joined: 0 };
  let parts: string[] = [];
  const close = () => {
    const last = block.headers.at(-1);
    if (last) last.value = parts.join(" ").replace(/\s+/g, " ").trim();
  };
  for (const line of lines) {
    const last = block.headers.at(-1);
    const folded = /^[ \t]/.test(line);
    const m = folded ? null : NAME.exec(line);
    // The list of signed headers, "h=from:to:subject", can break so that the next line looks like a header.
    const insideList = m && last && /signature$|^arc-seal$/i.test(last.name) && /(?:^|;)\s*h\s*=[^;]*$/i.test(parts.slice(-4).join(" ")) && /^[a-z0-9-]+(?::[a-z0-9-]*)+(?:;|$)/i.test(line);
    if (m && !insideList) {
      if (block.headers.length >= MAX_HEADERS) break;
      close();
      block.headers.push({ name: m[1]!, value: "" });
      parts = [line.slice(m[0].length)];
    } else if (last) {
      if (!folded) block.joined++;
      parts.push(line.trim());
    } else if (!/^>?From \S/.test(line)) block.skipped++;
  }
  close();
  return block;
}

function findHeaders(text: string): { block: Block; repairs: string[] } {
  const repairs: string[] = [];
  let lines = text.slice(0, MAX_EMAIL_HEADER_CHARS).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim());
  lines = start < 0 ? [] : lines.slice(start);
  if (/^>[ \t]?[A-Za-z][\w-]*:/.test(lines[0] ?? "")) {
    lines = lines.map((l) => l.replace(/^>[ \t]?/, ""));
    repairs.push("The lines were quoted with >, which was removed.");
  }
  if (lines.length > 6 && [0, 2, 4].every((i) => lines[i]!.trim()) && [1, 3, 5].every((i) => !lines[i]!.trim())) {
    lines = lines.filter((l, i) => i % 2 === 0 || l.trim());
    repairs.push("There was an empty line after every line. Those were removed.");
  }

  // The headers end at the first empty line. Copying a whole page can put other text in front of them.
  let best: Block | null = null;
  for (let at = 0, blocks = 0; at < lines.length && blocks < 200; blocks++) {
    let end = at;
    while (end < lines.length && lines[end]!.trim()) end++;
    const block = readBlock(lines.slice(at, end));
    const has = (name: string) => block.headers.some((h) => h.name.toLowerCase() === name);
    const known = block.headers.some((h) => KNOWN.test(h.name));
    if (has("received") || (has("from") && (has("date") || has("message-id") || has("mime-version")))) {
      best = block;
      break;
    }
    if (known && !best) best = block;
    at = end;
    while (at < lines.length && !lines[at]!.trim()) at++;
  }
  if (!best) return { block: { headers: [], skipped: 0, joined: 0 }, repairs: [] };
  if (best.skipped) repairs.push(`${best.skipped === 1 ? "One line" : `${best.skipped} lines`} above the first header ${best.skipped === 1 ? "was" : "were"} left out.`);
  if (best.joined) repairs.push(`${best.joined === 1 ? "One line" : `${best.joined} lines`} had lost the space at the start and ${best.joined === 1 ? "was" : "were"} joined to the header above.`);
  return { block: best, repairs };
}

/** Only the headers of an email file, so that its body never reaches the page. */
export function headerPart(file: string): string {
  const text = file.replace(/^\uFEFF?\s*/, "").replace(/\r\n?/g, "\n");
  const end = text.search(/\n[ \t]*\n/);
  return end < 0 ? text : text.slice(0, end);
}

// ---------------------------------------------------------------------------------------------------------------
// Encoded words, comments and addresses

/** Turns "=?utf-8?Q?Caf=C3=A9?=" into "Café". A character may be spread over two words, so bytes are joined first. */
export function decodeWords(text: string): string {
  let out = "";
  let at = 0;
  let run: { charset: string; bytes: number[]; raw: string } | null = null;
  const flush = () => {
    if (!run) return;
    try {
      out += new TextDecoder(run.charset).decode(new Uint8Array(run.bytes));
    } catch {
      out += run.raw; // an unknown character set
    }
    run = null;
  };
  for (const m of text.matchAll(/=\?([\w.-]{1,40})(?:\*[\w-]{1,20})?\?([bq])\?([^?]{0,4000})\?=/gi)) {
    const between = text.slice(at, m.index);
    if (!run || between.trim()) {
      flush();
      out += between;
    }
    const charset = m[1]!.toLowerCase();
    let bytes: number[];
    if (m[2]!.toLowerCase() === "b") {
      const code = m[3]!.replace(/[^A-Za-z\d+/]/g, "");
      bytes = Array.from(atob(code.length % 4 === 1 ? code.slice(0, -1) : code), (c) => c.charCodeAt(0));
    } else bytes = Array.from(new TextEncoder().encode(m[3]!.replace(/_/g, " ")));
    if (m[2]!.toLowerCase() === "q") bytes = unquote(bytes);
    if (run && run.charset !== charset) flush();
    run ??= { charset, bytes: [], raw: "" };
    for (const b of bytes) run.bytes.push(b);
    run.raw += m[0];
    at = m.index + m[0].length;
  }
  flush();
  return (out + text.slice(at)).replace(/\p{Cc}+/gu, " ");
}

function unquote(bytes: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const hex = bytes[i] === 61 ? String.fromCharCode(bytes[i + 1] ?? 0, bytes[i + 2] ?? 0) : "";
    if (/^[\da-f]{2}$/i.test(hex)) {
      out.push(parseInt(hex, 16));
      i += 2;
    } else out.push(bytes[i]!);
  }
  return out;
}

interface Piece {
  kind: "text" | "comment" | "quoted" | "angle";
  text: string;
}

/** Splits a value into plain text, (comments), "quoted" and <angle> parts. Comments can stand inside each other. */
function pieces(value: string): Piece[] {
  const out: Piece[] = [];
  let plain = "";
  const push = (kind: Piece["kind"], text: string) => {
    if (plain) out.push({ kind: "text", text: plain });
    plain = "";
    if (kind !== "text") out.push({ kind, text });
  };
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (c !== "(" && c !== '"' && c !== "<") {
      plain += c;
      continue;
    }
    let depth = 1;
    let text = "";
    let j = i + 1;
    for (; j < value.length; j++) {
      const d = value[j]!;
      if (d === "\\" && c !== "<" && j + 1 < value.length) {
        text += value[++j]!;
        continue;
      }
      if (c === "(" && d === "(") depth++;
      if (d === (c === "(" ? ")" : c === "<" ? ">" : '"') && --depth === 0) break;
      text += d;
    }
    push(c === "(" ? "comment" : c === "<" ? "angle" : "quoted", text);
    i = j;
  }
  push("text", "");
  return out;
}

const hostOf = (address: string) => {
  const host = address.slice(address.lastIndexOf("@") + 1).replace(/[>.\s]+$/, "").toLowerCase();
  return address.includes("@") && /^[^\s@]+$/.test(host) ? host : "";
};

export function parseAddresses(value: string): MailAddress[] {
  const out: MailAddress[] = [];
  let name = "";
  let comment = "";
  let angle: string | null = null;
  const close = () => {
    const bare = name.trim().replace(/\s+/g, " ");
    const address = (angle ?? (/^\S+@\S+$/.test(bare) ? bare : "")).trim();
    if ((address || bare) && out.length < 50) out.push({ name: decodeWords(angle === null ? (address ? comment : bare) : bare || comment).trim(), address, domain: hostOf(address) });
    name = comment = "";
    angle = null;
  };
  for (const p of pieces(value)) {
    if (p.kind === "angle") angle = p.text;
    else if (p.kind === "comment") comment = p.text;
    else if (p.kind === "quoted") name += p.text;
    else {
      const parts = p.text.split(/[,;]/);
      parts.forEach((part, i) => {
        if (i) close();
        // "Team: ann@example.com" is a group; only its members count.
        name += part.replace(/^\s*[^@:<>]+:(?=\s|$)/, "");
      });
    }
  }
  close();
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The route

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const ZONES: Record<string, number> = { ut: 0, utc: 0, gmt: 0, z: 0, est: -300, edt: -240, cst: -360, cdt: -300, mst: -420, mdt: -360, pst: -480, pdt: -420 };

/** Reads a date as emails write it. `impossible` means that it is written like a date but no such moment exists. */
export function parseMailDate(text: string): { time?: number; impossible?: boolean } {
  const m = /(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{4}|\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*([+-]\d{4}\b|[a-z]{1,4}\b)?/i.exec(text);
  if (!m) return {};
  const [day, hour, minute, second] = [Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)];
  const month = MONTHS.indexOf(m[2]!.toLowerCase());
  const year = Number(m[3]) + (m[3]!.length === 2 ? (Number(m[3]) < 50 ? 2000 : 1900) : 0);
  const zone = (m[7] ?? "").toLowerCase();
  const offset = /^[+-]/.test(zone) ? (zone[0] === "-" ? -1 : 1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3))) : ZONES[zone];
  const at = Date.UTC(year, month, day, hour, minute, Math.min(second, 59));
  if (month < 0 || new Date(at).getUTCDate() !== day || hour > 23 || minute > 59 || second > 60 || year < 1980 || (offset !== undefined && Math.abs(offset) > 14 * 60)) return { impossible: true };
  // Without a time zone the moment is not known.
  return offset === undefined ? {} : { time: at - offset * 60_000 };
}

const IPV4 = /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/;
const IPV6 = /(?<![\w:])(?:[\da-f]{1,4}:){2,7}(?::?[\da-f]{1,4}){0,6}(?![\w:])|(?<![\w:])::[\da-f]{1,4}(?![\w:])/i;
const findIp = (text: string) => IPV4.exec(text)?.[0] ?? IPV6.exec(text.replace(/IPv6:/gi, " "))?.[0];
const isPrivate = (ip: string) => /^(?:10\.|127\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd]|fe[89ab])/i.test(ip);
const isHost = (word: string) => /^[a-z\d_](?:[a-z\d_-]*[a-z\d_])?(?:\.[a-z\d_](?:[a-z\d_-]*[a-z\d_])?)+\.?$/i.test(word) && !/^[\d.]+$/.test(word);
/** The registered domain of a server name, or undefined for a bare number or a name without a dot. */
const orgOf = (host: string | undefined) => (host && isHost(host) ? registered(host.toLowerCase().replace(/\.$/, "")) : undefined);

function readStep(value: string): Omit<RouteStep, "reliable"> {
  const semi = value.lastIndexOf(";");
  const date = (semi < 0 ? (/\w{3}, \d.*$/.exec(value)?.[0] ?? "") : value.slice(semi + 1)).trim().slice(0, 200);
  const sections: Record<string, { words: string[]; comments: string[] }> = {};
  let current: string | null = null;
  for (const p of pieces(semi < 0 ? value : value.slice(0, semi))) {
    if (p.kind === "comment") {
      if (current) sections[current]!.comments.push(p.text);
      continue;
    }
    if (p.kind !== "text") continue;
    for (const word of p.text.split(/\s+/).filter(Boolean)) {
      const key = word.toLowerCase();
      if (/^(?:from|by|with|via|id|for)$/.test(key) && !sections[key] && (!current || sections[current]!.words.length)) sections[(current = key)] = { words: [], comments: [] };
      else if (current) sections[current]!.words.push(word);
    }
  }
  const { from, by } = sections;
  const clean = (word: string | undefined) => word?.replace(/^\[|\]$/g, "").replace(/\.$/, "").slice(0, 255);
  // Some servers write "from unknown (HELO name) (address)", most "from name (looked-up-name [address])".
  const about = from?.comments.slice(0, 2).join(" ") ?? "";
  const helo = /\b(?:HELO|EHLO)[ =]([^\s()]+)/i.exec(about)?.[1];
  const reverse = about.replace(/\b(?:HELO|EHLO)[ =][^\s()]+/gi, " ").split(/[\s[\]]+/).find(isHost);
  const name = clean(helo ?? from?.words[0]);
  const when = parseMailDate(date);
  return {
    by: clean(by?.words[0]),
    from: name,
    reverse: clean(reverse)?.toLowerCase(),
    ip: findIp(`${about} ${from?.words[0] ?? ""}`),
    date,
    time: when.time,
    problem: when.impossible ? "This date or time does not exist, so the line was damaged or made up." : undefined,
  };
}

export function formatDelay(seconds: number): string {
  const s = Math.abs(Math.round(seconds));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h${Math.floor((s % 3600) / 60) ? ` ${Math.floor((s % 3600) / 60)} min` : ""}`;
  const days = Math.floor(s / 86_400);
  return `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}${Math.floor((s % 86_400) / 3600) ? ` ${Math.floor((s % 86_400) / 3600)} h` : ""}`;
}

/** Clocks of two servers are rarely the same to the second. */
export const CLOCK_SLACK = 60;

function addDelays(steps: RouteStep[], now: number) {
  let before: number | undefined;
  for (const step of steps) {
    if (step.time === undefined) continue;
    if (before !== undefined) step.delay = Math.round((step.time - before) / 1000);
    if (step.time > now + 86_400_000) step.problem = "This time is in the future. A clock is wrong, or the line was made up.";
    else if ((step.delay ?? 0) < -CLOCK_SLACK) step.problem = `This is ${formatDelay(step.delay!)} earlier than the step before. One of the two clocks is wrong, or one of the two lines was made up.`;
    before = step.time;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Results of SPF, DKIM and DMARC

interface Result {
  method: string;
  result: string;
  domain?: string;
}

interface ResultLine {
  /** Place among the headers. */
  at: number;
  server?: string;
  results: Result[];
  /** The address the server checked for SPF. */
  ip?: string;
}

const domainIn = (value: string | undefined) => {
  const text = value?.replace(/^["<@]+|[">;,]+$/g, "").toLowerCase() ?? "";
  const domain = (hostOf(text) || text).slice(0, 255);
  return domain.includes(".") ? domain : undefined;
};

function readResults(value: string, at: number): ResultLine {
  const line: ResultLine = { at, results: [] };
  const ipIn = (comment: string) => (/\b(?:designates?|sender IP is|client-ip=)/i.test(comment) ? findIp(comment.slice(comment.search(/\b(?:designates?|sender IP is|client-ip=)/i))) : undefined);
  let text = "";
  const segments: { text: string; comments: string[] }[] = [];
  let comments: string[] = [];
  const close = () => {
    segments.push({ text: text.trim(), comments });
    text = "";
    comments = [];
  };
  for (const p of pieces(value)) {
    if (p.kind === "comment") comments.push(p.text);
    else if (p.kind !== "text") text += p.text;
    else
      p.text.split(";").forEach((part, i) => {
        if (i) close();
        text += part;
      });
  }
  close();
  segments.forEach((segment, i) => {
    const m = /^([a-z][\w-]*)(?:\/\d+)?\s*=\s*([a-z]+)/i.exec(segment.text);
    if (!m) {
      if (i === 0 && segment.text) line.server = segment.text.split(/\s/)[0]!.toLowerCase().slice(0, 255);
      return;
    }
    const prop = (name: string) => new RegExp(`(?:^|\\s)${name.replace(".", "\\.")}\\s*=\\s*(\\S+)`, "i").exec(segment.text)?.[1];
    const method = m[1]!.toLowerCase();
    const domain = method === "spf" ? (prop("smtp.mailfrom") ?? prop("smtp.mail") ?? prop("smtp.helo")) : method === "dkim" ? (prop("header.d") ?? prop("header.i")) : prop("header.from");
    line.results.push({ method, result: m[2]!.toLowerCase(), domain: domainIn(domain) });
    if (method === "spf") line.ip ??= prop("smtp.remote-ip") ?? segment.comments.map(ipIn).find(Boolean);
  });
  return line;
}

function readReceivedSpf(value: string, at: number): ResultLine {
  const prop = (name: string) => new RegExp(`(?:^|[\\s;])${name}="?([^\\s;"]+)`, "i").exec(value)?.[1];
  const domain = domainIn(prop("envelope-from")) ?? domainIn(/domain of (?:transitioning )?(\S+)/i.exec(value)?.[1]) ?? domainIn(prop("helo"));
  return { at, server: prop("receiver")?.toLowerCase(), ip: findIp(prop("client-ip") ?? "") ?? findIp(/designates? (\S+)/i.exec(value)?.[1] ?? ""), results: [{ method: "spf", result: /^[a-z]+/i.exec(value)?.[0].toLowerCase() ?? "none", domain }] };
}

function explain(method: CheckResult["method"], result: string, domain: string | undefined): string {
  const who = domain ?? (method === "DMARC" ? "the domain in the From line" : "the sending domain");
  const Who = who[0] === "t" && !domain ? `T${who.slice(1)}` : who;
  if (result === "temperror") return "The check could not be finished because of a passing problem, often with DNS.";
  if (method === "SPF") {
    if (result === "pass") return `${Who} allows the server that delivered this mail to send for it.`;
    if (result === "fail" || result === "hardfail") return `${Who} says that the server that delivered this mail may not send for it.`;
    if (result === "softfail") return `${Who} says that this server is probably not allowed to send for it.`;
    if (result === "neutral") return `${Who} makes no statement about this server.`;
    if (result === "none") return `${Who} has published no list of allowed servers, or there was no domain to check.`;
    if (result === "permerror") return `The list of allowed servers that ${who} published could not be understood.`;
  }
  if (method === "DKIM") {
    if (result === "pass") return `The signature of ${who} was valid, so the signed parts are as they were when ${who} signed them.`;
    if (result === "fail") return `The signature of ${who} did not match, which happens when a mail was changed on the way, also by a mailing list.`;
    if (result === "none") return "The mail carried no signature.";
    if (result === "neutral") return `The signature of ${who} could not be judged.`;
    if (result === "policy") return `The mail was signed by ${who}, but the receiving server did not accept that signature.`;
    if (result === "permerror") return `The signature of ${who} could not be checked because something in it or in the published key is missing or broken.`;
  }
  if (method === "DMARC") {
    if (result === "pass") return `SPF or DKIM passed for the domain in the From line, ${who}.`;
    if (result === "fail") return `Neither SPF nor DKIM passed for the domain in the From line, ${who}.`;
    if (result === "none") return `${Who} has published no DMARC rule.`;
    if (result === "bestguesspass") return `${Who} has published no DMARC rule, but the mail would have passed one.`;
    if (result === "permerror") return `The DMARC rule that ${who} published could not be understood.`;
  }
  return "This page does not know this result.";
}

// ---------------------------------------------------------------------------------------------------------------

/** How many steps from the top were written by the domain of the top server, up to and with the one from outside. */
function reliableSteps(steps: Omit<RouteStep, "reliable">[], own: string | undefined, seen: ResultLine | undefined): { count: number; handover: boolean } {
  if (!steps.length) return { count: 0, handover: false };
  if (!own) return { count: 1, handover: Boolean(steps[0]!.ip && !isPrivate(steps[0]!.ip)) };
  const byOwn = (s: Omit<RouteStep, "reliable">) => [undefined, own].includes(orgOf(s.by));
  // The receiving server noted which address it checked for SPF. That is the one from outside.
  if (seen?.ip && [undefined, own].includes(orgOf(seen.server))) {
    const i = steps.findIndex((s) => s.ip === seen.ip);
    if (i >= 0 && steps.slice(0, i + 1).every(byOwn) && steps.slice(0, i).every((s) => [undefined, own].includes(orgOf(s.from)))) return { count: i + 1, handover: true };
  }
  for (const [i, s] of steps.entries()) {
    if (!byOwn(s)) return { count: Math.max(i, 1), handover: false };
    const outsideIp = s.ip !== undefined && !isPrivate(s.ip) && orgOf(s.reverse) !== own;
    const outsideName = s.ip === undefined && s.from !== undefined && orgOf(s.from) !== undefined && orgOf(s.from) !== own;
    if (outsideIp || outsideName) return { count: i + 1, handover: true };
  }
  return { count: steps.length, handover: false };
}

const list = (items: string[]) => [...new Set(items)].slice(0, 5).join(", ");

export function readEmailHeaders(text: string, now = Date.now()): EmailReport | null {
  const { block, repairs } = findHeaders(text);
  if (!block.headers.length) return null;
  const headers = block.headers.map((h): EmailHeader => ({ ...h, decoded: decodeWords(h.value) }));
  const all = (name: string) => headers.flatMap((h, at) => (h.name.toLowerCase() === name ? [{ value: h.value, at }] : []));
  const first = (name: string) => all(name)[0]?.value;
  const text1 = (name: string) => headers.find((h) => h.name.toLowerCase() === name)?.decoded || undefined;

  // Route. Each server writes its line at the top, so the last line is the oldest.
  const received = all("received");
  const down = received.slice(0, MAX_STEPS).map((h) => readStep(h.value));
  const own = down.map((s) => orgOf(s.by)).find(Boolean);
  const lines = headers.flatMap((h, at) => (/^authentication-results$/i.test(h.name) ? [readResults(h.value, at)] : /^received-spf$/i.test(h.name) ? [readReceivedSpf(h.value, at)] : []));
  const { count, handover } = reliableSteps(down, own, lines.find((l) => l.ip));
  const steps = down.map((s, i): RouteStep => ({ ...s, reliable: i < count })).reverse();
  addDelays(steps, now);

  // Results. Only those of one server count: the topmost, which is the receiving one.
  const top = lines[0];
  const mine = lines.filter((l) => l.server === top?.server || [l.server, top?.server].every((s) => s === undefined || orgOf(s) === orgOf(top?.server ?? own)));
  const results = mine.flatMap((l) => l.results);
  const signatures = [...new Set(all("dkim-signature").map((h) => domainIn(/(?:^|;)\s*d\s*=\s*([^;\s]+)/i.exec(h.value)?.[1])).filter((d): d is string => Boolean(d)))];
  const checks: CheckResult[] = [];
  for (const method of ["SPF", "DKIM", "DMARC"] as const) {
    let found = results.filter((r) => r.method === method.toLowerCase());
    found = method === "DKIM" ? found.filter((r, i) => found.findIndex((o) => o.result === r.result && o.domain === r.domain) === i).slice(0, 10) : found.slice(0, 1);
    for (const r of found) checks.push({ method, result: r.result, domain: r.domain, meaning: explain(method, r.result, r.domain) });
    if (!found.length) checks.push({ method, result: "not recorded", meaning: `The receiving server wrote no ${method} result in these headers.` });
  }

  // Addresses against the From line
  const from = parseAddresses(first("from") ?? "");
  const home = from.find((a) => a.domain)?.domain;
  const homeName = home ?? "the From line";
  const same = (domain: string) => home !== undefined && registered(domain) === registered(home);
  const compare = (domains: string[], yes: string, no: string): Pick<AddressCheck, "relation" | "note"> => (domains.every(same) ? { relation: "same", note: yes } : { relation: "other", note: no });
  const addresses: AddressCheck[] = [];

  const reply = parseAddresses(first("reply-to") ?? "").filter((a) => a.domain);
  const replyTo = list(reply.filter((a) => !same(a.domain)).map((a) => a.domain));
  addresses.push({
    id: "reply-to", label: "Reply-To", value: reply.map((a) => a.address).slice(0, 5).join(", "),
    ...(reply.length ? compare(reply.map((a) => a.domain), `An answer goes to the same domain, ${registered(reply[0]!.domain)}.`, `An answer goes to ${replyTo}, not to ${homeName}. Newsletters and help desks do this, and so do impostors, so read the address before you reply.`) : { relation: "none", note: "There is none, so an answer goes to the From address." }),
  });

  const path = first("return-path");
  const back = parseAddresses(path ?? "").find((a) => a.domain);
  addresses.push({
    id: "return-path", label: "Return-Path", value: back?.address ?? (path !== undefined ? "<>" : ""),
    ...(back ? compare([back.domain], `Delivery errors go back to the same domain, ${registered(back.domain)}.`, `Delivery errors go to ${back.domain}. That is normal for newsletters and for mail sent through a service.`) : { relation: "none", note: path !== undefined ? "It is empty, as in automatic notices such as a delivery failure." : "The line is missing. The receiving server adds it, so a sent or forwarded copy often has none." }),
  });

  const passed = [...new Set(results.filter((r) => r.method === "dkim" && r.result === "pass" && r.domain).map((r) => r.domain!))];
  const signed = passed.length ? passed : signatures;
  let signature: Pick<AddressCheck, "relation" | "note">;
  if (!signed.length) signature = { relation: "none", note: "The mail has no DKIM signature with a readable domain." };
  else if (!passed.length) signature = { relation: signed.some(same) ? "same" : "other", note: `The signature names ${list(signed)}, but no valid result is recorded for it, so this is only a claim.` };
  else if (passed.some(same)) signature = { relation: "same", note: `${passed.find(same)} signed the mail, and the result says that the signature was valid.` };
  else signature = { relation: "other", note: `The mail is signed by ${list(passed)}, often the service that sent it. That says nothing about ${homeName}.` };
  addresses.push({ id: "signed", label: "Signed by", value: list(signed), ...signature });

  const firstClaimed = received[count]?.at;
  return {
    headers, steps, checks, addresses, from,
    subject: text1("subject"), to: text1("to"), date: text1("date"),
    ownServer: own ?? down[0]?.by,
    handover: handover ? steps.length - count : undefined,
    checkedBy: top ? (mine.find((l) => l.server)?.server ?? own ?? "the receiving server") : undefined,
    checksClaimed: Boolean(top && ((firstClaimed !== undefined && top.at > firstClaimed) || (own && orgOf(top.server) && orgOf(top.server) !== own))),
    otherResults: [...new Set(lines.filter((l) => !mine.includes(l)).map((l) => l.server ?? "a server without a name"))].slice(0, 10),
    repairs: [...repairs, ...(text.length > MAX_EMAIL_HEADER_CHARS ? ["The text is very long, so only its beginning was read."] : []), ...(received.length > MAX_STEPS ? [`There are ${received.length} Received lines. Only the ${MAX_STEPS} newest are shown.`] : [])],
  };
}
