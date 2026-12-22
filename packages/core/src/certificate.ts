/**
 * Certificate Decoder: reads X.509 certificates and signing requests (RFC 5280, RFC 2986) from PEM or DER, puts a chain
 * in order, and checks who signed what with Web Crypto. A private key is recognised and never read.
 *
 * Why a reader of our own: @peculiar/x509 3.1.0 (MIT, looked at on 2026-12-22) does all this and much more, such as
 * making certificates. Bundled for a browser it is 200 kB (53 kB gzip) from 17 packages, and this file is 15 kB (6 kB
 * gzip) with none. This page only reads, and the tests compare what it reads with the X509Certificate class of Node.js.
 */

export const CERT_LIMITS = { fileBytes: 1024 * 1024, items: 50 } as const;

/* ----------------------------------------------------------------------------------------------- */
/* DER                                                                                              */
/* ----------------------------------------------------------------------------------------------- */

/** One value of a DER file: its tag, where its header starts, and where its content starts and ends. */
interface Der {
  tag: number;
  start: number;
  from: number;
  to: number;
}
class Damaged extends Error {}
const SEQUENCE = 0x30;
const SET = 0x31;
const INTEGER = 0x02;
const BIT_STRING = 0x03;
const OCTET_STRING = 0x04;
const OID = 0x06;

function readDer(bytes: Uint8Array, at: number, end: number): Der {
  if (at + 2 > end) throw new Damaged("It ends too early.");
  const tag = bytes[at] as number;
  if ((tag & 0x1f) === 0x1f) throw new Damaged("It has a part of an unknown kind.");
  let from = at + 2;
  let length = bytes[at + 1] as number;
  if (length >= 0x80) {
    const count = length & 0x7f;
    if (count === 0 || count > 4 || from + count > end) throw new Damaged("One of its lengths is wrong.");
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + (bytes[from + i] as number);
    from += count;
  }
  if (from + length > end) throw new Damaged("It ends too early.");
  return { tag, start: at, from, to: from + length };
}

/** A file or a block, with the reading of its parts. */
class Bytes {
  constructor(readonly data: Uint8Array) {}
  root() {
    return readDer(this.data, 0, this.data.length);
  }
  children(node: Der): Der[] {
    const out: Der[] = [];
    for (let at = node.from; at < node.to; ) {
      const child = readDer(this.data, at, node.to);
      out.push(child);
      at = child.to;
    }
    return out;
  }
  expect(node: Der | undefined, tag: number): Der {
    if (node?.tag !== tag) throw new Damaged("Its parts are not in the right order.");
    return node;
  }
  /** The parts of a SEQUENCE. */
  parts(node: Der | undefined, tag = SEQUENCE): Der[] {
    return this.children(this.expect(node, tag));
  }
  whole(node: Der) {
    return this.data.slice(node.start, node.to);
  }
  content(node: Der) {
    return this.data.slice(node.from, node.to);
  }
  oid(node: Der | undefined): string {
    const { from, to } = this.expect(node, OID);
    const numbers: number[] = [];
    let value = 0;
    for (let i = from; i < to; i++) {
      const byte = this.data[i] as number;
      value = value * 128 + (byte & 0x7f);
      if (byte < 0x80) {
        numbers.push(value);
        value = 0;
      }
    }
    const first = numbers[0] ?? 0;
    const top = Math.min(2, Math.floor(first / 40));
    return [top, first - top * 40, ...numbers.slice(1)].join(".");
  }
  /** The bytes of a BIT STRING, without the count of unused bits at its start. */
  bits(node: Der | undefined) {
    const { from, to } = this.expect(node, BIT_STRING);
    return this.data.slice(from + 1, to);
  }
  text(node: Der): string {
    const content = this.content(node);
    const kind = node.tag & 0x1f;
    if (kind === 0x1e || kind === 0x1c) {
      let out = "";
      const size = kind === 0x1e ? 2 : 4;
      for (let i = 0; i + size <= content.length; i += size) {
        const code = content.slice(i, i + size).reduce((sum, byte) => sum * 256 + byte, 0);
        out += size === 2 ? String.fromCharCode(code) : code <= 0x10ffff ? String.fromCodePoint(code) : "\ufffd";
      }
      return visible(out);
    }
    return visible(kind === 0x0c ? new TextDecoder().decode(content) : new TextDecoder("latin1").decode(content));
  }
  time(node: Der | undefined): string {
    const text = node ? new TextDecoder("latin1").decode(this.content(node)) : "";
    const match = (node?.tag === 0x17 ? /^()(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?Z$/ : /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/).exec(text);
    if (!match) throw new Damaged("One of its dates cannot be read.");
    const [, century, year, month, day, hour, minute, second = "00"] = match;
    const iso = `${century || (Number(year) >= 50 ? "19" : "20")}${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
    if (Number.isNaN(Date.parse(iso))) throw new Damaged("One of its dates cannot be read.");
    return iso;
  }
}

/** Marks that nobody sees could make one name look like another, so they are written out. */
const visible = (text: string) => text.replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, (mark) => `\\u${mark.charCodeAt(0).toString(16).padStart(4, "0")}`);
const hex = (bytes: Uint8Array, sign = ":") => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join(sign);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

/* ----------------------------------------------------------------------------------------------- */
/* Names of the numbers                                                                             */
/* ----------------------------------------------------------------------------------------------- */

const NAME_PARTS: Record<string, string> = {
  "2.5.4.3": "Common name", "2.5.4.4": "Surname", "2.5.4.5": "Serial number", "2.5.4.6": "Country", "2.5.4.7": "Place", "2.5.4.8": "State or region", "2.5.4.9": "Street",
  "2.5.4.10": "Organisation", "2.5.4.11": "Unit", "2.5.4.12": "Title", "2.5.4.15": "Kind of business", "2.5.4.17": "Postal code", "2.5.4.42": "Given name", "2.5.4.97": "Organisation number",
  "1.2.840.113549.1.9.1": "Email", "0.9.2342.19200300.100.1.25": "Domain part", "0.9.2342.19200300.100.1.1": "User",
  "1.3.6.1.4.1.311.60.2.1.1": "Registered in, place", "1.3.6.1.4.1.311.60.2.1.2": "Registered in, state", "1.3.6.1.4.1.311.60.2.1.3": "Registered in, country",
};
const CURVES: Record<string, { name: string; bits: number }> = {
  "1.2.840.10045.3.1.7": { name: "P-256", bits: 256 }, "1.3.132.0.34": { name: "P-384", bits: 384 }, "1.3.132.0.35": { name: "P-521", bits: 521 }, "1.3.132.0.10": { name: "secp256k1", bits: 256 },
  "1.3.36.3.3.2.8.1.1.7": { name: "brainpoolP256r1", bits: 256 }, "1.3.36.3.3.2.8.1.1.11": { name: "brainpoolP384r1", bits: 384 }, "1.3.36.3.3.2.8.1.1.13": { name: "brainpoolP512r1", bits: 512 },
};
const KEYS: Record<string, string> = { "1.3.101.110": "X25519", "1.3.101.111": "X448", "1.3.101.112": "Ed25519", "1.3.101.113": "Ed448", "1.2.840.10040.4.1": "DSA", "2.16.840.1.101.3.4.3.17": "ML-DSA-44", "2.16.840.1.101.3.4.3.18": "ML-DSA-65", "2.16.840.1.101.3.4.3.19": "ML-DSA-87" };
const RSA = "1.2.840.113549.1.1.1";
const RSA_PSS = "1.2.840.113549.1.1.10";
const EC = "1.2.840.10045.2.1";
const HASHES: Record<string, string> = { "1.3.14.3.2.26": "SHA-1", "2.16.840.1.101.3.4.2.1": "SHA-256", "2.16.840.1.101.3.4.2.2": "SHA-384", "2.16.840.1.101.3.4.2.3": "SHA-512", "2.16.840.1.101.3.4.2.4": "SHA-224" };
type Scheme = "RSA" | "RSA-PSS" | "ECDSA" | "DSA" | "other";
const SIGNATURES: Record<string, { scheme: Scheme; hash: string; name: string }> = Object.fromEntries(
  (
    [
      ["1.2.840.113549.1.1.2", "RSA", "MD2"], ["1.2.840.113549.1.1.4", "RSA", "MD5"], ["1.2.840.113549.1.1.5", "RSA", "SHA-1"], ["1.2.840.113549.1.1.14", "RSA", "SHA-224"],
      ["1.2.840.113549.1.1.11", "RSA", "SHA-256"], ["1.2.840.113549.1.1.12", "RSA", "SHA-384"], ["1.2.840.113549.1.1.13", "RSA", "SHA-512"],
      ["1.2.840.10045.4.1", "ECDSA", "SHA-1"], ["1.2.840.10045.4.3.1", "ECDSA", "SHA-224"], ["1.2.840.10045.4.3.2", "ECDSA", "SHA-256"], ["1.2.840.10045.4.3.3", "ECDSA", "SHA-384"], ["1.2.840.10045.4.3.4", "ECDSA", "SHA-512"],
      ["1.2.840.10040.4.3", "DSA", "SHA-1"], ["2.16.840.1.101.3.4.3.2", "DSA", "SHA-256"],
    ] as const
  ).map(([oid, scheme, hash]) => [oid, { scheme, hash, name: `${scheme} with ${hash}` }]),
);
const KEY_USES = ["Digital signature", "Non-repudiation", "Key encipherment", "Data encipherment", "Key agreement", "Signing certificates", "Signing revocation lists", "Only encipher", "Only decipher"];
const PURPOSES: Record<string, string> = {
  "2.5.29.37.0": "Any purpose", "1.3.6.1.5.5.7.3.1": "Web server", "1.3.6.1.5.5.7.3.2": "Client login", "1.3.6.1.5.5.7.3.3": "Code signing", "1.3.6.1.5.5.7.3.4": "Email", "1.3.6.1.5.5.7.3.8": "Time stamps", "1.3.6.1.5.5.7.3.9": "Revocation answers (OCSP)",
};
const EXTENSIONS: Record<string, string> = {
  "2.5.29.14": "Subject key identifier", "2.5.29.15": "Key usage", "2.5.29.16": "Private key usage period", "2.5.29.17": "Subject alternative names", "2.5.29.18": "Issuer alternative names", "2.5.29.19": "Basic constraints", "2.5.29.30": "Name constraints",
  "2.5.29.31": "Revocation list addresses", "2.5.29.32": "Policies", "2.5.29.35": "Authority key identifier", "2.5.29.36": "Policy constraints", "2.5.29.37": "Extended key usage", "2.5.29.54": "Inhibit any policy", "1.3.6.1.5.5.7.1.1": "Issuer information", "1.3.6.1.5.5.7.1.24": "OCSP must staple",
  "1.3.6.1.4.1.11129.2.4.2": "Certificate transparency timestamps", "1.3.6.1.4.1.11129.2.4.3": "Certificate transparency precertificate",
};

/* ----------------------------------------------------------------------------------------------- */
/* Certificates                                                                                     */
/* ----------------------------------------------------------------------------------------------- */

export interface NamePart {
  label: string;
  value: string;
}
export interface AltName {
  kind: "Domain" | "IP address" | "Email" | "Address" | "Other";
  value: string;
}
export interface PublicKeyInfo {
  type: string;
  /** Null when the kind is unknown. */
  bits: number | null;
  detail: string;
  /** The whole SubjectPublicKeyInfo. Two items with the same bytes here belong to the same private key. */
  spki: Uint8Array;
}
export interface SignatureInfo {
  name: string;
  oid: string;
  scheme: Scheme;
  hash: string;
  saltLength: number;
  value: Uint8Array;
}
interface Common {
  /** The whole DER file of this item. */
  der: Uint8Array;
  subject: NamePart[];
  key: PublicKeyInfo;
  signature: SignatureInfo;
  /** The part that is signed. */
  signed: Uint8Array;
  names: AltName[];
  /** Null when it does not say. */
  usage: string[] | null;
  purposes: string[] | null;
  authority: { ca: boolean; pathLength: number | null } | null;
  extensions: { oid: string; name: string; critical: boolean }[];
}
export interface Certificate extends Common {
  kind: "certificate";
  version: number;
  serial: string;
  issuer: NamePart[];
  notBefore: string;
  notAfter: string;
  /** For putting a chain in order. */
  subjectBytes: Uint8Array;
  issuerBytes: Uint8Array;
  subjectKeyId: string | null;
  authorityKeyId: string | null;
  /** Where the certificate of the issuer can be found, and where to ask whether this one was revoked. */
  issuerUrls: string[];
  revocationUrls: string[];
}
export interface SigningRequest extends Common {
  kind: "request";
}
export type CertItem = Certificate | SigningRequest;

function readName(file: Bytes, node: Der | undefined): NamePart[] {
  return file.parts(node).flatMap((set) =>
    file.parts(set, SET).map((pair) => {
      const [type, value] = file.parts(pair);
      const oid = file.oid(type);
      if (!value) throw new Damaged("One of its names cannot be read.");
      return { label: NAME_PARTS[oid] ?? oid, value: file.text(value) };
    }),
  );
}

function readKey(file: Bytes, node: Der | undefined): PublicKeyInfo {
  const [algorithm, bits] = file.parts(node);
  const [type, parameters] = file.parts(algorithm);
  const oid = file.oid(type);
  const data = file.bits(bits);
  const spki = file.whole(node as Der);
  if (oid === RSA || oid === RSA_PSS) {
    const inner = new Bytes(data);
    const [modulus, exponent] = inner.parts(inner.root());
    const digits = hex(inner.content(inner.expect(modulus, INTEGER)), "").replace(/^0+/, "");
    const size = digits.length * 4 - (Math.clz32(parseInt(digits[0] ?? "0", 16)) - 28);
    return { type: "RSA", bits: size, detail: `Exponent ${BigInt(`0x${hex(inner.content(inner.expect(exponent, INTEGER)), "") || "0"}`)}`, spki };
  }
  if (oid === EC) {
    const curve = parameters?.tag === OID ? file.oid(parameters) : "";
    const known = CURVES[curve];
    return { type: "EC", bits: known?.bits ?? null, detail: known ? `Curve ${known.name}` : curve ? `Curve ${curve}` : "Curve not named", spki };
  }
  const name = KEYS[oid];
  return { type: name ?? oid, bits: name === "Ed25519" || name === "X25519" ? 256 : name === "Ed448" ? 456 : null, detail: "", spki };
}

function readSignature(file: Bytes, algorithm: Der | undefined, value: Der | undefined): SignatureInfo {
  const [type, parameters] = file.parts(algorithm);
  const oid = file.oid(type);
  const base = { oid, value: file.bits(value), saltLength: 0 };
  if (oid === RSA_PSS) {
    let hash = "SHA-1";
    let saltLength = 20;
    for (const part of parameters?.tag === SEQUENCE ? file.children(parameters) : []) {
      const [inner] = file.children(part);
      if (part.tag === 0xa0) hash = HASHES[file.oid(file.parts(inner)[0])] ?? "an unknown hash";
      if (part.tag === 0xa2 && inner) saltLength = Number(BigInt(`0x${hex(file.content(inner), "") || "0"}`));
    }
    return { ...base, scheme: "RSA-PSS", hash, saltLength, name: `RSA-PSS with ${hash}` };
  }
  const known = SIGNATURES[oid];
  return known ? { ...base, ...known } : { ...base, scheme: "other", hash: "", name: KEYS[oid] ?? oid };
}

function readIp(bytes: Uint8Array): string {
  if (bytes.length === 4) return bytes.join(".");
  if (bytes.length !== 16) return hex(bytes);
  const groups = Array.from({ length: 8 }, (_, i) => (((bytes[i * 2] as number) << 8) | (bytes[i * 2 + 1] as number)).toString(16));
  let best = { at: -1, count: 1 };
  for (let i = 0; i < 8; i++) {
    let count = 0;
    while (groups[i + count] === "0") count++;
    if (count > best.count) best = { at: i, count };
  }
  return best.at < 0 ? groups.join(":") : `${groups.slice(0, best.at).join(":")}::${groups.slice(best.at + best.count).join(":")}`;
}

/** Texts of a GeneralNames list. */
function readAltNames(file: Bytes, list: readonly Der[]): AltName[] {
  return list.map((node): AltName => {
    if (node.tag === 0x81) return { kind: "Email", value: file.text({ ...node, tag: 0x16 }) };
    if (node.tag === 0x82) return { kind: "Domain", value: file.text({ ...node, tag: 0x16 }) };
    if (node.tag === 0x86) return { kind: "Address", value: file.text({ ...node, tag: 0x16 }) };
    if (node.tag === 0x87) return { kind: "IP address", value: readIp(file.content(node)) };
    if (node.tag === 0xa4) return { kind: "Other", value: nameText(readName(file, file.children(node)[0])) };
    return { kind: "Other", value: "a name of a rare kind" };
  });
}

interface Extended {
  names: AltName[];
  usage: string[] | null;
  purposes: string[] | null;
  authority: Common["authority"];
  extensions: Common["extensions"];
  subjectKeyId: string | null;
  authorityKeyId: string | null;
  issuerUrls: string[];
  revocationUrls: string[];
}

function readExtensions(file: Bytes, list: Der | undefined): Extended {
  const out: Extended = { names: [], usage: null, purposes: null, authority: null, extensions: [], subjectKeyId: null, authorityKeyId: null, issuerUrls: [], revocationUrls: [] };
  if (!list) return out;
  const urls = (nodes: readonly Der[], inner = file) => readAltNames(inner, nodes).filter(({ kind }) => kind === "Address").map(({ value }) => value);
  for (const extension of file.parts(list)) {
    const parts = file.parts(extension);
    const oid = file.oid(parts[0]);
    const critical = parts[1]?.tag === 0x01 && file.data[parts[1].from] !== 0;
    out.extensions.push({ oid, name: EXTENSIONS[oid] ?? oid, critical });
    const inner = new Bytes(file.content(file.expect(parts[parts.length - 1], OCTET_STRING)));
    if (oid === "2.5.29.17") out.names = readAltNames(inner, inner.parts(inner.root()));
    else if (oid === "2.5.29.15") {
      const bits = inner.bits(inner.root());
      out.usage = KEY_USES.filter((_, i) => ((bits[i >> 3] ?? 0) >> (7 - (i & 7))) & 1);
    } else if (oid === "2.5.29.37") out.purposes = inner.parts(inner.root()).map((node) => PURPOSES[inner.oid(node)] ?? inner.oid(node));
    else if (oid === "2.5.29.19") {
      const [first, second] = inner.parts(inner.root());
      const ca = first?.tag === 0x01 && inner.data[first.from] !== 0;
      const length = first?.tag === INTEGER ? first : second;
      out.authority = { ca, pathLength: ca && length?.tag === INTEGER ? Number(BigInt(`0x${hex(inner.content(length), "") || "0"}`)) : null };
    } else if (oid === "2.5.29.14") out.subjectKeyId = hex(inner.content(inner.expect(inner.root(), OCTET_STRING)));
    else if (oid === "2.5.29.35") {
      const id = inner.parts(inner.root()).find(({ tag }) => tag === 0x80);
      out.authorityKeyId = id ? hex(inner.content(id)) : null;
    } else if (oid === "1.3.6.1.5.5.7.1.1") {
      for (const access of inner.parts(inner.root())) {
        const [method, place] = inner.parts(access);
        if (!place) continue;
        const target = inner.oid(method) === "1.3.6.1.5.5.7.48.2" ? out.issuerUrls : out.revocationUrls;
        target.push(...urls([place], inner));
      }
    } else if (oid === "2.5.29.31") {
      for (const point of inner.parts(inner.root())) {
        for (const part of inner.children(point)) if (part.tag === 0xa0) for (const full of inner.children(part)) if (full.tag === 0xa0) out.revocationUrls.push(...urls(inner.children(full), inner));
      }
    }
  }
  return out;
}

function readCertificate(der: Uint8Array): Certificate {
  const file = new Bytes(der);
  const [body, algorithm, value] = file.parts(file.root());
  const parts = file.parts(body);
  const version = parts[0]?.tag === 0xa0 ? Number(file.content(file.expect(file.children(parts.shift() as Der)[0], INTEGER))[0] ?? 0) + 1 : 1;
  const [serial, , issuer, validity, subject, key, ...rest] = parts;
  const [notBefore, notAfter] = file.parts(validity);
  const extensions = rest.find(({ tag }) => tag === 0xa3);
  const { ...extended } = readExtensions(file, extensions && file.children(extensions)[0]);
  return {
    kind: "certificate",
    der,
    version,
    serial: hex(file.content(file.expect(serial, INTEGER))).replace(/^00:(?=.)/, ""),
    issuer: readName(file, issuer),
    subject: readName(file, subject),
    issuerBytes: file.whole(issuer as Der),
    subjectBytes: file.whole(subject as Der),
    notBefore: file.time(notBefore),
    notAfter: file.time(notAfter),
    key: readKey(file, key),
    signature: readSignature(file, algorithm, value),
    signed: file.whole(body as Der),
    ...extended,
  };
}

function readRequest(der: Uint8Array): SigningRequest {
  const file = new Bytes(der);
  const [body, algorithm, value] = file.parts(file.root());
  const [, subject, key, attributes] = file.parts(body);
  let wanted: Der | undefined;
  for (const attribute of attributes?.tag === 0xa0 ? file.children(attributes) : []) {
    const [type, set] = file.parts(attribute);
    if (file.oid(type) === "1.2.840.113549.1.9.14") [wanted] = file.parts(set, SET);
  }
  const { names, usage, purposes, authority, extensions } = readExtensions(file, wanted);
  return { kind: "request", der, subject: readName(file, subject), key: readKey(file, key), signature: readSignature(file, algorithm, value), signed: file.whole(body as Der), names, usage, purposes, authority, extensions };
}

/** "Example Shop, Example Ltd" */
export function nameText(name: readonly NamePart[]): string {
  return name.map(({ label, value }) => (/^[\d.]+$/.test(label) ? `${label}: ${value}` : value)).join(", ") || "No name";
}
/** The shortest name for a person to recognise it by. */
export function shortName(item: CertItem): string {
  const of = (label: string) => item.subject.find((part) => part.label === label)?.value;
  return of("Common name") ?? item.names[0]?.value ?? of("Organisation") ?? nameText(item.subject);
}
export const issuerName = (item: Certificate) => item.issuer.find(({ label }) => label === "Common name")?.value ?? nameText(item.issuer);

/* ----------------------------------------------------------------------------------------------- */
/* What was pasted                                                                                  */
/* ----------------------------------------------------------------------------------------------- */

export interface ReadCertificates {
  items: CertItem[];
  /** Private keys that were found. They are counted and not read. */
  privateKeys: number;
  /** Blocks that were not read, with the reason. `block` counts the blocks of the text from 1. */
  unread: { block: number; label: string; reason: string }[];
}

const BLOCK = /-----BEGIN ([A-Z0-9][A-Z0-9 ]{0,60})-----([\s\S]*?)(?:-----END \1-----|(?=-----BEGIN )|$)/g;
const PRIVATE_BLOCK = /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----|$)/g;

export const holdsPrivateKey = (text: string): boolean => /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY/.test(text);
/** The text without its private keys, so that they do not stay on the screen. */
export const withoutPrivateKeys = (text: string): string => text.replace(PRIVATE_BLOCK, "").replace(/\n{3,}/g, "\n\n").trim();

function fromBase64(text: string): Uint8Array | null {
  try {
    const clean = text.replace(/\s+/g, "");
    return clean ? Uint8Array.from(atob(clean), (ch) => ch.charCodeAt(0)) : null;
  } catch {
    return null;
  }
}

type Kind = "certificate" | "request" | "private" | "pkcs12" | "unknown";
/** Certificates and requests start with a list, private keys and PKCS #12 files with a number. */
function kindOf(der: Uint8Array): Kind {
  try {
    const file = new Bytes(der);
    const [first, second, third] = file.parts(file.root());
    if (first?.tag === INTEGER) return second?.tag === SEQUENCE && der[first.from] === 3 ? "pkcs12" : "private";
    if (first?.tag !== SEQUENCE || second?.tag !== SEQUENCE || third?.tag !== BIT_STRING) return "unknown";
    const parts = file.children(first);
    // A certificate has its dates in the fifth or fourth place. A request has its key there, or nothing.
    return parts[0]?.tag === 0xa0 || parts.length >= 6 ? "certificate" : "request";
  } catch {
    return "unknown";
  }
}

const NOT_READ: Record<string, string> = {
  PKCS7: "This is a PKCS #7 bundle. Export the certificates as PEM and try again.",
  CMS: "This is a CMS bundle. Export the certificates as PEM and try again.",
  "PUBLIC KEY": "This is a public key without a certificate.",
  "X509 CRL": "This is a revocation list, not a certificate.",
};

export function readCertificates(input: string | Uint8Array): ReadCertificates {
  const out: ReadCertificates = { items: [], privateKeys: 0, unread: [] };
  let block = 0;
  const take = (der: Uint8Array | null, label: string) => {
    block++;
    const no = (reason: string) => out.unread.push({ block, label, reason });
    if (!der) return no("It holds characters that do not belong there, or a part is missing.");
    const kind = kindOf(der);
    if (kind === "private") {
      out.privateKeys++;
      return;
    }
    if (kind === "pkcs12") return no("This is a PKCS #12 file (.p12 or .pfx). It usually holds a private key, so it is not opened here.");
    if (out.items.length >= CERT_LIMITS.items) return no(`This page reads up to ${CERT_LIMITS.items} at once.`);
    try {
      if (kind === "unknown") throw new Damaged(label ? "It is damaged, or not a certificate or a signing request." : "This is not a certificate or a signing request.");
      out.items.push(kind === "certificate" ? readCertificate(der) : readRequest(der));
    } catch (err) {
      no(err instanceof Damaged ? err.message : "It is damaged.");
    }
  };

  let text = "";
  if (typeof input === "string") text = input;
  else if (input[0] === SEQUENCE && !/^0[\s\w+/=]*$/.test(new TextDecoder("latin1").decode(input.subarray(0, 64)))) {
    take(input, "");
    return out;
  } else text = new TextDecoder().decode(input);

  let found = false;
  for (const match of text.matchAll(BLOCK)) {
    found = true;
    const [whole, label, body] = match as unknown as [string, string, string];
    if (label.includes("PRIVATE KEY")) {
      block++;
      out.privateKeys++;
    } else if (NOT_READ[label]) out.unread.push({ block: ++block, label, reason: NOT_READ[label] });
    else if (!whole.includes("-----END ")) out.unread.push({ block: ++block, label, reason: "Its END line is missing, so a part of it may be missing too." });
    else take(fromBase64(body), label);
  }
  // Base64 without the lines around it, as some programs show it.
  if (!found && text.trim()) {
    const der = /^[A-Za-z0-9+/=\s]+$/.test(text) ? fromBase64(text) : null;
    if (der) take(der, "");
    else out.unread.push({ block: 1, label: "", reason: "This is not a certificate or a signing request. A PEM text starts with -----BEGIN CERTIFICATE-----." });
  }
  return out;
}

/* ----------------------------------------------------------------------------------------------- */
/* Checks                                                                                           */
/* ----------------------------------------------------------------------------------------------- */

export async function fingerprint(der: Uint8Array): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", der as BufferSource)));
}

/** ECDSA signatures stand in a certificate as two numbers, and Web Crypto wants them side by side in a fixed length. */
function rawEcdsa(signature: Uint8Array, size: number): Uint8Array {
  const file = new Bytes(signature);
  const out = new Uint8Array(size * 2);
  file.parts(file.root()).slice(0, 2).forEach((node, i) => {
    const digits = file.content(file.expect(node, INTEGER));
    const short = digits.subarray(Math.max(0, digits.findIndex((byte) => byte !== 0)));
    if (short.length > size) throw new Damaged("The signature is too long.");
    out.set(short, size * (i + 1) - short.length);
  });
  return out;
}

/** Whether this key made the signature. Null when this browser cannot check it, for example because of an old hash. */
export async function isSignedBy(item: CertItem, key: PublicKeyInfo): Promise<boolean | null> {
  const { scheme, hash, value, saltLength, name } = item.signature;
  try {
    let algorithm: { name: string; hash?: string; namedCurve?: string; saltLength?: number };
    let signature = value;
    if (scheme === "RSA" || scheme === "RSA-PSS") {
      if (key.type !== "RSA") return false;
      algorithm = { name: scheme === "RSA" ? "RSASSA-PKCS1-v1_5" : "RSA-PSS", hash, saltLength };
    } else if (scheme === "ECDSA") {
      if (key.type !== "EC") return false;
      const curve = key.detail.replace("Curve ", "");
      if (!/^P-(?:256|384|521)$/.test(curve)) return null;
      algorithm = { name: "ECDSA", hash, namedCurve: curve };
      signature = rawEcdsa(value, Math.ceil((key.bits as number) / 8));
    } else if (name === "Ed25519") {
      if (key.type !== "Ed25519") return false;
      algorithm = { name };
    } else return null;
    const made = await crypto.subtle.importKey("spki", key.spki as BufferSource, algorithm, false, ["verify"]);
    return await crypto.subtle.verify(algorithm, made, signature as BufferSource, item.signed as BufferSource);
  } catch (err) {
    return err instanceof Damaged ? false : null;
  }
}

export const isSameKey = (a: CertItem, b: CertItem): boolean => same(a.key.spki, b.key.spki);
export const isSelfIssued = (item: Certificate): boolean => same(item.subjectBytes, item.issuerBytes);

/** Whole days until the last moment, counted down. Negative after it. */
export const daysLeft = (item: Certificate, now: number): number => Math.floor((Date.parse(item.notAfter) - now) / 86_400_000);
export const validityOf = (item: Certificate, now: number): "early" | "valid" | "expired" => (now < Date.parse(item.notBefore) ? "early" : now > Date.parse(item.notAfter) ? "expired" : "valid");

/** Parts of an item that are weak or that surprise people. */
export function remarks(item: CertItem): string[] {
  const out: string[] = [];
  const { key, signature } = item;
  const ownSignature = item.kind === "certificate" && isSelfIssued(item);
  if (key.type === "RSA" && key.bits !== null && key.bits < 2048) out.push(`The RSA key has ${key.bits.toLocaleString("en-US")} bits. Less than 2,048 is no longer considered strong.`);
  if (!ownSignature && /^(?:MD2|MD5|SHA-1)$/.test(signature.hash)) out.push(`The signature uses ${signature.hash}, which is no longer considered strong.`);
  if (!item.names.length && !item.authority?.ca && !ownSignature) out.push("There are no alternative names. Browsers look for the domain there, and not in the common name.");
  if (item.authority?.ca === false && item.usage?.includes("Signing certificates")) out.push("It may sign certificates by its key usage, and may not by its basic constraints.");
  return out;
}

export interface ChainLink {
  /** Place in the list that was given. */
  index: number;
  /**
   * How it is connected with the next one in the chain: "signed" was checked, "unchecked" fits by name but the browser
   * cannot check the signature, "wrong" fits by name and has another signature. "self" signed itself, and "missing" means
   * that its issuer is not in the list.
   */
  next: "signed" | "unchecked" | "wrong" | "self" | "missing";
}
export interface Chain {
  links: ChainLink[];
  /** True when the certificates came in this order. */
  inOrder: boolean;
}

/** Puts certificates in order, the one for the server first and the one it all goes back to last. */
export async function buildChains(items: readonly Certificate[]): Promise<Chain[]> {
  const names = (child: Certificate, parent: Certificate) => same(child.issuerBytes, parent.subjectBytes);
  const parentOf = new Map<number, ChainLink["next"] | { index: number; next: "signed" | "unchecked" | "wrong" }>();
  for (const [i, item] of items.entries()) {
    if (isSelfIssued(item) && (await isSignedBy(item, item.key)) !== false) {
      parentOf.set(i, "self");
      continue;
    }
    let best: { index: number; next: "signed" | "unchecked" | "wrong" } | null = null;
    for (const [j, parent] of items.entries()) {
      if (i === j || !names(item, parent) || same(item.der, parent.der)) continue;
      const signed = await isSignedBy(item, parent.key);
      const next = signed === null ? "unchecked" : signed ? "signed" : "wrong";
      if (!best || (best.next !== "signed" && next === "signed") || (best.next === "wrong" && next === "unchecked")) best = { index: j, next };
    }
    parentOf.set(i, best ?? "missing");
  }
  const isParent = new Set([...parentOf.values()].flatMap((parent) => (typeof parent === "object" ? [parent.index] : [])));
  const used = new Set<number>();
  const chains: Chain[] = [];
  // First those that signed no other one, then what is left, such as two that name each other.
  for (const start of [...items.keys()].sort((a, b) => Number(isParent.has(a)) - Number(isParent.has(b)) || a - b)) {
    if (used.has(start)) continue;
    const links: ChainLink[] = [];
    const inThis = new Set<number>();
    for (let at: number | null = start; at !== null && !inThis.has(at); ) {
      inThis.add(at);
      used.add(at);
      const parent: ReturnType<typeof parentOf.get> = parentOf.get(at);
      links.push({ index: at, next: typeof parent === "object" ? parent.next : (parent as "self" | "missing") });
      at = typeof parent === "object" ? parent.index : null;
    }
    chains.push({ links, inOrder: links.every(({ index }, i) => i === 0 || index > (links[i - 1] as ChainLink).index) });
  }
  return chains;
}

/** The certificates of a chain as PEM, in the order of the chain. */
export function toPem(items: readonly CertItem[]): string {
  return items
    .map(({ der, kind }) => {
      let binary = "";
      for (let i = 0; i < der.length; i += 8192) binary += String.fromCharCode(...der.subarray(i, i + 8192));
      const label = kind === "certificate" ? "CERTIFICATE" : "CERTIFICATE REQUEST";
      return `-----BEGIN ${label}-----\n${(btoa(binary).match(/.{1,64}/g) ?? []).join("\n")}\n-----END ${label}-----\n`;
    })
    .join("");
}
