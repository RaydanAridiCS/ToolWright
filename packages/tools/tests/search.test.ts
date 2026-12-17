import { describe, expect, it } from "vitest";
import { searchPages, searchTools, tools } from "../src";
import { isOneTypoAway, matchWord } from "../src/search";

const first = (query: string) => searchTools(query)[0]?.tool.slug;
const slugs = (query: string, limit = 20) => searchTools(query, limit).map((h) => h.tool.slug);

/** Queries as people type them, and the tool that has to come first. */
const EXPECTED_FIRST: readonly (readonly [string, string])[] = [
  // Filler words
  ["merge pdf online", "merge-pdf"],
  ["sign pdf online free", "sign-pdf"],
  ["convert png to jpg free", "image-converter"],
  ["free password generator tool", "password-generator"],
  ["how do i compress a pdf", "compress-pdf"],
  ["extract text from image", "image-to-text"],
  ["remove metadata from photo", "exif-remover"],
  ["add watermark to photo", "watermark-image"],
  // One wrong, missing, extra or swapped letter
  ["comprss pdf", "compress-pdf"],
  ["jsn formatter", "json-formatter"],
  ["foramt json", "json-formatter"],
  ["pasword generator", "password-generator"],
  ["imgae compressor", "image-compressor"],
  ["markdwon preview", "markdown-preview"],
  ["qrcode", "qr-code-generator"],
  // The middle of a word does not count
  ["esign", "sign-pdf"],
  // X to Y, in the right order
  ["word to pdf", "word-to-pdf"],
  ["pdf to word", "pdf-to-word"],
  ["docx to pdf", "word-to-pdf"],
  ["png to jpg", "image-converter"],
  ["jpeg to png", "image-converter"],
  ["webp to png", "image-converter"],
  ["heic to jpg", "heic-to-jpg"],
  ["jpg to pdf", "images-to-pdf"],
  ["pdf to jpg", "pdf-to-images"],
  ["markdown to pdf", "markdown-to-pdf"],
  ["markdown to word", "markdown-to-word"],
  ["html to markdown", "html-to-markdown"],
  ["json to csv", "json-csv-converter"],
  ["csv to json", "json-csv-converter"],
  ["yaml to json", "json-yaml-converter"],
  ["excel to csv", "excel-to-csv"],
  ["svg to png", "svg-to-png"],
  ["image to base64", "image-to-base64"],
  ["pdf to excel", "pdf-to-excel"],
  // Plain names, synonyms and single words
  ["merge pdf", "merge-pdf"],
  ["combine pdf files", "merge-pdf"],
  ["pdf password remover", "unlock-pdf"],
  ["shrink image", "image-compressor"],
  ["tinypng", "image-compressor"],
  ["resize image", "image-resizer"],
  ["uuid", "unique-id-generator"],
  ["sha256", "hash-generator"],
  ["decode jwt", "jwt-decoder"],
  ["base64 decode", "base64-encoder"],
  ["camelcase", "case-converter"],
  ["word count", "word-counter"],
  ["compare text", "text-diff"],
  ["scan qr code", "qr-code-scanner"],
  ["unix timestamp", "timestamp-converter"],
  ["minify css", "css-formatter"],
  ["phishing link", "suspicious-link-checker"],
  ["hide email addresses", "hide-private-data"],
  ["cron", "cron-explainer"],
];

describe("searchTools on real queries", () => {
  it.each(EXPECTED_FIRST)("%s → %s", (query, slug) => {
    expect(first(query)).toBe(slug);
  });

  it("never mistakes the middle of a short word for a match", () => {
    expect(slugs("esign")).not.toContain("color-converter");
  });

  it("puts a corrected typo below every real match", () => {
    const hits = slugs("cron", 50);
    expect(hits[0]).toBe("cron-explainer");
    expect(hits.indexOf("crop-pdf")).toBeGreaterThan(hits.indexOf("cron-explainer"));
    expect(slugs("text").indexOf("text-diff")).toBeLessThan(10);
  });

  it("keeps the rule that every word with a meaning must match", () => {
    expect(searchTools("json zzzzzz")).toEqual([]);
    expect(searchTools("zzzzqqq online free")).toEqual([]);
  });

  it("still answers a query made only of filler words, and copes with odd input", () => {
    expect(() => searchTools("to the my free")).not.toThrow();
    for (const odd of ["", "   ", "???", "\u0000", "(((", "日本語", "a".repeat(10_000)]) expect(Array.isArray(searchTools(odd))).toBe(true);
  });

  it("still finds every tool by its own name", () => {
    for (const tool of tools) expect(slugs(tool.name, 5), tool.name).toContain(tool.slug);
  });
});

describe("matchWord and isOneTypoAway", () => {
  it("accepts one wrong, missing, extra or swapped letter, and not two", () => {
    expect(isOneTypoAway("comprss", "compress")).toBe(true);
    expect(isOneTypoAway("compresss", "compress")).toBe(true);
    expect(isOneTypoAway("conpress", "compress")).toBe(true);
    expect(isOneTypoAway("copmress", "compress")).toBe(true);
    expect(isOneTypoAway("compress", "compress")).toBe(false);
    expect(isOneTypoAway("cmprss", "compress")).toBe(false);
  });

  it("forgives nothing in words shorter than four letters", () => {
    expect(matchWord("pdg", "pdf")).toBeNull();
    expect(matchWord("jpf", "jpg")).toBeNull();
    expect(matchWord("jsn", "json")).toBe("typo");
  });

  it("looks inside a word only for longer queries", () => {
    expect(matchWord("sign", "design")).toBeNull();
    expect(matchWord("merge", "merge")).toBe("exact");
    expect(matchWord("form", "formatter")).toBe("prefix");
    expect(matchWord("format", "reformat")).toBe("inside");
  });
});

describe("searchPages", () => {
  const pages = [
    { href: "/convert/png-to-jpg", title: "PNG to JPG Converter", keywords: ["png to jpg"] },
    { href: "/convert/jpg-to-png", title: "JPG to PNG Converter", keywords: ["jpg to png"] },
    { href: "/guides/redact", title: "How to redact a PDF properly", keywords: ["black out"] },
  ];

  it("uses the same rules: direction, filler words and typos", () => {
    expect(searchPages("png to jpg", pages)[0]?.href).toBe("/convert/png-to-jpg");
    expect(searchPages("jpeg to png online", pages)[0]?.href).toBe("/convert/jpg-to-png");
    expect(searchPages("redct pdf", pages).map((p) => p.href)).toEqual(["/guides/redact"]);
    expect(searchPages("", pages)).toEqual([]);
    expect(searchPages("zzzzqqq", pages)).toEqual([]);
  });
});
