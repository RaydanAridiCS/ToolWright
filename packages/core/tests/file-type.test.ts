import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { FILE_KINDS } from "../src/file-signatures";
import { asciiBytes, extensionOf, hexBytes, identifyFile, readTextStart, readZipNames, visibleName, type ReadPart } from "../src/file-type";
import { detectDroppedFiles } from "../src/input-detect";
import { sha, toHex } from "../src/hash";
import { Sha256 } from "../src/sha256-stream";

/** Bytes from text and numbers: b("GIF89a", 1, 0). */
const b = (...parts: (string | number | Uint8Array | number[])[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? Array.from(p, (c) => c.charCodeAt(0)) : typeof p === "number" ? [p] : Array.from(p))));
const zeros = (n: number) => new Uint8Array(n);
/** Bytes that are no text and follow no known pattern. */
const noise = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 151 + 7) % 256);
const put = (size: number, ...pieces: [number, Uint8Array][]) => {
  const out = new Uint8Array(size);
  for (const [at, bytes] of pieces) out.set(bytes, at);
  return out;
};
const le = (n: number, size: number) => Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** i) % 256);
const zip = (names: string[], text = "x") => zipSync(Object.fromEntries(names.map((n) => [n, strToU8(text)])));
const withMime = (type: string, ...names: string[]) => zipSync({ mimetype: [strToU8(type), { level: 0 }], ...Object.fromEntries(names.map((n) => [n, strToU8("x")])) });
const brand = (main: string, ...others: string[]) => b(0, 0, 0, 16 + others.length * 4, "ftyp", main, 0, 0, 0, 0, others.join(""), noise(40));
const pe = (flags: number) => put(400, [0, b("MZ", 0x90, 0)], [60, b(le(128, 4))], [128, b("PE", 0, 0, 0x64, 0x86)], [150, b(le(flags, 2))]);

/** A small old-style Office container: header, one table, and the directory in as many pieces as needed. */
function ole(names: string[], classId?: number[]): Uint8Array {
  const entries = ["Root Entry", ...names];
  const pieces = Math.ceil(entries.length / 4);
  const out = zeros(512 * (2 + pieces));
  out.set(b(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1));
  out.set(le(9, 2), 30);
  out.set(le(1, 4), 48);
  out.fill(0xff, 76, 512);
  out.set(le(0, 4), 76);
  out.fill(0xff, 512, 1024);
  for (let i = 1; i < pieces; i++) out.set(le(i + 1, 4), 512 + i * 4);
  out.set(le(0xfffffffe, 4), 512 + pieces * 4);
  entries.forEach((name, i) => {
    const at = 1024 + i * 128;
    Array.from(name).forEach((c, j) => out.set(le(c.charCodeAt(0), 2), at + j * 2));
    out.set(le((name.length + 1) * 2, 2), at + 64);
    out[at + 66] = i === 0 ? 5 : 2;
    if (i === 0 && classId) out.set(classId, at + 80);
  });
  return out;
}

const mp3 = () => {
  const frame = put(417, [0, b(0xff, 0xfb, 0x90, 0x00)]);
  return b(frame, frame, frame);
};
const adts = () => {
  const frame = put(64, [0, b(0xff, 0xf1, 0x50, 0x80, 64 >> 3, (64 & 7) << 5, 0xfc)]);
  return b(frame, frame);
};

const FIXTURES: Record<string, Uint8Array> = {
  png: b(0x89, "PNG\r\n", 0x1a, "\n", noise(30)),
  jpeg: b(0xff, 0xd8, 0xff, 0xe0, 0, 16, "JFIF", 0, noise(30)),
  gif: b("GIF89a", 1, 0, 1, 0, 0x80, 0, 0),
  webp: b("RIFF", 30, 0, 0, 0, "WEBPVP8 ", noise(20)),
  avif: brand("avif", "mif1", "miaf"),
  heic: brand("heic", "mif1", "heic"),
  bmp: b("BM", le(100, 4), 0, 0, 0, 0, le(54, 4), le(40, 4), noise(60)),
  tiff: b("II*", 0, le(8, 4), noise(20)),
  ico: b(0, 0, 1, 0, 1, 0, 16, 16, 0, 0, noise(20)),
  jxl: b(0, 0, 0, 12, "JXL ", 13, 10, 0x87, 10),
  jp2: b(0, 0, 0, 12, "jP  ", 13, 10, 0x87, 10),
  cr3: brand("crx ", "isom"),
  psd: b("8BPS", 0, 1, zeros(20)),
  svg: strToU8('<?xml version="1.0"?>\n<!-- drawn by hand -->\n<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
  mp3: mp3(),
  wav: b("RIFF", 36, 0, 0, 0, "WAVEfmt ", noise(20)),
  flac: b("fLaC", 0, 0, 0, 34, noise(40)),
  ogg: b("OggS", zeros(23), 30, 1, "vorbis", zeros(22)),
  opus: b("OggS", zeros(22), 1, 19, "OpusHead", 1, 2, zeros(9)),
  m4a: brand("M4A ", "isom", "mp42"),
  aac: adts(),
  aiff: b("FORM", 0, 0, 0, 46, "AIFFCOMM", zeros(20)),
  midi: b("MThd", 0, 0, 0, 6, 0, 1, 0, 2, 0, 96),
  amr: b("#!AMR\n", noise(20)),
  mp4: brand("isom", "iso2", "avc1", "mp41"),
  mov: brand("qt  ", "qt  "),
  "3gp": brand("3gp5", "isom"),
  webm: b(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 1, 0x42, 0x82, 0x84, "webm", zeros(8)),
  mkv: b(0x1a, 0x45, 0xdf, 0xa3, 0xa3, 0x42, 0x86, 0x81, 1, 0x42, 0x82, 0x88, "matroska", zeros(8)),
  avi: b("RIFF", 30, 0, 0, 0, "AVI LIST", noise(20)),
  ogv: b("OggS", zeros(23), 0x80, "theora", zeros(30)),
  flv: b("FLV", 1, 5, 0, 0, 0, 9),
  mpeg: b(0, 0, 1, 0xba, 0x44, noise(20)),
  ts: put(600, [0, b(0x47)], [188, b(0x47)], [376, b(0x47)]),
  asf: b(0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, 0xa6, 0xd9, noise(20)),
  pdf: strToU8("%PDF-1.7\n1 0 obj\n<<>>\nendobj"),
  docx: zip(["[Content_Types].xml", "_rels/.rels", "word/document.xml"]),
  docm: zip(["[Content_Types].xml", "word/document.xml", "word/vbaProject.bin"]),
  xlsx: zip(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]),
  xlsm: zip(["[Content_Types].xml", "xl/workbook.xml", "xl/vbaProject.bin"]),
  xlsb: zip(["[Content_Types].xml", "xl/workbook.bin"]),
  pptx: zip(["[Content_Types].xml", "ppt/presentation.xml"]),
  pptm: zip(["[Content_Types].xml", "ppt/presentation.xml", "ppt/vbaProject.bin"]),
  doc: ole(["1Table", "\u0005SummaryInformation", "Data", "CompObj", "WordDocument"]),
  xls: ole(["Workbook"]),
  ppt: ole(["Current User", "PowerPoint Document"]),
  msg: ole(["__nameid_version1.0", "__properties_version1.0"]),
  ole: ole(["Contents"]),
  "office-locked": ole(["EncryptionInfo", "EncryptedPackage"]),
  odt: withMime("application/vnd.oasis.opendocument.text", "content.xml"),
  ods: withMime("application/vnd.oasis.opendocument.spreadsheet", "content.xml"),
  odp: withMime("application/vnd.oasis.opendocument.presentation", "content.xml"),
  iwork: zip(["Index/Document.iwa", "Metadata/Properties.plist"]),
  rtf: strToU8("{\\rtf1\\ansi Hello}"),
  epub: withMime("application/epub+zip", "META-INF/container.xml"),
  mobi: put(120, [0, b("A_book")], [60, b("BOOKMOBI")]),
  ps: strToU8("%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10"),
  djvu: b("AT&TFORM", 0, 0, 1, 0, "DJVUINFO"),
  zip: zip(["a.txt", "b/c.txt"]),
  rar: b("Rar!", 0x1a, 7, 1, 0, noise(20)),
  "7z": b("7z", 0xbc, 0xaf, 0x27, 0x1c, 0, 4, noise(20)),
  gz: b(0x1f, 0x8b, 8, 0, noise(20)),
  tar: put(1024, [0, b("notes.txt")], [257, b("ustar", 0, "00")]),
  bz2: b("BZh91AY&SY", noise(40)),
  xz: b(0xfd, "7zXZ", 0, 0, 4, noise(20)),
  zst: b(0x28, 0xb5, 0x2f, 0xfd, noise(20)),
  cab: b("MSCF", 0, 0, 0, 0, noise(20)),
  iso: put(40_000, [32_769, b("CD001", 1)]),
  twenc: b("TWENC", 1, noise(60)),
  ttf: b(0, 1, 0, 0, 0, 12, 0, 128, 0, 3, 0, 64, "GSUB", noise(20)),
  otf: b("OTTO", 0, 9, 0, 128, 0, 3, 0, 16, "CFF ", noise(20)),
  ttc: b("ttcf", 0, 1, 0, 0, 0, 0, 0, 2),
  woff: b("wOFF", 0, 1, 0, 0, noise(20)),
  woff2: b("wOF2", 0, 1, 0, 0, noise(20)),
  exe: pe(0x0022),
  dll: pe(0x2022),
  dos: put(300, [0, b("MZ", 0x50, 0, 2, 0)]),
  msi: ole(["\u4840\u3f3f"], [0x84, 0x10, 0x0c, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46]),
  msix: zip(["[Content_Types].xml", "AppxManifest.xml", "app.exe"]),
  lnk: b(0x4c, 0, 0, 0, 1, 0x14, 2, 0, 0, 0, 0, 0, 0xc0, zeros(20)),
  chm: b("ITSF", 3, 0, 0, 0, noise(20)),
  elf: b(0x7f, "ELF", 2, 1, 1, zeros(20)),
  macho: b(0xcf, 0xfa, 0xed, 0xfe, 7, 0, 0, 1, zeros(20)),
  dmg: put(4096, [0, noise(3000)], [4096 - 512, b("koly", 0, 0, 0, 4)]),
  deb: b("!<arch>\ndebian-binary   ", "1796295870  0     0     100644  4         `\n2.0\n", noise(20)),
  rpm: b(0xed, 0xab, 0xee, 0xdb, 3, 0, zeros(20)),
  apk: zip(["AndroidManifest.xml", "classes.dex", "META-INF/MANIFEST.MF"]),
  ipa: zip(["Payload/Example.app/Info.plist"]),
  jar: zip(["META-INF/MANIFEST.MF", "com/example/Main.class"]),
  class: b(0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 61, 0, 20),
  wasm: b(0, "asm", 1, 0, 0, 0),
  crx: b("Cr24", 3, 0, 0, 0, noise(20)),
  script: strToU8("#!/usr/bin/env python3\nprint('hello')\n"),
  sqlite: b("SQLite format 3", 0, 16, 0, 1, 1, zeros(20)),
  xml: strToU8('<?xml version="1.0"?>\n<list><item/></list>'),
  html: strToU8("<!-- page -->\n<!DOCTYPE html>\n<html><body>Hello</body></html>"),
  text: strToU8("Hello Ann, see you at five.\n"),
};

const reader = (bytes: Uint8Array): ReadPart => async (start, length) => bytes.slice(start, start + length);
const identify = (name: string, bytes: Uint8Array) => identifyFile(name, bytes.length, reader(bytes));
const traps = async (name: string, bytes: Uint8Array) => (await identify(name, bytes)).traps.map((t) => `${t.id} ${t.tone}`);

describe("types", () => {
  it("has a fixture for each type, and knows more than sixty", () => {
    expect(Object.keys(FIXTURES).sort()).toEqual(Object.keys(FILE_KINDS).sort());
    expect(Object.keys(FILE_KINDS).length).toBeGreaterThan(60);
  });
  it.each(Object.entries(FIXTURES))("%s is recognised, with and without its ending", async (id, bytes) => {
    const ending = FILE_KINDS[id]!.ext[0]!;
    const right = await identify(`file.${ending}`, bytes);
    expect(right.kind?.id).toBe(id);
    expect(right.fit).toBe("match");
    const none = await identify("file", bytes);
    expect([none.kind?.id, none.fit, none.suggestedName]).toEqual([id, "no-ending", `file.${ending}`]);
    // With the ending of another group it is a mismatch, and the type stays the same.
    const other = FILE_KINDS[id]!.group === "image" ? "mp3" : "png";
    const wrong = await identify(`file.${other}`, bytes);
    expect([wrong.kind?.id, wrong.fit]).toEqual([id, "mismatch"]);
  });
  it("other forms of the same types", async () => {
    const forms: [string, Uint8Array][] = [
      ["tiff", b("MM", 0, "*", 0, 0, 0, 8, noise(9))], ["mp3", b("ID3", 4, 0, 0, 0, 0, 2, 1, noise(40))], ["macho", b(0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2, noise(20))],
      ["mov", b(0, 0, 0, 8, "wide", noise(20))], ["mp4", brand("dash", "iso6")], ["heic", brand("mif1", "heic")], ["avif", brand("mif1", "avif")], ["rar", b("Rar!", 0x1a, 7, 0, noise(20))],
      ["html", strToU8("<html lang=en><p>Hi")], ["svg", strToU8("<svg viewBox='0 0 1 1'/>")], ["text", strToU8('{"a": 1}')], ["text", b(0xff, 0xfe, "H", 0, "i", 0)], ["text", b(0xef, 0xbb, 0xbf, "Hi")],
      ["text", b("Gr", 0xfc, 0xdf, "e aus der alten Zeit")], ["text", strToU8("مرحبا")], ["zip", zipSync({})],
    ];
    for (const [id, bytes] of forms) expect((await identify("x", bytes)).kind?.id, id).toBe(id);
  });
  it("gives no answer for unknown bytes, and none for an empty file", async () => {
    const unknown = await identify("data.xyz", noise(5000));
    expect(unknown).toMatchObject({ kind: null, label: "Unknown", fit: "unknown", traps: [] });
    expect(unknown.tool).toBeUndefined();
    expect(hexBytes(unknown.head.subarray(0, 4))).toBe("07 9E 35 CC");
    expect(await identify("photo.jpg", noise(5000))).toMatchObject({ kind: null, fit: "mismatch", fitText: expect.stringContaining("does not start like that") });
    expect(await identify("a.txt", zeros(0))).toMatchObject({ kind: null, label: "Empty file" });
    for (const bytes of [b(0), b("BM", noise(40)), b(0, 0, 1, 0, noise(20)), b("RIFF", 4, 0, 0, 0, "ABCD", noise(20)), b(0xff, 0xfb, 0x90, noise(800))]) expect((await identify("x", bytes)).kind, hexBytes(bytes.subarray(0, 12))).toBeNull();
  });
  it("takes a text for a text, whatever it starts with", async () => {
    for (const start of ["MZ is a licence plate in Mainz", "OTTO is at home today", "true is not false here", "BZh1 room", "BM 100 is a number", "GIF8 or not", "ID3 tags are nice", "FORM of address"]) expect((await identify("note.txt", strToU8(start))).kind?.id, start).toBe("text");
  });
  it("names a damaged archive with care", async () => {
    const cut = FIXTURES.docx!.slice(0, 80);
    expect(await identify("a.docx", cut)).toMatchObject({ kind: { id: "zip" }, detail: expect.stringContaining("may also be an Office file") });
  });
  it("reads text with a character cut at the end of the piece", () => {
    expect(readTextStart(strToU8("a" + "é".repeat(3000)).subarray(0, 4100))?.encoding).toBe("UTF-8");
    expect(readTextStart(b("abc", 0xc3))).toBeNull();
  });
});

describe("name and content", () => {
  it("explains the fit in plain words", async () => {
    const fit = async (name: string, id: string) => (await identify(name, FIXTURES[id]!)).fitText;
    expect(await fit("a.jpg", "exe")).toBe('The ending .jpg stands for "JPEG image", but the content is "Windows program". The usual ending is .exe.');
    expect(await fit("a.csv", "text")).toBe("The ending .csv fits, because such files are plain text.");
    expect(await fit("a.cbz", "zip")).toBe("The ending .cbz fits, because such files are built like this.");
    expect(await fit("a.qqq", "pdf")).toBe('This page does not know the ending .qqq. For "PDF document" the usual one is .pdf.');
    expect((await identify("scan", FIXTURES.pdf!)).suggestedName).toBe("scan.pdf");
  });
  it("finds the real ending", () => {
    const cases: [string, string][] = [["a.PDF", "pdf"], ["a.tar.gz", "gz"], [".gitignore", ""], ["a", ""], ["a.", ""], ["a.exe ", "exe"], ["a.exe. .", "exe"], ["v1.2 notes", ""], ["a\u202Egpj.exe", "exe"], ["a.p\u200Bdf", "pdf"], ["folder.d/file", ""]];
    expect(cases.map(([name]) => extensionOf(name))).toEqual(cases.map(([, ext]) => ext));
  });
});

describe("traps", () => {
  const exe = FIXTURES.exe!;
  it("two endings", async () => {
    expect(await traps("invoice.pdf.exe", exe)).toEqual(["two-endings strong", "program weak"]);
    expect(await traps("photo.jpg.html", FIXTURES.html!)).toEqual(["two-endings weak"]);
    for (const name of ["backup.tar.gz", "report.pdf.zip", "app.min.js", "v1.2.txt", "a.jpeg.jpg", "data.csv.gz"]) expect((await traps(name, FIXTURES.gz!)).filter((t) => t.startsWith("two")), name).toEqual([]);
  });
  it("a direction mark that turns the name round", async () => {
    const r = await identify("invoice\u202Efdp.exe", exe);
    expect(r.traps[0]).toMatchObject({ id: "direction", tone: "strong", why: 'It can look like "invoiceexe.pdf", but the real ending is .exe.' });
    expect(visibleName(r.name)).toBe("invoice[U+202E]fdp.exe");
    expect(await traps("תמונה.png", FIXTURES.png!)).toEqual([]);
    expect(await traps("صورة\u200F.png", FIXTURES.png!)).toEqual([]);
  });
  it("many spaces before the real ending", async () => {
    const r = await identify(`invoice.pdf${" ".repeat(60)}.exe`, exe);
    expect(r.traps.map((t) => t.id)).toEqual(["spaces", "two-endings", "program"]);
    expect(visibleName(r.name)).toBe("invoice.pdf[60 spaces].exe");
    expect((await traps("cv\u2800\u2800\u2800\u2800\u2800.scr", exe))[0]).toBe("spaces strong");
    expect(await traps("my holiday photo.png", FIXTURES.png!)).toEqual([]);
  });
  it("programs, also behind a harmless ending", async () => {
    expect(await traps("setup.exe", exe)).toEqual(["program weak"]);
    expect((await identify("photo.jpg", exe)).traps[0]).toMatchObject({ id: "program", tone: "strong", title: "A program with the ending .jpg" });
    for (const id of ["dll", "dos", "msi", "lnk", "elf", "macho", "dmg", "apk", "jar", "deb"]) expect((await traps("x", FIXTURES[id]!))[0], id).toBe("program weak");
  });
  it("scripts, by their first line or their ending", async () => {
    expect(await traps("run", FIXTURES.script!)).toEqual(["script weak"]);
    expect(await traps("photo.png", FIXTURES.script!)).toEqual(["script strong"]);
    for (const name of ["a.bat", "a.ps1", "a.vbs", "a.js", "a.reg", "a.sh"]) expect(await traps(name, FIXTURES.text!), name).toEqual(["script weak"]);
    expect((await identify("a.hta", FIXTURES.html!)).traps[0]!.why).toContain("On Windows");
    for (const name of ["a.txt", "a.csv", "a.py", "a.css"]) expect(await traps(name, FIXTURES.text!), name).toEqual([]);
  });
  it("Office files with macros", async () => {
    for (const id of ["docm", "xlsm", "pptm"]) expect(await traps(`a.${id}`, FIXTURES[id]!), id).toEqual(["macros strong"]);
    expect(await identify("a.docx", FIXTURES.docm!)).toMatchObject({ fit: "mismatch", traps: [{ id: "macros" }] });
    expect(await traps("a.xls", ole(["Workbook", "_VBA_PROJECT_CUR"]))).toEqual(["macros strong"]);
    expect(await traps("a.doc", ole(["WordDocument", "Macros"]))).toEqual(["macros strong"]);
    expect(await traps("a.xlsb", zip(["[Content_Types].xml", "xl/workbook.bin", "xl/vbaProject.bin"]))).toEqual(["macros strong"]);
    for (const id of ["docx", "xls", "doc", "odt"]) expect(await traps(`a.${id}`, FIXTURES[id]!), id).toEqual([]);
  });
});

describe("reading", () => {
  it("asks for small pieces only, also from a file of several gigabytes", async () => {
    const size = 6_000_000_000;
    const archive = zip(["AndroidManifest.xml", "classes.dex"]);
    let asked = 0;
    const read: ReadPart = async (start, length) => {
      asked += length;
      const out = zeros(Math.min(length, size - start));
      out.set(b("PK", 3, 4).subarray(start), 0);
      // The list of contents stands at the very end.
      const from = size - archive.length;
      for (let i = Math.max(0, from - start); i < out.length; i++) out[i] = archive[start + i - from]!;
      return out;
    };
    expect((await identifyFile("app.apk", size, read)).kind?.id).toBe("apk");
    expect(asked).toBeLessThan(200_000);
  });
  it("survives damaged containers", async () => {
    const endless = ole(["A", "B", "C", "D", "E"]);
    endless.set(le(1, 4), 512 + 2 * 4); // the directory points back at itself
    const cases = [endless, FIXTURES.doc!.slice(0, 600), b(0xd0, 0xcf, 0x11, 0xe0, noise(600)), b("PK", 3, 4, noise(500)), b("PK", 5, 6, new Uint8Array(18).fill(255)), b("MZ", new Uint8Array(200).fill(255)), FIXTURES.docx!.map((v, i) => (i > 200 ? v ^ 0x55 : v))];
    for (const bytes of cases) expect((await identify("x.bin", bytes)).kind).not.toBeNull();
    for (let i = 0; i < 400; i++) {
      const base = Object.values(FIXTURES)[i % Object.keys(FIXTURES).length]!.slice(0, 3000);
      for (let j = 0; j < 6; j++) base[(i * 31 + j * 97) % base.length] = (i * 13 + j * 41) % 256;
      await expect(identify("x.bin", base)).resolves.toBeTruthy();
    }
    expect(await readZipNames(10, reader(noise(10)))).toBeNull();
  });
  it("shows bytes as letters", () => expect(asciiBytes(b("PK", 3, 4, "é"))).toBe("PK..."));
});

describe("tools and the home page box", () => {
  it("offers a fitting tool", async () => {
    const tool = async (name: string, id: string) => (await identify(name, FIXTURES[id]!)).tool?.slug;
    expect(await Promise.all([tool("a", "pdf"), tool("a", "png"), tool("a.exe", "heic"), tool("a", "zip"), tool("a", "docx"), tool("a", "mp3"), tool("a", "mp4"), tool("a", "twenc"), tool("a.json", "text"), tool("a.jpg", "text")])).toEqual(["compress-pdf", "image-compressor", "heic-to-jpg", "unzip-files", "word-to-pdf", "audio-trimmer", "video-to-gif", "encrypt-file", "json-formatter", "word-counter"]);
    for (const id of ["exe", "apk", "ttf", "rar", "sqlite"]) expect(await tool("a", id), id).toBeUndefined();
  });
  it("recognises the same signatures in the box", () => {
    const box = (id: string, name = "x") => detectDroppedFiles([{ name, type: "", size: 100, head: FIXTURES[id]!.slice(0, 64) }])!.kind;
    expect(["pdf", "png", "jpeg", "webp", "bmp", "gif", "heic", "zip"].map((id) => box(id))).toEqual(["pdf", "image-raster", "image-raster", "image-raster", "image-raster", "image-gif", "image-heic", "zip"]);
    // An AVIF image also lists the general brand of the HEIC family, and was taken for a HEIC photo before.
    expect(box("avif")).toBe("image-raster");
  });
});

it("SHA-256 in pieces gives the same as the browser's own", async () => {
  for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100_003]) {
    const data = noise(size);
    const whole = toHex(await sha("SHA-256", data));
    expect(toHex(new Sha256().update(data).digest()), String(size)).toBe(whole);
    const parts = new Sha256();
    for (let at = 0; at < size; at += 37) parts.update(data.subarray(at, at + 37));
    expect(toHex(parts.digest()), `${size} in pieces`).toBe(whole);
  }
});
