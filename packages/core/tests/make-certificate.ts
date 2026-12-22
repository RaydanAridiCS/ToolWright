/** Makes real, signed certificates and signing requests for tests, so that no certificate of anyone is in the project. */
import { constants, createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";

const length = (n: number) => (n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : n < 0x10000 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255]);
export const der = (tag: number, ...parts: Uint8Array[]): Uint8Array => {
  const content = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag, ...length(content.length)]), content]);
};
const seq = (...parts: Uint8Array[]) => der(0x30, ...parts);
const bytes = (...values: number[]) => Buffer.from(values);
export const oid = (text: string) => {
  const [a, b, ...rest] = text.split(".").map(Number) as [number, number, ...number[]];
  const out: number[] = [];
  for (const value of [a * 40 + b, ...rest]) {
    const digits = [value & 127];
    for (let n = Math.floor(value / 128); n > 0; n = Math.floor(n / 128)) digits.unshift((n & 127) | 128);
    out.push(...digits);
  }
  return der(0x06, Buffer.from(out));
};
const utf8 = (text: string) => der(0x0c, Buffer.from(text, "utf8"));
const time = (date: string) => {
  const digits = date.replace(/\D/g, "").padEnd(14, "0");
  return Number(digits.slice(0, 4)) < 2050 ? der(0x17, Buffer.from(`${digits.slice(2)}Z`)) : der(0x18, Buffer.from(`${digits}Z`));
};
const PARTS = { CN: "2.5.4.3", O: "2.5.4.10", OU: "2.5.4.11", C: "2.5.4.6", L: "2.5.4.7", X: "1.2.3.4.5" };
export type Name = Partial<Record<keyof typeof PARTS, string>>;
export const name = (parts: Name) => seq(...Object.entries(parts).map(([key, value]) => der(0x31, seq(oid(PARTS[key as keyof typeof PARTS]), utf8(value)))));

export type KeyKind = "RSA" | "RSA-1024" | "P-256" | "P-384" | "P-521" | "secp256k1" | "Ed25519";
export interface Pair {
  publicKey: KeyObject;
  privateKey: KeyObject;
}
const made = new Map<string, Pair>();
/** The same pair for the same label, because RSA keys take a while. */
export function keys(kind: KeyKind, label = ""): Pair {
  const id = `${kind} ${label}`;
  let pair = made.get(id);
  if (!pair) {
    pair = kind === "Ed25519" ? generateKeyPairSync("ed25519") : kind.startsWith("RSA") ? generateKeyPairSync("rsa", { modulusLength: kind === "RSA" ? 2048 : 1024 }) : generateKeyPairSync("ec", { namedCurve: kind });
    made.set(id, pair);
  }
  return pair;
}
const spki = (pair: Pair) => pair.publicKey.export({ type: "spki", format: "der" });

export type Signing = "sha256" | "sha384" | "sha512" | "sha1" | "md5" | "pss";
function signature(body: Uint8Array, { privateKey }: Pair, hash: Signing) {
  const type = privateKey.asymmetricKeyType;
  const none = der(0x05);
  if (type === "ed25519") return { algorithm: seq(oid("1.3.101.112")), value: sign(null, body, privateKey) };
  if (type === "ec") {
    const last = { sha256: "3.2", sha384: "3.3", sha512: "3.4", sha1: "1", md5: "1", pss: "3.2" }[hash];
    return { algorithm: seq(oid(`1.2.840.10045.4.${last}`)), value: sign(hash === "pss" ? "sha256" : hash, body, privateKey) };
  }
  if (hash === "pss") {
    const sha256 = seq(oid("2.16.840.1.101.3.4.2.1"), none);
    return {
      algorithm: seq(oid("1.2.840.113549.1.1.10"), seq(der(0xa0, sha256), der(0xa1, seq(oid("1.2.840.113549.1.1.8"), sha256)), der(0xa2, der(0x02, bytes(32))))),
      value: sign("sha256", body, { key: privateKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }),
    };
  }
  const last = { sha256: 11, sha384: 12, sha512: 13, sha1: 5, md5: 4 }[hash];
  return { algorithm: seq(oid(`1.2.840.113549.1.1.${last}`), none), value: sign(hash, body, privateKey) };
}
const keyId = (pair: Pair) => createHash("sha1").update(spki(pair)).digest();

export interface Wanted {
  subject: Name;
  key: Pair;
  names?: string[];
  ca?: boolean | number;
  usage?: number[];
  purposes?: string[];
  hash?: Signing;
}
function extensions({ names = [], ca, usage, purposes, key }: Wanted, issuer?: Pair, urls = false) {
  const extension = (id: string, value: Uint8Array, critical = false) => seq(oid(id), ...(critical ? [der(0x01, bytes(255))] : []), der(0x04, value));
  const alt = names.map((text) => (/^[\d.]+$/.test(text) ? der(0x87, Buffer.from(text.split(".").map(Number))) : text.includes(":") && !text.includes("//") ? der(0x87, Buffer.from(text.split(":").flatMap((part) => [parseInt(part, 16) >> 8, parseInt(part, 16) & 255]))) : der(text.includes("@") ? 0x81 : text.includes("//") ? 0x86 : 0x82, Buffer.from(text))));
  const bits = (usage ?? []).reduce((sum, bit) => sum | (0x80 >> bit), 0);
  return [
    ...(alt.length ? [extension("2.5.29.17", seq(...alt))] : []),
    ...(ca === undefined ? [] : [extension("2.5.29.19", seq(...(ca === false ? [] : [der(0x01, bytes(255)), ...(typeof ca === "number" ? [der(0x02, bytes(ca))] : [])])), true)]),
    ...(usage ? [extension("2.5.29.15", der(0x03, bytes(0, bits)), true)] : []),
    ...(purposes ? [extension("2.5.29.37", seq(...purposes.map(oid)))] : []),
    extension("2.5.29.14", der(0x04, keyId(key))),
    ...(issuer ? [extension("2.5.29.35", seq(der(0x80, keyId(issuer))))] : []),
    ...(urls ? [extension("1.3.6.1.5.5.7.1.1", seq(seq(oid("1.3.6.1.5.5.7.48.1"), der(0x86, Buffer.from("http://ocsp.example.com"))), seq(oid("1.3.6.1.5.5.7.48.2"), der(0x86, Buffer.from("http://ca.example.com/ca.der")))))] : []),
    ...(urls ? [extension("2.5.29.31", seq(seq(der(0xa0, der(0xa0, der(0x86, Buffer.from("http://ca.example.com/list.crl")))))))] : []),
  ];
}

export interface WantedCertificate extends Wanted {
  /** Itself when left out. */
  issuer?: { subject: Name; key: Pair };
  from?: string;
  to?: string;
  serial?: number[];
  urls?: boolean;
  /** Version 1 has no extensions. */
  old?: boolean;
}
export function certificate(wanted: WantedCertificate): Uint8Array {
  const { subject, key, issuer = { subject, key }, from = "2026-01-01T00:00:00", to = "2027-01-01T00:00:00", serial = [1, 2, 3], hash = "sha256", urls, old } = wanted;
  const parts = (algorithm: Uint8Array) =>
    seq(...(old ? [] : [der(0xa0, der(0x02, bytes(2)))]), der(0x02, Buffer.from(serial)), algorithm, name(issuer.subject), seq(time(from), time(to)), name(subject), spki(key), ...(old ? [] : [der(0xa3, seq(...extensions(wanted, issuer.key, urls)))]));
  const { algorithm } = signature(bytes(0), issuer.key, hash);
  const body = parts(algorithm);
  return seq(body, algorithm, der(0x03, bytes(0), signature(body, issuer.key, hash).value));
}
export function request(wanted: Wanted): Uint8Array {
  const { subject, key, hash = "sha256" } = wanted;
  const attributes = der(0xa0, seq(oid("1.2.840.113549.1.9.14"), der(0x31, seq(...extensions(wanted)))));
  const body = seq(der(0x02, bytes(0)), name(subject), spki(key), attributes);
  const { algorithm, value } = signature(body, key, hash);
  return seq(body, algorithm, der(0x03, bytes(0), value));
}
export const pem = (data: Uint8Array, label = "CERTIFICATE") => `-----BEGIN ${label}-----\n${(Buffer.from(data).toString("base64").match(/.{1,64}/g) ?? []).join("\n")}\n-----END ${label}-----\n`;
export const privatePem = (pair: Pair) => pair.privateKey.export({ type: "pkcs8", format: "pem" }) as string;
export const privateDer = (pair: Pair) => pair.privateKey.export({ type: "pkcs8", format: "der" });
