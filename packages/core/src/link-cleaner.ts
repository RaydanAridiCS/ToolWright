/**
 * Takes tracking parameters out of links: out of one address, or out of every link in a text. An address is never
 * rewritten. The parameter is cut out and every other character stays as it was.
 *
 * What is on the list, read on 22 December 2026:
 * - [GA]  Campaign tags: https://support.google.com/analytics/answer/10917952
 * - [GL]  Cross-domain linker (_gl): https://support.google.com/analytics/answer/10071811
 * - [ADS] gclid: https://support.google.com/google-ads/answer/3095550, gbraid and wbraid:
 *         https://support.google.com/google-ads/answer/10417364, dclid:
 *         https://support.google.com/campaignmanager/answer/9182069
 * - [CM]  Click IDs of other networks: https://support.google.com/campaignmanager/answer/16742554
 * - [MC]  srsltid: https://support.google.com/merchants/answer/15191080
 * - [FB]  fbclid: https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/fbp-and-fbc
 * - [TT]  ttclid: https://ads.tiktok.com/help/article/tiktok-click-id
 * - [LI]  li_fat_id: https://learn.microsoft.com/en-us/linkedin/marketing/conversions/enabling-first-party-cookies
 * - [HS]  HubSpot: https://knowledge.hubspot.com/marketing-email/links-in-emails-or-ctas-lead-to-an-error-page
 * - [KX]  Klaviyo: https://help.klaviyo.com/hc/en-us/articles/360034666712
 * - [MT]  Matomo: https://matomo.org/faq/how-to/faq_120
 * - [FX]  What Firefox removes itself: https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/query-stripping/records
 *         and StripOnShare.json in toolkit/components/antitracking/StripOnShareLists of its source
 * - [AG]  AdGuard's list of tracking parameters, used only for the share tags of single sites:
 *         https://github.com/AdguardTeam/AdguardFilters/tree/master/TrackParamFilter
 *
 * Plain words that Firefox lists for every site, such as "var", "adid" and "rtid", are left out on purpose: another
 * site can need them to open the page.
 */

interface Rule {
  names: RegExp;
  /** Who adds it, or what it is for. */
  from: string;
}

interface SiteRule extends Rule {
  site: string;
  /** Tested against the host and the path, as in "www.example.com/a/b". */
  where: RegExp;
}

const EVERYWHERE: readonly Rule[] = [
  { names: /^utm_[\w-]+$/, from: "Campaign tag" }, // GA
  { names: /^(?:gclid|gbraid|wbraid|dclid|gclsrc|gad_source|gad_campaignid)$/, from: "Google ads" }, // ADS, FX
  { names: /^srsltid$/, from: "Google Shopping" }, // MC
  { names: /^(?:_gl|_ga)$/, from: "Google Analytics" }, // GL, FX
  { names: /^(?:fbclid|igshid)$/, from: "Facebook and Instagram" }, // FB, FX
  { names: /^msclkid$/, from: "Microsoft ads" }, // FX
  { names: /^(?:twclid|ref_src)$/, from: "X (Twitter)" }, // FX
  { names: /^ttclid$/, from: "TikTok ads" }, // TT
  { names: /^li_fat_id$/, from: "LinkedIn ads" }, // LI
  { names: /^epik$/, from: "Pinterest" }, // FX
  { names: /^sccid$/, from: "Snapchat ads" }, // CM
  { names: /^rdt_cid$/, from: "Reddit ads" }, // CM
  { names: /^vmcid$/, from: "Yahoo ads" }, // CM
  { names: /^(?:yclid|ysclid)$/, from: "Yandex" }, // FX
  { names: /^(?:_hsenc|_hsmi|__hstc|__hssc|__hsfp|hsctatracking|hsa_[a-z]+)$/, from: "HubSpot" }, // HS, FX
  { names: /^(?:mc_cid|mc_eid)$/, from: "Mailchimp" }, // FX
  { names: /^(?:_kx|_ke)$/, from: "Klaviyo" }, // KX, FX
  { names: /^mkt_tok$/, from: "Marketo" }, // FX
  { names: /^(?:oly_anon_id|oly_enc_id|vero_id|vero_conv|__s)$/, from: "Email newsletter" }, // FX
  { names: /^(?:mtm|matomo|pk|piwik)_(?:campaign|keyword|kwd|source|medium|content|cid|group|placement)$/, from: "Matomo" }, // MT, FX
  { names: /^(?:wickedid|_openstat|ef_id|s_kwcid|ndclid|wt_mc|_branch_match_id)$/, from: "Ad or campaign tag" }, // FX
];

const ON_ONE_SITE: readonly SiteRule[] = [
  { site: "Amazon", where: /^(?:[\w-]+\.)*amazon\.(?:com?\.)?[a-z]{2,3}\//, names: /^(?:ref_?|pd_rd_\w+|pf_rd_\w+|crid|sprefix|dib|dib_tag|content-id)$/, from: "Amazon" }, // FX
  { site: "X", where: /^(?:[\w-]+\.)*(?:twitter|x)\.com\//, names: /^ref_url$/, from: "X (Twitter)" }, // FX
  { site: "X", where: /^(?:[\w-]+\.)*(?:twitter|x)\.com\/[^/]+\/status\//, names: /^[st]$/, from: "X (Twitter) share tag" }, // AG
  { site: "YouTube", where: /^(?:(?:[\w-]+\.)*youtube\.com|youtu\.be)\//, names: /^(?:si|pp)$/, from: "YouTube share tag" }, // AG
  { site: "Spotify", where: /^(?:[\w-]+\.)*spotify\.com\//, names: /^si$/, from: "Spotify share tag" }, // FX
  { site: "Instagram", where: /^(?:[\w-]+\.)*instagram\.com\//, names: /^(?:igsh|ig_rid)$/, from: "Instagram share tag" }, // FX, AG
  { site: "Threads", where: /^(?:[\w-]+\.)*threads\.(?:com|net)\//, names: /^xmt$/, from: "Threads share tag" }, // AG
  { site: "Facebook", where: /^(?:[\w-]+\.)*facebook\.com\//, names: /^(?:mibextid|__tn__|__cft__\[\d+\])$/, from: "Facebook" }, // FX, AG
  { site: "TikTok", where: /^(?:[\w-]+\.)*tiktok\.com\//, names: /^(?:_[trd]|is_from_webapp|sender_device|share_app_id|share_link_id|social_share_type|tt_from)$/, from: "TikTok share tag" }, // AG
  { site: "LinkedIn", where: /^(?:[\w-]+\.)*linkedin\.com\//, names: /^(?:rcm|lipi|trk|trackingid)$/, from: "LinkedIn" }, // FX, AG
  { site: "Reddit", where: /^(?:[\w-]+\.)*reddit\.com\//, names: /^(?:share_id|ref_source|ref_campaign)$/, from: "Reddit" }, // AG
  { site: "Wikipedia", where: /^(?:[\w-]+\.)*(?:wikipedia|wikimedia)\.org\//, names: /^wprov$/, from: "Wikipedia" }, // FX
  { site: "Bilibili", where: /^(?:[\w-]+\.)*bilibili\.com\//, names: /^spm_id_from$/, from: "Bilibili" }, // FX
];

/**
 * "ref" often names the page somebody came from, but on some sites it picks what opens: a branch or version on GitHub
 * (https://docs.github.com/en/rest/repos/contents) and in Terraform (https://developer.hashicorp.com/terraform/language/modules/sources).
 * So it is found and shown, and only goes when the visitor asks for it.
 */
const UNSURE: Rule = { names: /^ref$/, from: "Can be a tag, or a version that the page needs" };

export interface FoundParameter {
  /** What `keep` and `remove` take: the name in small letters, with the site in front if it is only tracking there. */
  id: string;
  /** The name as it stands in the first link that has it. */
  name: string;
  from: string;
  /** Set when it is tracking on this site only. */
  site?: string;
  /** How often it was found. */
  count: number;
  removed: boolean;
  /** Kept unless asked for, because some sites need it. */
  unsure: boolean;
}

export interface CleanLinksOptions {
  /** Ids of parameters that stay. */
  keep?: Iterable<string>;
  /** Ids of unsure parameters that go. */
  remove?: Iterable<string>;
}

export interface CleanedText {
  text: string;
  /** Links in the text, and how many of them were changed. */
  links: number;
  changed: number;
  /** In the order in which they were first found. */
  parameters: FoundParameter[];
}

/** Says whether a parameter goes. */
type Decide = (name: string, address: string) => boolean;

const decode = (name: string): string => {
  try {
    return decodeURIComponent(name.replace(/\+/g, " "));
  } catch {
    return name;
  }
};

function classify(name: string, address: string): Omit<FoundParameter, "count" | "removed"> | null {
  const key = name.toLowerCase();
  const site = ON_ONE_SITE.find((rule) => rule.names.test(key) && rule.where.test(address));
  if (site) return { id: `${site.site.toLowerCase()}:${key}`, name, from: site.from, site: site.site, unsure: false };
  const rule = EVERYWHERE.find((r) => r.names.test(key));
  if (rule) return { id: key, name, from: rule.from, unsure: false };
  return UNSURE.names.test(key) ? { id: key, name, from: UNSURE.from, unsure: true } : null;
}

/** "a=1&b=2" without the parts that go. In HTML the "&" is written "&amp;", and stays that way. */
function cutPairs(pairs: string, address: string, goes: Decide): string | null {
  const parts = pairs.split(/(&(?:amp;|#38;|#x26;)?)/i);
  let out = "";
  let cut = false;
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i] as string;
    const equals = part.indexOf("=");
    if (part && goes(decode(equals === -1 ? part : part.slice(0, equals)), address)) cut = true;
    else out += (out || i === 0 ? (parts[i - 1] ?? "") : "") + part;
  }
  return cut ? out : null;
}

/** One address without the parameters that go. The address itself if there are none. */
function cutAddress(url: string, address: string, goes: Decide): string {
  const hashAt = url.indexOf("#");
  let front = hashAt === -1 ? url : url.slice(0, hashAt);
  let hash = hashAt === -1 ? "" : url.slice(hashAt + 1);
  const queryAt = front.indexOf("?");
  if (queryAt !== -1) {
    const query = cutPairs(front.slice(queryAt + 1), address, goes);
    if (query !== null) front = front.slice(0, queryAt) + (query ? `?${query}` : "");
  }
  // Campaign tags are also written after the "#", on their own or behind the path of an app.
  const inner = hash.indexOf("?");
  const pairs = cutPairs(hash.slice(inner + 1), address, goes);
  if (pairs !== null) hash = inner === -1 ? pairs : hash.slice(0, inner) + (pairs ? `?${pairs}` : "");
  return hashAt === -1 || (pairs !== null && !hash) ? front : `${front}#${hash}`;
}

/** Host and path in small letters, for the rules of single sites. Null when this is not an address. */
function addressOf(url: string): string | null {
  try {
    const { hostname, pathname } = new URL(/^www\./i.test(url) ? `https://${url}` : url);
    return hostname ? `${hostname}${pathname || "/"}`.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Removes the known tracking parameters from one address. Throws a TypeError when it is not an address. */
export function stripTracking(url: string): string {
  const { hostname, pathname } = new URL(url);
  return cutAddress(url, `${hostname}${pathname || "/"}`.toLowerCase(), (name, address) => classify(name, address)?.unsure === false);
}

// ---------------------------------------------------------------------------------------------------------------
// Links in a text.

const LINK_START = /(?<![A-Za-z0-9])(?:[a-z][a-z0-9+.-]{1,30}:\/\/|www\.)(?=[^\s.])/gi;
/** Never part of an address: spaces, quotes, angle brackets, a backslash, invisible marks and the punctuation of other scripts. */
const LINK_STOP = /[\s\p{Cc}<>"`\\\u00AB\u00BB\u060C\u061B\u061F\u200B-\u200F\u2018-\u201F\u2026\u2028-\u202E\u2039\u203A\u2060-\u2069\u3000-\u303F\uFF00-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]/u;
/** A quote or an angle bracket written as HTML. */
const HTML_STOP = /^&(?:quot|apos|lt|gt|nbsp|#0*3[49]|#x0*2[27]|#0*6[02]|#x0*3[ce]);/i;
const CLOSES: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
/** Belongs to the sentence when it stands at the end: punctuation, Markdown marks and a citation such as [1]. */
const TAIL = /(?:[.,;:!?'*]|~~|\[\^?\d{1,3}\])$/;

/** Where the link that starts at `from` ends. */
function linkEnd(text: string, from: number, body: number, lineStart: number): number {
  const depth: Record<string, number> = { "(": 0, "[": 0, "{": 0 };
  const quoted = text[from - 1] === "'";
  let row: boolean | null = null;
  let end = body;
  for (; end < text.length; end++) {
    const ch = text[end] as string;
    if (LINK_STOP.test(ch) || (quoted && ch === "'")) break;
    if (ch in depth) depth[ch]!++;
    // A bracket that was opened before the link closes after it: (https://…) and [text](https://…).
    else if (ch in CLOSES && depth[CLOSES[ch] as string]!-- === 0) break;
    else if (ch === "&" && HTML_STOP.test(text.slice(end, end + 10))) break;
    else if (ch === "|" && (row ??= /^\s*\|/.test(text.slice(lineStart, lineStart + 200)))) break;
  }
  for (;;) {
    const last = text.slice(Math.max(body, end - 6), end);
    const tail = /&(?:amp|#38|#x26);$/i.test(last) ? null : TAIL.exec(last);
    if (tail) end -= tail[0].length;
    // An underscore can be the last character of an ID, so it only goes when one was opened before the link.
    else if (last.endsWith("_") && /(?:^|[\s([{>"'*])_{1,3}(?=\S)[^_]*$/.test(text.slice(Math.max(lineStart, from - 500), from + 1))) end--;
    else return end;
  }
}

/**
 * A value that runs into a sentence without a space, as in "?utm_source=x这是": the sentence is not part of the link.
 * Only the last parameter can do that, and only when its value starts with a plain character.
 */
function withoutSentence(link: string): string {
  const part = Math.max(link.lastIndexOf("?"), link.lastIndexOf("&"), link.lastIndexOf("#"), link.lastIndexOf(";"));
  const equals = link.indexOf("=", part);
  if (part === -1 || equals === -1) return link;
  const plain = (/^[\x21-\x7E]*/.exec(link.slice(equals + 1)) as RegExpExecArray)[0].length;
  return plain ? link.slice(0, equals + 1 + plain) : link;
}

/** Cleans every link in a text. Links start with "https://", "www." or any other "name://". */
export function cleanLinks(text: string, options: CleanLinksOptions = {}): CleanedText {
  const keep = new Set(options.keep);
  const remove = new Set(options.remove);
  const found = new Map<string, FoundParameter>();
  const goes: Decide = (name, address) => {
    const kind = classify(name, address);
    if (!kind) return false;
    const entry = found.get(kind.id) ?? { ...kind, count: 0, removed: kind.unsure ? remove.has(kind.id) : !keep.has(kind.id) };
    entry.count++;
    found.set(kind.id, entry);
    return entry.removed;
  };

  let out = "";
  let done = 0;
  let links = 0;
  let changed = 0;
  let lineStart = 0;
  LINK_START.lastIndex = 0;
  for (let start = LINK_START.exec(text); start; start = LINK_START.exec(text)) {
    const from = start.index;
    for (let n = text.indexOf("\n", lineStart); n !== -1 && n < from; n = text.indexOf("\n", n + 1)) lineStart = n + 1;
    const end = linkEnd(text, from, LINK_START.lastIndex, lineStart);
    const link = withoutSentence(text.slice(from, end));
    LINK_START.lastIndex = from + link.length;
    const address = addressOf(link);
    if (address === null) continue;
    links++;
    const clean = cutAddress(link, address, goes);
    if (clean !== link) {
      changed++;
      out += text.slice(done, from) + clean;
      done = from + link.length;
    }
  }
  return { text: out + text.slice(done), links, changed, parameters: [...found.values()] };
}
