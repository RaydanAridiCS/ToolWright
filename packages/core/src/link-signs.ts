/**
 * Reads links out of a text or HTML and explains what their addresses show: the domain that decides where a link goes,
 * and the tricks used to hide it. It never opens a link, and it cannot say that one is harmless.
 */
import { findLookAlikes, toLatinLookAlikes } from "./look-alikes";
import { decodeEntities } from "./markdown-document";
import { KNOWN_DOMAINS, MORE_ENDINGS, PROGRAM_FILES, SECOND_LEVEL, SHARED_HOSTS, SHORTENERS, type KnownDomain } from "./well-known-domains";

export type LinkSignId = "look-alike" | "near-name" | "known-name" | "user-info" | "ip" | "http" | "port" | "shortener" | "inner-link" | "program" | "text-mismatch";

export interface LinkSign {
  id: LinkSignId;
  title: string;
  why: string;
  /** "weak" signs are ordinary on their own. */
  tone: "strong" | "weak";
}

export interface CheckedLink {
  /** As written in the text, without the marks of a defanged link. */
  input: string;
  /** Where it goes, in pieces that make up the whole address. `domain` is the part that decides. */
  parts: { before: string; domain: string; after: string };
  /** The domain as computers write it ("xn--…"), when it has letters outside a to z. */
  ascii?: string;
  /** Says whose page it is when the domain belongs to a host with free addresses. */
  sharedHost?: string;
  signs: LinkSign[];
  defanged: string;
  /** The text a reader sees, for a link from HTML. */
  visible?: string;
  /** Where the link stands in the text. Missing for HTML. */
  index?: number;
  length?: number;
}

export interface LinkReport {
  links: CheckedLink[];
  html: boolean;
  /** Links in HTML that do not lead to a web page, such as mail addresses. */
  other: number;
  /** Links left out because there were too many. */
  more: number;
}

const MAX_LINKS = 200;
const MAX_LENGTH = 8_000;

// ---------------------------------------------------------------------------------------------------------------
// Names in other alphabets are sent as "xn--" and a code (Punycode, RFC 3492).

export function decodePunycode(code: string): string | null {
  const cut = code.lastIndexOf("-");
  const out = cut > 0 ? Array.from(code.slice(0, cut), (c) => c.codePointAt(0)!) : [];
  let n = 128;
  let i = 0;
  let bias = 72;
  for (let at = cut > 0 ? cut + 1 : 0; at < code.length; ) {
    const before = i;
    for (let weight = 1, k = 36; ; k += 36) {
      const c = code.charCodeAt(at++);
      const digit = c >= 48 && c <= 57 ? c - 22 : c >= 97 && c <= 122 ? c - 97 : c >= 65 && c <= 90 ? c - 65 : -1;
      if (digit < 0) return null;
      i += digit * weight;
      const limit = Math.min(26, Math.max(1, k - bias));
      if (digit < limit) break;
      weight *= 36 - limit;
      if (i > 0x7fffffff || weight > 0x7fffffff) return null;
    }
    const size = out.length + 1;
    let delta = Math.floor((i - before) / (before === 0 ? 700 : 2));
    delta += Math.floor(delta / size);
    let k = 0;
    for (; delta > 455; k += 36) delta = Math.floor(delta / 35);
    bias = k + Math.floor((36 * delta) / (delta + 38));
    n += Math.floor(i / size);
    if (n > 0x10ffff) return null;
    i %= size;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

const toUnicode = (host: string) =>
  host
    .split(".")
    .map((label) => (label.startsWith("xn--") && label.length < 64 ? (decodePunycode(label.slice(4)) ?? label) : label))
    .join(".");

// ---------------------------------------------------------------------------------------------------------------
// Which part of a host was registered

/** How many labels at the end belong to the registered domain. */
function domainLabels(labels: string[]): number {
  const last = (n: number) => labels.slice(-n).join(".");
  for (const n of [3, 2]) if (labels.length > n && SHARED_HOSTS.has(last(n))) return n + 1;
  const two = labels.slice(-2);
  const double = two.length === 2 && (MORE_ENDINGS.has(two.join(".")) || (two[1]!.length === 2 && SECOND_LEVEL.has(two[0]!)));
  return Math.min(labels.length, double ? 3 : 2);
}

const isIp = (host: string) => host.startsWith("[") || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
/** The part of a host name that somebody registered: "example.com" for "mail.example.com". */
export const registered = (host: string) => (isIp(host) ? host : host.split(".").slice(-domainLabels(host.split("."))).join("."));

// ---------------------------------------------------------------------------------------------------------------
// Names that are nearly the same

/** Letters changed, added, left out or swapped with the next one. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let older: number[] = [];
  let old = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(old[j]! + 1, row[j - 1]! + 1, old[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, older[j - 2]! + 1);
    }
    older = old;
    old = row;
  }
  return old[b.length]!;
}

/** Spellings that look alike at a glance, all written the same way. */
const glance = (s: string) => toLatinLookAlikes(s.normalize("NFD").replace(/\p{M}/gu, "")).toLowerCase().replace(/rn/g, "m").replace(/vv/g, "w").replace(/0/g, "o").replace(/[1i|]/g, "l").replace(/5/g, "s").replace(/3/g, "e");

function nearName(label: string): KnownDomain | null {
  for (const k of KNOWN_DOMAINS) if (label !== k.name && k.name.length >= 4 && glance(label) === glance(k.name)) return k;
  for (const k of KNOWN_DOMAINS) {
    if (k.word || k.name.length < 6 || label.length < 5) continue;
    if (distance(label, k.name) <= (k.name.length >= 9 ? 2 : 1) && label !== k.name) return k;
  }
  return null;
}

const isOf = (domain: string, k: KnownDomain) => k.domains.includes(domain);
const knownByDomain = (domain: string) => KNOWN_DOMAINS.find((k) => isOf(domain, k));
const tokens = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u);

// ---------------------------------------------------------------------------------------------------------------

/** Turns "hxxps://example[.]com" back into an ordinary address. */
const refang = (s: string) => s.replace(/^h(?:xx|\*\*)p/i, "http").replace(/\[:\/\/\]|\[:\]\/\//, "://").replace(/[[({]\s?(?:\.|dot)\s?[\])}]/gi, ".").replace(/\[@\]/g, "@");

function parse(text: string): URL | null {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/?#]*\.[a-z]{2,}:\d/i.test(text) ? text : `https://${text}`);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname ? url : null;
  } catch {
    return null;
  }
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** An address written inside another one, in its path or in a value. */
function innerLink(url: URL): URL | null {
  for (const part of [url.pathname, ...[...url.searchParams.values()], decode(url.hash)]) {
    const found = /https?:\/{1,2}[^\s"'<>]+/i.exec(decode(part));
    const inner = found && parse(found[0].replace(/^(https?:)\/(?!\/)/i, "$1//"));
    if (inner) return inner;
  }
  return null;
}

const PRIVATE_IP = /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|\[::1\]|\[f[cde])/;

/** Checks one address. `visible` is the text of the link in HTML. Returns null when it is not a web address. */
export function checkLink(input: string, visible?: string): CheckedLink | null {
  const text = refang(input.trim()).slice(0, MAX_LENGTH);
  const url = parse(text);
  if (!url) return null;
  const asciiHost = url.hostname.replace(/\.$/, "");
  const host = isIp(asciiHost) ? asciiHost : toUnicode(asciiHost);
  const domain = registered(host);
  const asciiDomain = registered(asciiHost);
  const name = domain.split(".")[0]!;
  const sub = host.slice(0, host.length - domain.length);
  const ip = isIp(host);
  const shared = [...SHARED_HOSTS].find((h) => asciiDomain.endsWith(`.${h}`));
  const own = knownByDomain(asciiDomain);
  const hasScheme = /^https?:/i.test(text);
  const rest = url.pathname + url.search + url.hash;
  const user = url.username || url.password ? `${decode(url.username)}${url.password ? `:${decode(url.password)}` : ""}@` : "";

  const signs: LinkSign[] = [];
  const add = (id: LinkSignId, tone: LinkSign["tone"], title: string, why: string) => signs.push({ id, tone, title, why });

  if (visible) {
    const shown = /(?:https?:\/\/)?(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/iu.exec(refang(visible));
    const other = shown && !/@/.test(visible) ? parse(shown[0]) : null;
    if (other) {
      const there = registered(toUnicode(other.hostname));
      const ending = there.split(".").pop()!;
      if (there !== domain && (COMMON_ENDINGS.has(ending) || ending.length === 2)) {
        add("text-mismatch", "strong", "The text shows another address", `A reader sees ${there}, but the link goes to ${domain}. Newsletters that count clicks do this too.`);
      }
    }
  }

  if (user) add("user-info", "strong", "Something stands before an @", `Everything before the @ is only a user name. The link goes to ${domain}, whatever "${user.slice(0, 60)}" looks like.`);

  if (ip) {
    if (PRIVATE_IP.test(host)) add("ip", "weak", "An address in a private network", "It leads to a device near you, such as a router or your own computer. That is normal at home or at work, and odd in a message from a stranger.");
    else add("ip", "strong", "A number instead of a name", "Companies use a name in their links. A bare number hides whose server it is.");
  } else {
    const odd = host.split(".").flatMap((label) => findLookAlikes(label).map((l) => ({ ...l, label })));
    const latin = toLatinLookAlikes(host);
    if (odd.length) {
      const list = [...new Map(odd.map((l) => [l.letter, `${l.letter} (${l.alphabet}) looks like ${l.looksLike}`])).values()].slice(0, 6).join(", ");
      add("look-alike", "strong", "Letters from another alphabet", `${list}. Read quickly, the address looks like ${latin}. Computers see ${asciiHost}.`);
    } else if (/\P{ASCII}/u.test(name) && /^[a-z\d-]+$/.test(toLatinLookAlikes(name)) && /^[a-z.]+$/.test(domain.slice(name.length))) {
      add("look-alike", "strong", "Written in another alphabet", `Every letter of ${name} looks like a Latin one, so it reads like ${toLatinLookAlikes(name)}. Computers see ${asciiHost}.`);
    }

    const near = own ? null : nearName(name);
    if (near) {
      add("near-name", "strong", `Almost the same as ${near.domains[0]}`, `The domain is ${domain}. One or two characters are different from ${near.domains[0]}, which is easy to miss.`);
    } else if (!own && !shared) {
      const same = KNOWN_DOMAINS.find((k) => k.name === name);
      const ending = domain.slice(name.length + 1);
      if (same && !/(?:^|\.)[a-z]{2}$/.test(ending)) {
        add("known-name", "weak", `The same name as ${same.domains[0]}, with another ending`, `This is ${domain}. Some companies own several endings, and anybody can register one that is free.`);
      }
    }
    if (!own && !near) {
      // "paypal.com.example.org", "paypal-login.example.org", "paypal.github.io"
      const before = shared ? `${sub}${name}` : `${sub}${/-/.test(name) ? name : ""}`;
      const names = new Set(tokens(before));
      const found = KNOWN_DOMAINS.find((k) => (k.word === "is" ? k.domains.some((d) => `.${before}`.includes(`.${d}.`)) : names.has(k.name)));
      const inPath = KNOWN_DOMAINS.find((k) => url.pathname.split("/").some((p) => k.domains.includes(p.toLowerCase().replace(/^www\./, ""))));
      const k = found ?? inPath;
      if (k && !signs.some((s) => s.id === "known-name")) add("known-name", "strong", `The name ${k.name} is in the address, but the domain is another one`, `Only the domain decides where a link goes, and that is ${domain}, not ${k.domains[0]}.`);
    }
    if (SHORTENERS.has(asciiDomain)) add("shortener", "weak", "A link shortener", `${domain} sends you on to another address that you cannot see here. Ask the sender for the full link.`);
  }

  const inner = innerLink(url);
  if (inner) {
    const goal = registered(toUnicode(inner.hostname));
    if (goal !== domain) add("inner-link", "weak", `Another address is inside: ${goal}`, `The link may send you on from ${domain} to ${goal}. Sign-in pages, archives and click counters do this too.`);
  }
  const file = [url.pathname.split("/").pop()!, ...url.searchParams.values()].map(decode).find((f) => /^[^/?&=]{1,200}\.[a-z\d]{2,4}$/i.test(f) && PROGRAM_FILES.has(f.split(".").pop()!.toLowerCase()) && !/^www\.|\.(?:[a-z]{2,})\.com$|^[^.]+\.com$/i.test(f));
  if (file) add("program", "strong", "It downloads a program", `${file.slice(0, 80)} is a file that can run or install something. Get programs from the maker's own site or your app store.`);
  if (hasScheme && url.protocol === "http:" && !PRIVATE_IP.test(host) && host !== "localhost") add("http", "weak", "No HTTPS", "Others on the network can read or change such a page. Do not type a password or card number there. HTTPS itself says nothing about who is behind a page.");
  if (url.port) add("port", "weak", `An unusual port: ${url.port}`, "Public websites do not need a number after the domain. It is common on test servers and home devices.");

  return {
    input: text,
    parts: { before: `${hasScheme ? `${url.protocol}//` : ""}${user}${sub}`, domain, after: `${url.port ? `:${url.port}` : ""}${rest === "/" && !text.endsWith("/") ? "" : rest}` },
    ...(asciiHost !== host ? { ascii: asciiHost } : {}),
    ...(shared ? { sharedHost: shared } : {}),
    signs: signs.sort((a, b) => Number(a.tone === "weak") - Number(b.tone === "weak")),
    defanged: `${hasScheme ? url.protocol.replace("tt", "xx") : "hxxps:"}//${user.replace("@", "[@]")}${asciiHost.replace(/\./g, "[.]").replace(/^\[(.*:.*)\]$/, "[$1]")}${url.port ? `:${url.port}` : ""}${rest === "/" ? "" : rest}`,
    ...(visible ? { visible } : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Finding links in a text

/** Endings a bare "example.com" in a sentence must have to count as a link. With a path or on its own line any will do. */
const COMMON_ENDINGS = new Set(
  "com net org info biz io co app dev me shop store online site website xyz top club live link click support help page pages web cloud tech art blog news life world today email team services center agency digital media vip win bid loan work fun space icu cyou buzz bond sbs lol pro mobi name gov edu example test uk us de fr es it nl be ch at pl pt se no dk fi ie gr ru ua tr lb ae sa eg ma in pk cn jp kr au nz ca br mx ar za ng ke eu tv cc ly to gg".split(" "),
);

const HOST = "(?:[\\p{L}\\p{N}](?:[\\p{L}\\p{N}\\p{M}_-]{0,62})(?:\\.|\\[\\.\\]|\\(\\.\\)|\\[dot\\]))+[\\p{L}][\\p{L}\\p{N}-]{1,62}";
const LINK = new RegExp(`h(?:tt|xx)ps?(?:://|\\[:\\]//|\\[://\\])[^\\s<>"“”«»]+|(?<![\\p{L}\\p{N}@._/-])(?:www\\.)?${HOST}(?::\\d{2,5})?(?:[/?#][^\\s<>"“”«»]*)?(?![\\p{L}\\p{N}@])`, "giu");

/** A full stop or bracket after a link belongs to the sentence. */
function trimEnd(link: string): string {
  let end = link.length;
  // How many closing brackets have no opening one.
  let round = link.split(")").length - link.split("(").length;
  let square = link.split("]").length - link.split("[").length;
  for (; end > 0; end--) {
    const last = link[end - 1]!;
    if (last === ")" && round > 0) round--;
    else if (last === "]" && square > 0) square--;
    else if (!/[.,;:!?'’*_~]/.test(last)) break;
  }
  return link.slice(0, end);
}

/** Keeps the first links, each once. The rest is only counted, so a text with thousands stays quick. */
class Collector {
  links: CheckedLink[] = [];
  more = 0;
  other = 0;
  private seen = new Set<string>();
  add(raw: string, visible: string | undefined, place?: { index: number; length: number }) {
    const key = `${refang(raw)}\n${visible ?? ""}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.links.length >= MAX_LINKS) {
      this.more++;
      return;
    }
    const link = checkLink(raw, visible);
    if (link) this.links.push({ ...link, ...place });
    else this.other++;
  }
}

function fromText(text: string): Collector {
  const out = new Collector();
  for (const m of text.matchAll(LINK)) {
    const raw = trimEnd(m[0]);
    if (!/^h(?:tt|xx)p/i.test(raw)) {
      const host = refang(raw).split(/[/?#:]/)[0]!;
      const ending = host.split(".").pop()!.toLowerCase();
      const lineStart = text.lastIndexOf("\n", m.index - 1) + 1;
      const lineEnd = text.indexOf("\n", m.index);
      const alone = text.slice(lineStart, lineEnd < 0 ? undefined : lineEnd).trim() === raw;
      const path = raw.length > host.length && /\/\S/.test(raw);
      if (!(COMMON_ENDINGS.has(ending) || alone || path || /^www\./i.test(raw))) continue;
      // "e.g", "Mr.Smith" and "report.com" need more than a dot: two letters on each side, and no capital after it.
      if (!alone && !path && !/^www\./i.test(raw) && (/\.\p{Lu}\p{Ll}/u.test(raw) || host.replace(/\.[^.]+$/, "").length < 2)) continue;
    }
    out.add(raw, undefined, { index: m.index, length: raw.length });
  }
  return out;
}

const looksLikeHtml = (text: string) => /<a\s[^<>]*href\s*=/i.test(text) || /<(?:html|body|form)[\s>]/i.test(text);
const attribute = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "").trim() : undefined;
};

function fromHtml(html: string): Collector {
  const out = new Collector();
  for (const m of html.matchAll(/<(a|area|form)\b([^<>]{0,10000})>/gi)) {
    const target = attribute(m[2]!, m[1]!.toLowerCase() === "form" ? "action" : "href");
    if (!target || target.startsWith("#")) continue;
    let visible = "";
    if (m[1]!.toLowerCase() === "a") {
      const from = m.index + m[0].length;
      const end = html.slice(from, from + 5_000).search(/<\/a\s*>|<a\s/i);
      visible = decodeEntities(html.slice(from, end < 0 ? from : from + end).replace(/<(?:style|script)[\s\S]*?<\/(?:style|script)>/gi, "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 300);
    }
    if (/^(?:https?:)?\/\//i.test(target) || /^h(?:tt|xx)p/i.test(target)) out.add(target.replace(/^\/\//, "https://"), visible);
    else out.other++;
  }
  return out;
}

/** Reads every link in a text, a message or HTML. The same link is listed once. */
export function checkLinks(text: string): LinkReport {
  const html = looksLikeHtml(text);
  const { links, other, more } = html ? fromHtml(text) : fromText(text);
  return { links, html, other: html ? other : 0, more };
}
