import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readZipNames } from "../src/file-type";
import { MAX_HANDOFF_BYTES, detectDroppedFiles, detectPastedText, textForTool, type DroppedFileProbe } from "../src/input-detect";

describe("detectDroppedFiles", () => {
  it("detects single and multiple PDFs by magic bytes and recommends Merge PDF first for batches", () => {
    const pdfHead = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const one = detectDroppedFiles([{ name: "invoice.bin", type: "", size: 1200, head: pdfHead }]);
    expect(one?.kind).toBe("pdf");
    expect(one?.suggestions[0]?.slug).toBe("compress-pdf");
    expect(one?.suggestions[0]?.handoff).toBe(true);

    const two = detectDroppedFiles([
      { name: "a.pdf", type: "application/pdf", size: 500, head: pdfHead },
      { name: "b.pdf", type: "application/pdf", size: 600, head: pdfHead },
    ]);
    expect(two?.kind).toBe("pdf");
    expect(two?.badge).toContain("2 FILES");
    expect(two?.suggestions[0]?.slug).toBe("merge-pdf");
    expect(two?.suggestions[0]?.handoff).toBe(true);
  });

  it("detects raster images, HEIC photos, SVG vectors, Word .docx, legacy .doc and ZIP archives", () => {
    const pngHead = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(detectDroppedFiles([{ name: "photo.png", type: "image/png", size: 4000, head: pngHead }])?.suggestions[0]?.slug).toBe("image-compressor");

    const heicHead = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]); // ....ftypheic
    const heic = detectDroppedFiles([{ name: "IMG_1234.HEIC", type: "", size: 2_000_000, head: heicHead }]);
    expect(heic?.kind).toBe("image-heic");
    expect(heic?.suggestions[0]?.slug).toBe("heic-to-jpg");

    const svg = detectDroppedFiles([{ name: "icon.svg", type: "image/svg+xml", size: 512 }]);
    expect(svg?.kind).toBe("image-svg");
    expect(svg?.suggestions[0]?.slug).toBe("svg-optimizer");

    const zipHead = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
    expect(detectDroppedFiles([{ name: "report.docx", type: "", size: 8000, head: zipHead }])?.suggestions[0]?.slug).toBe("word-to-pdf");
    expect(detectDroppedFiles([{ name: "bundle.zip", type: "", size: 8000, head: zipHead }])?.suggestions[0]?.slug).toBe("unzip-files");

    const docHead = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const legacy = detectDroppedFiles([{ name: "old.doc", type: "application/msword", size: 8000, head: docHead }]);
    expect(legacy?.kind).toBe("word-legacy-doc");
    expect(legacy?.summary).toMatch(/\.docx/i);
  });

  it("handles mixed file batches and empty lists safely", () => {
    expect(detectDroppedFiles([])).toBeNull();
    const mixed = detectDroppedFiles([
      { name: "a.pdf", type: "application/pdf", size: 100 },
      { name: "b.png", type: "image/png", size: 100 },
    ]);
    expect(mixed?.kind).toBe("mixed-files");
    expect(mixed?.suggestions[0]?.slug).toBe("zip-files");
  });
});

/** What the box reads of a file: the first 4 KB, and the names inside when it is a ZIP. */
async function probe(name: string, bytes: Uint8Array, type = ""): Promise<DroppedFileProbe> {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const names = isZip ? await readZipNames(bytes.length, async (start, length) => bytes.subarray(start, start + length)) : null;
  return { name, type, size: bytes.length, head: bytes.slice(0, 4096), zipEntries: names ?? undefined };
}
const zip = (...names: string[]) => zipSync(Object.fromEntries(names.map((n) => [n, strToU8("x")])));
const typed = (mime: string, ...names: string[]) => zipSync({ mimetype: [strToU8(mime), { level: 0 }], ...Object.fromEntries(names.map((n) => [n, strToU8("x")])) });
const bytes = (...parts: (string | number)[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? Array.from(p, (c) => c.charCodeAt(0)) : [p])));
const fill = Array.from({ length: 60 }, () => 0);

const OFFICE = {
  docx: zip("[Content_Types].xml", "word/document.xml"),
  xlsx: zip("[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"),
  xlsm: zip("[Content_Types].xml", "xl/workbook.xml", "xl/vbaProject.bin"),
  pptx: zip("[Content_Types].xml", "ppt/presentation.xml"),
  docm: zip("[Content_Types].xml", "word/document.xml", "word/vbaProject.bin"),
  odt: typed("application/vnd.oasis.opendocument.text", "content.xml"),
  ods: typed("application/vnd.oasis.opendocument.spreadsheet", "content.xml"),
  epub: typed("application/epub+zip", "META-INF/container.xml"),
  // A backup of an Office folder, and an archive that holds a workbook
  plain: zip("backup/word/document.xml", "readme.txt"),
  holder: zip("report.xlsx", "slides.pptx"),
};
const mp3Frame = [0xff, 0xfb, 0x90, 0, ...Array.from({ length: 413 }, () => 0)];
const MEDIA = {
  wav: bytes("RIFF", 36, 0, 0, 0, "WAVEfmt ", ...fill),
  mp3: bytes("ID3", 3, 0, 0, ...fill),
  mp3NoTag: bytes(...mp3Frame, ...mp3Frame),
  flac: bytes("fLaC", 0, 0, 0, 34, ...fill),
  ogg: bytes("OggS", ...fill.slice(0, 23), 30, 1, "vorbis", ...fill),
  m4a: bytes(0, 0, 0, 24, "ftypM4A ", 0, 0, 0, 0, "isommp42", ...fill),
  mp4: bytes(0, 0, 0, 24, "ftypisom", 0, 0, 0, 0, "isomavc1", ...fill),
  mov: bytes(0, 0, 0, 20, "ftypqt  ", 0, 0, 0, 0, "qt  ", ...fill),
  webm: bytes(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 1, 0x42, 0x82, 0x84, "webm", ...fill),
};

describe("files built as a ZIP", () => {
  it.each([
    ["docx", "word-docx", "word-to-pdf"],
    ["xlsx", "excel", "excel-to-csv"],
    ["xlsm", "excel", "excel-to-csv"],
    ["pptx", "powerpoint", "powerpoint-to-markdown"],
    ["plain", "zip", "unzip-files"],
    ["holder", "zip", "unzip-files"],
  ] as const)("tells %s by what is inside, whatever the name says", async (id, kind, tool) => {
    for (const name of ["file", "file.zip", "file.bin", "file.docx", "file.xlsx"]) {
      const found = detectDroppedFiles([await probe(name, OFFICE[id])])!;
      expect([name, found.kind, found.suggestions[0]?.slug, found.suggestions[0]?.handoff]).toEqual([name, kind, tool, true]);
    }
  });
  it.each([
    ["docm", "a Word document with macros", ".docx"],
    ["odt", "an OpenDocument text", ".docx"],
    ["ods", "an OpenDocument spreadsheet", ".xlsx"],
    ["epub", "an EPUB book", ""],
  ] as const)("says plainly that no tool opens %s", async (id, what, saveAs) => {
    const found = detectDroppedFiles([await probe("file.zip", OFFICE[id])])!;
    expect(found.kind).toBe("no-tool-file");
    expect(found.summary).toContain(`This is ${what}. No tool here opens one.`);
    expect(found.summary).toContain(saveAs);
    expect(found.suggestions.map((s) => s.slug)).toEqual(["zip-files", "encrypt-file", "hash-generator"]);
  });
  it("goes by the name only when the list of contents could not be read", () => {
    const head = OFFICE.xlsx.slice(0, 64);
    expect(detectDroppedFiles([{ name: "a.xlsx", type: "", size: 9, head }])?.kind).toBe("excel");
    expect(detectDroppedFiles([{ name: "a.epub", type: "", size: 9, head }])?.kind).toBe("no-tool-file");
    expect(detectDroppedFiles([{ name: "a.zip", type: "", size: 9, head }])?.kind).toBe("zip");
  });
});

describe("sound and video", () => {
  it.each([
    ["wav", "WAV AUDIO"], ["mp3", "MP3 AUDIO"], ["mp3NoTag", "MP3 AUDIO"], ["flac", "FLAC AUDIO"], ["ogg", "OGG AUDIO"], ["m4a", "M4A AUDIO"],
  ] as const)("knows %s by its first bytes", async (id, badge) => {
    const found = detectDroppedFiles([await probe("recording", MEDIA[id])])!;
    expect([found.kind, found.badge, found.suggestions[0]?.slug, found.suggestions[0]?.handoff]).toEqual(["audio", badge, "audio-trimmer", true]);
  });
  it.each([["mp4", "MP4 VIDEO"], ["mov", "QUICKTIME VIDEO"], ["webm", "WEBM VIDEO"]] as const)("knows %s by its first bytes", async (id, badge) => {
    const found = detectDroppedFiles([await probe("clip", MEDIA[id])])!;
    expect([found.kind, found.badge, found.suggestions[0]?.slug, found.suggestions[0]?.handoff]).toEqual(["video", badge, "video-to-gif", true]);
  });
  it("treats an MP4 or WebM that says it is sound as sound", async () => {
    expect(detectDroppedFiles([await probe("voice.m4a", MEDIA.mp4)])?.kind).toBe("audio");
    expect(detectDroppedFiles([await probe("voice.webm", MEDIA.webm, "audio/webm")])?.kind).toBe("audio");
  });
  it("is not taken in by a text that starts with the same letters, or by a name", async () => {
    const text = (s: string) => ({ ...detectDroppedFiles([{ name: "notes.txt", type: "text/plain", size: s.length, head: strToU8(s), textSample: s }])! }).kind;
    expect(text("ID3 tags hold the title of a song.")).toBe("plain-text");
    expect(text("OggS is how every page of an Ogg file starts, codec vorbis or not.")).toBe("plain-text");
    expect(detectDroppedFiles([await probe("song.mp3", bytes("%PDF-1.7\n"))])?.kind).toBe("pdf");
    expect(detectDroppedFiles([await probe("song.mp3", bytes("MZ", 0x90, 0, ...fill))])?.kind).toBe("unknown-file");
  });
  it("packs several together, because the tools take one at a time", async () => {
    const found = detectDroppedFiles([await probe("a.wav", MEDIA.wav), await probe("b.mp3", MEDIA.mp3)])!;
    expect(found.badge).toBe("AUDIO · 2 FILES");
    expect(found.suggestions.map((s) => [s.slug, s.handoff])).toEqual([["zip-files", true], ["audio-trimmer", false]]);
  });
  it("does not carry a video that is too big for tab memory", async () => {
    const found = detectDroppedFiles([{ ...(await probe("a.mp4", MEDIA.mp4)), size: MAX_HANDOFF_BYTES + 1 }])!;
    expect(found.suggestions[0]).toMatchObject({ slug: "video-to-gif", handoff: false });
    expect(found.summary).not.toMatch(/already loaded/);
  });
});

describe("text files by name or content", () => {
  it("knows Dockerfiles, GraphQL, Mermaid and saved emails", () => {
    const kind = (name: string, textSample?: string) => detectDroppedFiles([{ name, type: "", size: 100, textSample }])!.kind;
    expect([kind("Dockerfile"), kind("api.dockerfile"), kind("Dockerfile.dev"), kind("schema.graphql"), kind("a.mmd"), kind("mail.eml")]).toEqual(["dockerfile", "dockerfile", "dockerfile", "graphql", "mermaid", "email-headers"]);
    expect(kind("notes", "FROM node:22\nRUN npm ci")).toBe("dockerfile");
    expect(kind("id.txt", "3f2504e0-4f89-41d3-9a0c-0305e82c3301")).toBe("uuid");
  });
  it("does not call a file without a known type text", () => {
    expect(detectDroppedFiles([{ name: "blob", type: "", size: 100, textSample: "a\0b\u0001" }])?.kind).toBe("unknown-file");
    expect(detectDroppedFiles([{ name: "blob", type: "", size: 100, textSample: "caf\uFFFD and more" }])?.kind).toBe("unknown-file");
    expect(detectDroppedFiles([{ name: "note", type: "", size: 9000, textSample: "A long note that was cut\uFFFD" }])?.kind).toBe("plain-text");
  });
});

describe("what is carried to a suggested tool", () => {
  it("carries text to every text suggestion except the Base64 tool for a JWT, which it could not read", () => {
    expect(detectPastedText('{"a":1}')?.suggestions.every((s) => s.handoff)).toBe(true);
    expect(detectPastedText("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig")?.suggestions.map((s) => [s.slug, s.handoff])).toEqual([["jwt-decoder", true], ["base64-encoder", false]]);
  });
  it("does not promise that a dropped text file opens in a tool that only takes text", () => {
    const json = detectDroppedFiles([{ name: "data.json", type: "application/json", size: 10 }]);
    expect(json?.suggestions[0]).toMatchObject({ slug: "json-formatter", handoff: false });
    expect(json?.summary).not.toMatch(/already loaded/);
  });
  it("takes the address out of a cURL command for URL Parser and leaves everything else alone", () => {
    expect(textForTool("curl", "url-parser", "curl -s 'https://api.example.com/a?b=1' -H 'X: y'")).toBe("https://api.example.com/a?b=1");
    expect(textForTool("curl", "url-parser", "curl example.com")).toBe("");
    expect(textForTool("curl", "curl-to-fetch", "curl example.com")).toBe("curl example.com");
    expect(textForTool("json", "json-formatter", " {} ")).toBe(" {} ");
  });
});

describe("detectPastedText", () => {
  it("recognizes JWT, cURL, JSON, CSV, HTML, CSS, JS, SQL, TOML, YAML, Markdown, URL, colour, cron and plain text", () => {
    expect(detectPastedText("   ")).toBeNull();
    expect(detectPastedText("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123")?.kind).toBe("jwt");
    expect(detectPastedText("curl -X POST https://api.example.com/items")?.kind).toBe("curl");
    expect(detectPastedText('{"hello":"world","n":1}')?.kind).toBe("json");
    expect(detectPastedText("name,age\nAda,36\nGrace,85")?.kind).toBe("csv");
    expect(detectPastedText("1\n00:00:01,000 --> 00:00:02,000\nHello, there")?.suggestions[0]?.slug).toBe("subtitle-converter");
    expect(detectPastedText("WEBVTT\n\n00:01.000 --> 00:02.000\n- Hello")?.kind).toBe("subtitles");
    expect(detectPastedText("The arrow --> points from 10:30 to 11:00.")?.kind).toBe("plain-text");
    expect(detectPastedText("<svg viewBox=\"0 0 10 10\"><rect /></svg>")?.kind).toBe("image-svg");
    expect(detectPastedText("<!doctype html><html><body><p>Hi</p></body></html>")?.kind).toBe("html");
    expect(detectPastedText("<?xml version=\"1.0\"?><root><item>1</item></root>")?.kind).toBe("xml");
    expect(detectPastedText(".btn { color: red; padding: 8px; }")?.kind).toBe("css");
    expect(detectPastedText("export function sum(a, b) { return a + b; }")?.kind).toBe("javascript");
    expect(detectPastedText("SELECT id, name FROM users WHERE active = 1")?.kind).toBe("sql");
    expect(detectPastedText("[package]\nname = \"toolwright\"\nversion = \"1.0.0\"")?.kind).toBe("toml");
    expect(detectPastedText("name: toolwright\nprivate: true")?.kind).toBe("yaml");
    expect(detectPastedText("# Release Notes\n\n- Faster builds\n- Zero uploads")?.kind).toBe("markdown");
    expect(detectPastedText("https://example.com/path?utm_source=test")?.kind).toBe("url");
    expect(detectPastedText("#0b57d0")?.kind).toBe("color");
    expect(detectPastedText("*/15 * * * 1-5")?.kind).toBe("cron");
    expect(detectPastedText("SGVsbG8gd29ybGQgZnJvbSBUb29sd3JpZ2h0")?.kind).toBe("base64");
    expect(detectPastedText("Just a short ordinary sentence to count words.")?.kind).toBe("plain-text");
  });
});
