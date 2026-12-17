import { describe, expect, it } from "vitest";
import { detectDroppedFiles, detectPastedText, textForTool } from "../src/input-detect";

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
