import { X509Certificate } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CERT_LIMITS,
  buildChains,
  daysLeft,
  fingerprint,
  holdsPrivateKey,
  isSameKey,
  isSignedBy,
  issuerName,
  nameText,
  readCertificates,
  remarks,
  shortName,
  toPem,
  validityOf,
  withoutPrivateKeys,
  type Certificate,
  type SigningRequest,
} from "../src/certificate";
import { certificate, der, keys, pem, privateDer, privatePem, request, type KeyKind, type WantedCertificate } from "./make-certificate";

const ROOT = { subject: { CN: "Test Root", O: "Example Ltd", C: "NL" }, key: keys("RSA", "root") };
const MIDDLE = { subject: { CN: "Test Middle", O: "Example Ltd" }, key: keys("P-384", "middle") };
const SERVER = { subject: { CN: "shop.example.com" }, key: keys("P-256", "server") };
const root = certificate({ ...ROOT, ca: true, usage: [5, 6], to: "2051-01-01T00:00:00" });
const middle = certificate({ ...MIDDLE, issuer: ROOT, ca: 0, usage: [5, 6] });
const server = certificate({ ...SERVER, issuer: MIDDLE, ca: false, usage: [0], purposes: ["1.3.6.1.5.5.7.3.1"], names: ["shop.example.com", "*.shop.example.com", "192.0.2.7", "2001:db8:0:0:0:0:0:1", "it@example.com", "https://example.com/x"], urls: true, serial: [0, 200, 1] });

const one = (data: Uint8Array | string) => {
  const { items, unread } = readCertificates(data);
  expect(unread).toEqual([]);
  expect(items).toHaveLength(1);
  return items[0] as Certificate;
};
const certs = (...list: Uint8Array[]) => list.map((data) => one(data));

describe("reading", () => {
  it("reads every part of a certificate, the way Node.js reads it", async () => {
    const cert = one(pem(server));
    const node = new X509Certificate(server);
    expect(cert.version).toBe(3);
    expect(cert.serial.replaceAll(":", "")).toBe(node.serialNumber);
    expect(await fingerprint(cert.der)).toBe(node.fingerprint256);
    expect(Date.parse(cert.notBefore)).toBe(node.validFromDate.getTime());
    expect(Date.parse(cert.notAfter)).toBe(node.validToDate.getTime());
    expect(cert.names).toEqual([
      { kind: "Domain", value: "shop.example.com" },
      { kind: "Domain", value: "*.shop.example.com" },
      { kind: "IP address", value: "192.0.2.7" },
      { kind: "IP address", value: "2001:db8::1" },
      { kind: "Email", value: "it@example.com" },
      { kind: "Address", value: "https://example.com/x" },
    ]);
    expect(node.subjectAltName).toContain("DNS:*.shop.example.com, IP Address:192.0.2.7, IP Address:2001:DB8:0:0:0:0:0:1");
    expect(cert.subject).toEqual([{ label: "Common name", value: "shop.example.com" }]);
    expect(cert.issuer).toEqual([{ label: "Common name", value: "Test Middle" }, { label: "Organisation", value: "Example Ltd" }]);
    expect(cert.usage).toEqual(["Digital signature"]);
    expect(cert.purposes).toEqual(["Web server"]);
    expect(cert.authority).toEqual({ ca: false, pathLength: null });
    expect(cert.issuerUrls).toEqual(["http://ca.example.com/ca.der"]);
    expect(cert.revocationUrls).toEqual(["http://ocsp.example.com", "http://ca.example.com/list.crl"]);
    expect(cert.extensions.map(({ name, critical }) => `${name}${critical ? " !" : ""}`)).toEqual(["Subject alternative names", "Basic constraints !", "Key usage !", "Extended key usage", "Subject key identifier", "Authority key identifier", "Issuer information", "Revocation list addresses"]);
    expect(cert.authorityKeyId).toBe(one(middle).subjectKeyId);
    expect(one(middle).authority).toEqual({ ca: true, pathLength: 0 });
    expect(one(root).authority).toEqual({ ca: true, pathLength: null });
    expect(one(root).notAfter).toBe("2051-01-01T00:00:00Z");
  });

  it.each<[KeyKind, WantedCertificate["hash"], string, number, string, string]>([
    ["RSA", "sha256", "RSA", 2048, "Exponent 65537", "RSA with SHA-256"],
    ["RSA", "sha512", "RSA", 2048, "Exponent 65537", "RSA with SHA-512"],
    ["RSA", "sha1", "RSA", 2048, "Exponent 65537", "RSA with SHA-1"],
    ["RSA", "pss", "RSA", 2048, "Exponent 65537", "RSA-PSS with SHA-256"],
    ["RSA-1024", "sha256", "RSA", 1024, "Exponent 65537", "RSA with SHA-256"],
    ["P-256", "sha256", "EC", 256, "Curve P-256", "ECDSA with SHA-256"],
    ["P-384", "sha384", "EC", 384, "Curve P-384", "ECDSA with SHA-384"],
    ["P-521", "sha512", "EC", 521, "Curve P-521", "ECDSA with SHA-512"],
    ["Ed25519", "sha256", "Ed25519", 256, "", "Ed25519"],
  ])("checks the signature of a certificate with %s and %s", async (kind, hash, type, bits, detail, name) => {
    const key = keys(kind);
    const cert = one(certificate({ subject: { CN: "x" }, key, hash }));
    expect([cert.key.type, cert.key.bits, cert.key.detail, cert.signature.name]).toEqual([type, bits, detail, name]);
    expect(await isSignedBy(cert, cert.key)).toBe(true);
    expect(await isSignedBy(cert, one(certificate({ subject: { CN: "x" }, key: keys(kind, "other"), hash })).key)).toBe(false);
    expect(await isSignedBy({ ...cert, signed: cert.signed.map((byte, i) => (i === 20 ? byte ^ 1 : byte)) }, cert.key)).toBe(false);
  });

  it("says when a signature cannot be checked here", async () => {
    for (const cert of [one(certificate({ subject: { CN: "x" }, key: keys("RSA"), hash: "md5" })), one(certificate({ subject: { CN: "x" }, key: keys("secp256k1") }))]) expect(await isSignedBy(cert, cert.key)).toBeNull();
    expect(await isSignedBy(one(root), one(server).key)).toBe(false);
    expect(await isSignedBy(one(server), one(root).key)).toBe(false);
  });

  it("reads a signing request, and finds the certificate with the same key", async () => {
    const { items } = readCertificates(pem(request({ ...SERVER, names: ["shop.example.com", "example.com"], usage: [0] }), "NEW CERTIFICATE REQUEST"));
    const wanted = items[0] as SigningRequest;
    expect(wanted).toMatchObject({ kind: "request", names: [{ kind: "Domain", value: "shop.example.com" }, { kind: "Domain", value: "example.com" }], usage: ["Digital signature"] });
    expect(await isSignedBy(wanted, wanted.key)).toBe(true);
    expect(isSameKey(wanted, one(server))).toBe(true);
    expect(isSameKey(wanted, one(middle))).toBe(false);
    expect(readCertificates(request({ subject: {}, key: keys("Ed25519") })).items[0]).toMatchObject({ kind: "request", subject: [] });
  });

  it("shortens an IPv6 address once, and never a single zero", () => {
    const names = ["2001:db8:0:0:1:0:0:1", "2001:db8:0:1:1:1:1:1", "0:0:0:0:0:0:0:1"];
    expect(one(certificate({ ...SERVER, names })).names.map(({ value }) => value)).toEqual(["2001:db8::1:0:0:1", "2001:db8:0:1:1:1:1:1", "::1"]);
  });

  it("reads a written-out \"not critical\" as it is meant", () => {
    const at = Buffer.from(server).indexOf(Buffer.from([0x55, 0x1d, 0x13, 0x01, 0x01, 0xff]));
    expect(at).toBeGreaterThan(0);
    expect(one(server.map((byte, i) => (i === at + 5 ? 0 : byte))).extensions.find(({ name }) => name === "Basic constraints")?.critical).toBe(false);
  });

  it("reads PEM with other text around it, DER, and bare Base64", () => {
    const text = `depth=0\r\n s:CN = shop\r\n${pem(server).replaceAll("\n", "\r\n")}\r\nother text\r\n${pem(middle)}`;
    expect(readCertificates(text).items.map(shortName)).toEqual(["shop.example.com", "Test Middle"]);
    expect(readCertificates(new TextEncoder().encode(text)).items).toHaveLength(2);
    expect(shortName(one(server))).toBe("shop.example.com");
    expect(shortName(one(Buffer.from(server).toString("base64")))).toBe("shop.example.com");
    expect(one(certificate({ ...ROOT, old: true })).version).toBe(1);
    expect(toPem([one(server)])).toBe(pem(server));
  });

  it("shows names as they are, with marks that nobody sees written out", () => {
    const cert = one(certificate({ subject: { O: "Müller & Söhne", OU: "ليان", X: "rare", CN: "a\u202ebc\u0000" }, key: keys("Ed25519") }));
    expect(cert.subject.map(({ label, value }) => [label, value])).toEqual([["Organisation", "Müller & Söhne"], ["Unit", "ليان"], ["1.2.3.4.5", "rare"], ["Common name", "a\\u202ebc\\u0000"]]);
    expect(nameText(cert.subject)).toBe("Müller & Söhne, ليان, 1.2.3.4.5: rare, a\\u202ebc\\u0000");
    expect(issuerName(one(middle))).toBe("Test Root");
  });

  it("recognises a private key in every form, and reads none", () => {
    const secret = privatePem(keys("RSA", "root"));
    const legacy = secret.replaceAll("PRIVATE KEY", "RSA PRIVATE KEY");
    const encrypted = keys("P-256", "server").privateKey.export({ type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase: "test" }) as string;
    expect(encrypted).toContain("ENCRYPTED");
    for (const input of [secret, legacy, encrypted, secret.slice(0, 200), privateDer(keys("P-256", "server")), privateDer(keys("Ed25519")), Buffer.from(privateDer(keys("RSA", "root"))).toString("base64")]) {
      expect(readCertificates(input)).toEqual({ items: [], privateKeys: 1, unread: [] });
    }
    const both = readCertificates(`${secret}${pem(server)}`);
    expect([both.privateKeys, both.items.length]).toEqual([1, 1]);
    expect(holdsPrivateKey(legacy)).toBe(true);
    expect(holdsPrivateKey(pem(server))).toBe(false);
    expect(withoutPrivateKeys(`a\n${secret}${pem(server)}${legacy}`)).toBe(`a\n\n${pem(server)}`.trim());
    expect(withoutPrivateKeys(secret.slice(0, 200))).toBe("");
  });

  it("says what is wrong with a damaged file", () => {
    const why = (input: string | Uint8Array) => readCertificates(input).unread.map(({ reason }) => reason).join(" ");
    expect(why(pem(server).replace("-----END CERTIFICATE-----", ""))).toContain("END line is missing");
    expect(why(pem(server.slice(0, 300)))).toContain("damaged");
    expect(why(pem(server.slice(0, -5)))).toContain("damaged");
    expect(why(pem(server).replace(/\n(.)/, "\n!"))).toContain("do not belong there");
    expect(why("hello")).toContain("not a certificate");
    expect(why("hello, world")).toContain("starts with -----BEGIN CERTIFICATE-----");
    expect(why(pem(new Uint8Array(), "PKCS7"))).toContain("PKCS #7");
    expect(why(der(0x30, der(0x02, Uint8Array.of(3)), der(0x30)))).toContain("PKCS #12");
    expect(readCertificates("")).toEqual({ items: [], privateKeys: 0, unread: [] });
    const many = readCertificates(pem(root).repeat(CERT_LIMITS.items + 2));
    expect([many.items.length, many.unread.length]).toEqual([CERT_LIMITS.items, 2]);
    // Every byte changed once: the file is read or refused, and nothing else happens.
    for (let i = 0; i < server.length; i++) for (const mask of [0x01, 0x80, 0xff]) readCertificates(pem(server.map((byte, at) => (at === i ? byte ^ mask : byte))));
    expect(() => readCertificates("-----BEGIN A-----".repeat(20_000))).not.toThrow();
  });
});

describe("checks", () => {
  it("counts the days that are left", () => {
    const cert = one(server);
    const at = (text: string) => Date.parse(text);
    expect([daysLeft(cert, at("2026-12-22T09:00:00Z")), validityOf(cert, at("2026-12-22T09:00:00Z"))]).toEqual([9, "valid"]);
    expect([daysLeft(cert, at("2026-12-31T23:00:00Z")), validityOf(cert, at("2027-01-01T00:00:01Z"))]).toEqual([0, "expired"]);
    expect([daysLeft(cert, at("2027-01-02T00:00:00Z")), validityOf(cert, at("2025-12-31T23:59:59Z"))]).toEqual([-1, "early"]);
  });

  it("points out what is weak", () => {
    expect(certs(server, middle, root).flatMap(remarks)).toEqual([]);
    const weak = one(certificate({ subject: { CN: "x" }, key: keys("RSA-1024"), issuer: ROOT, hash: "sha1" }));
    expect(remarks(weak)).toEqual([expect.stringContaining("1,024 bits"), expect.stringContaining("SHA-1"), expect.stringContaining("no alternative names")]);
    expect(remarks(one(certificate({ ...ROOT, ca: true, hash: "sha1" })))).toEqual([]);
    expect(remarks(one(certificate({ ...SERVER, issuer: MIDDLE, names: ["a.example"], ca: false, usage: [0, 5] })))).toEqual([expect.stringContaining("may sign certificates")]);
  });

  it("puts a chain in order", async () => {
    expect(await buildChains(certs(server, middle, root))).toEqual([{ inOrder: true, links: [{ index: 0, next: "signed" }, { index: 1, next: "signed" }, { index: 2, next: "self" }] }]);
    expect(await buildChains(certs(root, server, middle))).toEqual([{ inOrder: false, links: [{ index: 1, next: "signed" }, { index: 2, next: "signed" }, { index: 0, next: "self" }] }]);
  });

  it("says which link is missing or does not fit", async () => {
    expect(await buildChains(certs(server, middle))).toEqual([{ inOrder: true, links: [{ index: 0, next: "signed" }, { index: 1, next: "missing" }] }]);
    expect(await buildChains(certs(server, root))).toEqual([{ inOrder: true, links: [{ index: 0, next: "missing" }] }, { inOrder: true, links: [{ index: 1, next: "self" }] }]);
    const impostor = certificate({ ...MIDDLE, key: keys("P-384", "other"), issuer: ROOT, ca: 0 });
    expect((await buildChains(certs(server, impostor)))[0]!.links[0]).toEqual({ index: 0, next: "wrong" });
    // Two with the same name: the one that made the signature counts.
    expect((await buildChains(certs(server, impostor, middle, root)))[0]!.links.map(({ index }) => index)).toEqual([0, 2, 3]);
    const old = { subject: { CN: "Old" }, key: keys("secp256k1") };
    expect((await buildChains(certs(certificate({ ...SERVER, issuer: old }), certificate(old))))[0]!.links).toEqual([{ index: 0, next: "unchecked" }, { index: 1, next: "self" }]);
  });

  it("ends with certificates that name each other, or are there twice", async () => {
    const a = { subject: { CN: "A" }, key: keys("P-256", "a") };
    const b = { subject: { CN: "B" }, key: keys("P-256", "b") };
    expect(await buildChains(certs(certificate({ ...a, issuer: b }), certificate({ ...b, issuer: a })))).toEqual([{ inOrder: true, links: [{ index: 0, next: "signed" }, { index: 1, next: "signed" }] }]);
    expect(await buildChains(certs(root, root))).toHaveLength(2);
    expect(await buildChains([])).toEqual([]);
  });
});
