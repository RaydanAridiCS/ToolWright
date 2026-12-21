/**
 * Strict checks for kinds of pasted text that have a tool of their own. The home page box uses them. Each one returns
 * null as soon as it is not sure, because a wrong guess sends people to the wrong tool and "plain text" does not.
 */
import { inspectUuid } from "./ids";
import { detectDiagram } from "./mermaid-tools";
import { parseIp, parseNetwork, type Ip } from "./subnet-calculator";

const utc = (ms: number) =>
  `${new Date(ms).toISOString().slice(0, 19).replace("T", " ")} UTC`;

// ---------------------------------------------------------------------------------------------------------------
// One value

const FIRST_SECOND = 1_000_000_000; // 2001-09-09, the first one with ten digits
const LAST_SECOND = 2_208_988_800; // 2040-01-01. Later ones look like phone and article numbers.

/** A Unix timestamp in seconds or milliseconds between 2001 and 2039, with the moment it stands for. */
export function readUnixTimestamp(
  text: string,
): { unit: "seconds" | "milliseconds"; utc: string } | null {
  const s = text.trim();
  const unit = /^\d{10}(?:\.\d{1,9})?$/.test(s)
    ? "seconds"
    : /^\d{13}$/.test(s)
      ? "milliseconds"
      : null;
  if (!unit) return null;
  const seconds = unit === "seconds" ? Number(s) : Number(s) / 1000;
  return seconds >= FIRST_SECOND && seconds < LAST_SECOND
    ? { unit, utc: utc(seconds * 1000) }
    : null;
}

const DIGESTS: Readonly<Record<number, string>> = {
  32: "MD5",
  40: "SHA-1",
  64: "SHA-256",
  96: "SHA-384",
  128: "SHA-512",
};

/** A checksum in hex, alone or as a line of a checksum file ("3a7bd3e2…  setup.exe"), with the kind its length fits. */
export function readChecksum(
  text: string,
): { digest: string; algorithm: string; fileName?: string } | null {
  const m = /^([0-9a-f]+|[0-9A-F]+)(?: [ *](\S[^\r\n]*))?$/.exec(text.trim());
  const algorithm = m && DIGESTS[m[1]!.length];
  // A real one has both digits and letters. A long number, or a long row of one letter, is something else.
  if (
    !m ||
    !algorithm ||
    !/\d/.test(m[1]!) ||
    new Set(m[1]!.toLowerCase().match(/[a-f]/g)).size < 2
  )
    return null;
  return { digest: m[1]!, algorithm, ...(m[2] ? { fileName: m[2] } : {}) };
}

/** A UUID, also in braces or as "urn:uuid:…", with its version, and the time for a version that starts with one. */
export function readUuid(
  text: string,
): { version: number | "nil" | "max"; utc?: string } | null {
  const s = text
    .trim()
    .replace(/^urn:uuid:/i, "")
    .replace(/^\{(.*)\}$/, "$1");
  if (/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(s)) return { version: "nil" };
  if (/^f{8}-f{4}-f{4}-f{4}-f{12}$/i.test(s)) return { version: "max" };
  const found = s === s.trim() ? inspectUuid(s) : { valid: false };
  if (!found.valid || found.version === undefined) return null;
  return {
    version: found.version,
    ...(found.timestamp ? { utc: utc(Date.parse(found.timestamp)) } : {}),
  };
}

const attempt = <T>(run: () => T): T | null => {
  try {
    return run();
  } catch {
    return null;
  }
};

/** Written so that it cannot be a time, a hardware address or a name with "::" in it. */
const addressShaped = (s: string) =>
  /^\d{1,3}(?:\.\d{1,3}){3}$/.test(s) ||
  (/^\[?[0-9a-f:.]+\]?$/i.test(s) &&
    (s.match(/:/g)?.length ?? 0) >= 2 &&
    /\d/.test(s) &&
    !/^(?:[0-9a-f]{2}:){7}[0-9a-f]{2}$/i.test(s));

/** First and last address of "10.0.0.1 - 10.0.0.20", or null. */
export function readIpRange(
  text: string,
): { start: string; end: string } | null {
  if (text.length > 200) return null;
  const m = /^(\S+?)\s*[-\u2013]\s*(\S+)$/.exec(text.trim());
  if (!m || !addressShaped(m[1]!) || !addressShaped(m[2]!)) return null;
  const [start, end] = [
    attempt((): Ip => parseIp(m[1]!)),
    attempt((): Ip => parseIp(m[2]!)),
  ];
  return start &&
    end &&
    start.version === end.version &&
    start.value <= end.value
    ? { start: m[1]!, end: m[2]! }
    : null;
}

/** An IPv4 or IPv6 address, a network such as 10.0.0.0/8, or a range from one address to another. */
export function readIpText(
  text: string,
): { version: 4 | 6; shape: "address" | "network" | "range" } | null {
  const s = text.trim();
  if (s.length > 100) return null;
  const range = readIpRange(s);
  if (range)
    return { version: range.start.includes(":") ? 6 : 4, shape: "range" };
  const [address, prefix, ...more] = s.split("/");
  if (
    more.length ||
    !addressShaped(address!) ||
    (prefix !== undefined && !/^[\d.]+$/.test(prefix))
  )
    return null;
  const network = attempt(() => parseNetwork(s));
  return (
    network && {
      version: network.version,
      shape: prefix === undefined ? "address" : "network",
    }
  );
}

export interface DataUrl {
  /** The type written in the address, or "text/plain", which is what an address without one means. */
  mime: string;
  base64: boolean;
  /** Everything behind the comma. */
  payload: string;
}

/** The parts of a "data:" address, or null. */
export function readDataUrl(text: string): DataUrl | null {
  const m =
    /^data:([a-z0-9][\w.+-]*\/[\w.+-]+)?((?:;[\w.+-]+=[^;,\s]+)*)(;base64)?,(\S[\s\S]*)$/i.exec(
      text.trim(),
    );
  if (!m) return null;
  const base64 = Boolean(m[3]);
  const payload = m[4]!;
  if (base64 ? !/^[\w+/%\s-]+={0,2}$/.test(payload) : /[\r\n]/.test(payload))
    return null;
  // Without a type it could be a sentence such as "data:,and more", so it has to be one piece.
  if (!m[1] && /\s/.test(payload)) return null;
  return { mime: (m[1] ?? "text/plain").toLowerCase(), base64, payload };
}

// ---------------------------------------------------------------------------------------------------------------
// Headers

interface Head {
  /** "HTTP/1.1 200 OK" or "GET / HTTP/1.1". */
  start: boolean;
  headers: { name: string; value: string }[];
  /** Lines that are no header and do not continue one. */
  other: number;
  /** There is more text after the first empty line. */
  body: boolean;
}

const START_LINE =
  /^(?:HTTP\/\d(?:\.\d)?\s+\d{3}(?:\s.*)?|[A-Z]+\s+\S+\s+HTTP\/\d(?:\.\d)?)\s*$/;

/** The lines up to the first empty one, read as headers. Only the start of a long text is looked at. */
function readHead(text: string): Head {
  const lines = text.trim().slice(0, 64_000).split(/\r?\n/);
  const end = lines.findIndex((l) => !l.trim());
  const head: Head = {
    start: START_LINE.test(lines[0]!),
    headers: [],
    other: 0,
    body: end >= 0,
  };
  for (const line of lines.slice(
    head.start || /^From \S+@\S+ /.test(lines[0]!) ? 1 : 0,
    end < 0 ? undefined : end,
  )) {
    const m = /^(:?[A-Za-z][\w-]*):(?!\/\/)[ \t]*(.*)$/.exec(line);
    if (m) head.headers.push({ name: m[1]!.toLowerCase(), value: m[2]! });
    else if (!/^[ \t]/.test(line) || head.headers.length === 0) head.other++;
  }
  return head;
}

const count = (head: Head, pattern: RegExp) =>
  new Set(head.headers.filter((h) => pattern.test(h.name)).map((h) => h.name))
    .size;

/** Names that hardly occur outside of HTTP. */
const HTTP_ONLY =
  /^(?::(?:status|method|path|authority|scheme)|accept-(?:encoding|language|ranges)|access-control-[a-z-]+|cache-control|content-(?:type|length|encoding|disposition|security-policy|security-policy-report-only)|set-cookie|etag|if-(?:none-match|modified-since)|last-modified|permissions-policy|referrer-policy|sec-[a-z-]+|strict-transport-security|transfer-encoding|user-agent|www-authenticate|cross-origin-[a-z-]+|x-(?:content-type-options|frame-options|powered-by|xss-protection|requested-with|forwarded-(?:for|proto|host)))$/;
/** Names of HTTP headers that are ordinary words as well. */
const HTTP_TOO =
  /^(?:accept|age|alt-svc|authorization|connection|cookie|date|expires|host|location|origin|pragma|range|referer|server|vary|via)$/;

/** Request or response headers, with or without their first line. */
export function isHttpHeaders(text: string): boolean {
  const head = readHead(text);
  if (head.headers.length === 0 || head.other > 0) return false;
  if (head.start) return true;
  // Without the first line, a settings file can look the same. So it takes two names that only HTTP uses.
  const own = count(head, HTTP_ONLY);
  return (
    !head.body &&
    own >= 2 &&
    (own + count(head, HTTP_TOO)) * 2 >= head.headers.length
  );
}

const MAIL_ONLY =
  /^(?:received|return-path|message-id|dkim-signature|authentication-results|received-spf|mime-version|delivered-to|x-(?:mailer|received|originating-ip|google-smtp-source|spam-[a-z-]+)|arc-[a-z-]+|list-unsubscribe)$/;

/** The headers of an email, alone or with the message below them. */
export function isEmailHeaders(text: string): boolean {
  const head = readHead(text);
  if (
    head.start ||
    head.headers.length < 3 ||
    head.other * 3 > head.headers.length
  )
    return false;
  const value = (name: string) =>
    head.headers.find((h) => h.name === name)?.value ?? "";
  const own = count(head, MAIL_ONLY);
  const written =
    /@/.test(value("from")) &&
    Boolean(value("date")) &&
    Boolean(value("to") || value("subject"));
  return (
    written ||
    (own >= 2 &&
      (/\S+@\S+/.test(value("from")) ||
        /\b(?:from|by)\s+\S+/.test(value("received"))))
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Code

/** Names that nobody writes in a normal text. */
const OWN_WORD =
  /^(?:sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|gitGraph(?:\s+(?:LR|TB|BT))?|quadrantChart|requirementDiagram|C4(?:Context|Container|Component|Dynamic|Deployment)|(?:xychart|sankey|block|packet|architecture|radar)-beta(?:\s+horizontal)?)\s*[:;]?\s*$/;

/** The name of the kind of Mermaid diagram, or null. */
export function readMermaidKind(text: string): string | null {
  const { kind, body } = detectDiagram(text);
  if (!kind) return null;
  const [first = "", ...rest] = body.split(/\r?\n/);
  const lines = rest.filter((l) => l.trim());
  const has = (pattern: RegExp) => lines.some((l) => pattern.test(l));
  const sure =
    // A flowchart can stand on one line, with semicolons.
    /^(?:graph|flowchart(?:-elk)?)\s+(?:TB|TD|BT|RL|LR)\s*(?:;.*\S.*|;?\s*)$/.test(
      first,
    )
      ? lines.length > 0 || /;\s*\S/.test(first)
      : OWN_WORD.test(first)
        ? lines.length > 0
        : // The other names are ordinary words, so the lines below have to fit too.
          /^pie(?:\s+showData)?(?:\s+title\s.+)?\s*$/.test(first)
          ? has(/^\s*"[^"]+"\s*:\s*[\d.]+\s*$/)
          : /^gantt\s*$/.test(first)
            ? has(/^\s*(?:dateFormat|section|axisFormat)\s+\S/)
            : /^journey\s*$/.test(first)
              ? has(/^\s*[^:]+:\s*[0-9]\s*(?::|$)/)
              : /^timeline\s*$/.test(first)
                ? has(/^\s*\S.*\s:\s\S/) && has(/^\s+\S/)
                : /^mindmap\s*$/.test(first)
                  ? lines.length > 1 && lines.every((l) => /^\s+\S/.test(l))
                  : false;
  return sure ? kind.label : null;
}

const INSTRUCTION =
  /^(?:RUN|CMD|LABEL|MAINTAINER|EXPOSE|ENV|ADD|COPY|ENTRYPOINT|VOLUME|USER|WORKDIR|ARG|ONBUILD|STOPSIGNAL|HEALTHCHECK|SHELL)\s+\S/;

/** Starts with FROM and an image, with at least one more instruction after it. */
export function isDockerfile(text: string): boolean {
  if (!/^\s*(?:#|ARG\s|FROM\s)/.test(text)) return false;
  const lines = text
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/^\s*#/.test(l));
  const from = lines.findIndex((l) => !/^ARG\s+\w+/.test(l));
  if (
    from < 0 ||
    !/^FROM\s+(?:--platform=\S+\s+)?[\w$][\w./:@${}-]*(?:\s+(?:AS|as)\s+[\w.-]+)?\s*$/.test(
      lines[from]!,
    )
  )
    return false;
  return lines.slice(from + 1).some((l) => INSTRUCTION.test(l));
}

const balanced = (text: string) => {
  let depth = 0;
  for (const c of text) {
    if (c === "{") depth++;
    else if (c === "}" && --depth < 0) return false;
  }
  return depth === 0;
};

const NAME = "[A-Za-z_]\\w*";
const OPERATION = new RegExp(
  `^(?:(?:query|mutation|subscription)(?:\\s+${NAME})?\\s*(?:\\(\\s*\\$[^)]*\\)\\s*)?(?:@${NAME}[^{]*)?|fragment\\s+${NAME}\\s+on\\s+${NAME}\\s*(?:@${NAME}[^{]*)?)\\{\\s*(?:\\.\\.\\.|${NAME})`,
);
/** The short form of a query: a field with fields of its own. */
const SHORT_QUERY =
  /^\{\s*[a-z_]\w*\s*(?:\([^(){}]*\)\s*)?\{\s*(?:\.\.\.|[A-Za-z_])/;
const DEFINITION = new RegExp(
  `^(?:""\\s*)?(?:extend\\s+)?(?:type|interface|input)\\s+${NAME}(?:\\s+implements\\s+[\\w\\s&]+?)?\\s*(?:@${NAME}[^{]*)?\\{`,
);
/** A field with a built-in type, or one marked as required. TypeScript writes neither. */
const SCHEMA_FIELD = new RegExp(
  `(?:^|[{,\\s])${NAME}\\s*(?:\\([^()]*\\))?\\s*:\\s*(?:\\[*(?:ID|String|Int|Float|Boolean)\\b|\\[*${NAME}[\\]!]*!)`,
);

/** A GraphQL query or a GraphQL schema, or null. */
export function readGraphqlKind(text: string): "query" | "schema" | null {
  if (
    !/^\s*(?:["#{]|(?:query|mutation|subscription|fragment|extend|type|interface|input|enum|scalar|union|schema|directive)\b)/.test(
      text,
    )
  )
    return null;
  // Descriptions, strings and comments can hold any text, so they are left out first.
  const code = text
    .replace(/"""[\s\S]*?"""/g, "")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/#.*$/gm, "")
    .trim();
  if (/;|=>|\?:/.test(code) || !balanced(code)) return null;
  if (OPERATION.test(code) || SHORT_QUERY.test(code)) return "query";
  const definition =
    DEFINITION.test(code) ||
    /^(?:""\s*)?(?:enum|scalar|union|schema|directive)\b/.test(code);
  return definition &&
    /\{/.test(code) &&
    (SCHEMA_FIELD.test(code) ||
      /^type\s+(?:Query|Mutation|Subscription)\b/.test(code))
    ? "schema"
    : null;
}
