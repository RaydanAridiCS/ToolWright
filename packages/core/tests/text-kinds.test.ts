import { describe, expect, it } from "vitest";
import { detectPastedText, textForTool } from "../src/input-detect";
import * as kinds from "../src/text-kinds";

const MD5 = "9e107d9d372bb6826bd81d3542a419d6";
const SHA256 = "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592";
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const MAIL = `Received: from out7.mailer.example.net (out7.mailer.example.net [203.0.113.7])
        by mx2.inbox.example with ESMTPS id 70; Tue, 1 Dec 2026 10:00:07 +0000
Return-Path: <bounce-77@mailer.example.net>
From: News <news@shop.example>
To: ann@inbox.example
Subject: Your order`;

/** Texts that are of the kind, and texts that look close and are not. */
const CASES: Record<string, { tool: string | undefined; yes: string[]; no: string[] }> = {
  timestamp: {
    tool: "timestamp-converter",
    yes: ["1760875200", " 1760875200123\n", "1760875200.25"],
    // Too short, a phone number, an article number, a card number, a year
    no: ["176087520", "5551234567", "9780306406157", "4111111111111111", "2026"],
  },
  hash: {
    tool: "hash-generator",
    yes: [MD5, SHA256, SHA256.toUpperCase(), `${SHA256}  setup file.exe`, `${SHA256} *setup.exe`],
    // One digit missing, a letter that is not hex, a long number, one letter only, a sentence
    no: [SHA256.slice(1), MD5.replace("e", "g"), "12345678901234567890123456789012", "a".repeat(31) + "1", `${MD5} is the checksum`],
  },
  ip: {
    tool: "subnet-calculator",
    yes: ["192.168.1.10", "10.0.0.0/8", "10.0.0.5/255.255.255.0", "2001:db8::1", "2001:db8::/32", "::1", "10.0.0.1 - 10.0.0.20", "10.0.0.1-10.0.0.20"],
    // Out of range, version numbers, a time, two hardware addresses, a C++ name, a range that runs backwards
    no: ["256.1.1.1", "10.0.19045", "10.0.19045.1", "10.0.0.0/33", "12:30:45", "00:1a:2b:3c:4d:5e", "00:1a:2b:3c:4d:5e:6f:70", "dead::beef", "10.0.0.20 - 10.0.0.1"],
  },
  uuid: {
    tool: undefined,
    yes: ["3f2504e0-4f89-41d3-9a0c-0305e82c3301", "{3F2504E0-4F89-41D3-9A0C-0305E82C3301}", "urn:uuid:3f2504e0-4f89-41d3-9a0c-0305e82c3301", "00000000-0000-0000-0000-000000000000"],
    // One digit missing, no such version, a letter that is not hex
    no: ["3f2504e0-4f89-41d3-9a0c-0305e82c330", "3f2504e0-4f89-91d3-9a0c-0305e82c3301", "3f2504e0-4f89-41d3-9a0c-0305e82c330z"],
  },
  "http-headers": {
    tool: "http-header-explainer",
    yes: [
      "HTTP/2 200\ncontent-type: text/html\n\n<!doctype html><html></html>",
      "GET /items HTTP/1.1\nHost: example.com",
      "Host: example.com\nUser-Agent: Mozilla/5.0\nAccept-Encoding: gzip, deflate, br\nCookie: a=1",
    ],
    // Settings files, a status line alone, a sentence
    no: ["host: example.com\nserver: nginx\norigin: main", "name: api\ncontent-type: json\nretries: 3\nport: 80", "HTTP/1.1 200 OK", "Content-Type: is the header you need here."],
  },
  "email-headers": {
    tool: "email-header-analyzer",
    yes: [
      MAIL,
      "From: Ann <ann@example.com>\nTo: bob@example.com\nSubject: Lunch\nDate: Tue, 1 Dec 2026 10:00:07 +0000\n\n<html><body><p>Hi Bob</p></body></html>",
      "Delivered-To: ann@example.com\nMessage-ID: <1@example.com>\nFrom: news@shop.example",
    ],
    // The top of a quoted answer, a settings file, a list of labels
    no: ["From: Ann\nSent: Monday\nTo: Bob\nSubject: Lunch", "from: warehouse\nto: shop\nreceived: true", "Subject: Lunch\nDate: Tuesday"],
  },
  mermaid: {
    tool: "mermaid-editor",
    yes: [
      "flowchart TD\n  A[Start] --> B{Ready?}",
      "graph LR; A-->B",
      "%% who talks to whom\nsequenceDiagram\n  Ann->>Bob: Hello",
      "---\ntitle: Pets\n---\npie title Pets\n  \"Dogs\" : 386\n  \"Cats\" : 85",
      "gantt\n  dateFormat YYYY-MM-DD\n  section Work\n  Plan :a1, 2026-01-01, 3d",
      "mindmap\n  root\n    Tools\n    Files",
    ],
    // Sentences and lists that start with the same words
    no: ["graph theory is fun\nand flowchart too", "timeline\nWe start in May and end in June.", "pie\n2 cups of flour\n1 egg", "sequenceDiagram", "journey to the center: a review\n4 stars"],
  },
  dockerfile: {
    tool: "dockerfile-linter",
    yes: ["FROM node:22-slim\nWORKDIR /app\nCOPY . .", "# syntax=docker/dockerfile:1\nARG VERSION=22\nFROM --platform=$BUILDPLATFORM node:${VERSION} AS build\nRUN npm ci"],
    // A piece of SQL, one line, a letter
    no: ["FROM users\nWHERE id = 1", "FROM node:22-slim", "FROM the start of the week\nRUN a mile every day"],
  },
  graphql: {
    tool: "graphql-formatter",
    yes: [
      "query GetUser($id: ID!) {\n  user(id: $id) { name }\n}",
      "{ hero { name } }",
      "mutation { like(id: 4) { count } }",
      "fragment Profile on User { name }",
      '"A person"\ntype User {\n  id: ID! # never changes; ever\n  name: String\n}',
      "type Query { me: User }",
    ],
    // TypeScript, JavaScript, a sentence, an unfinished query
    no: ["interface User {\n  id: string;\n  name: string;\n}", "type User = { id: ID }", "enum Color { Red, Green }", "query the database { and wait", "query GetUser {\n  user { name }"],
  },
  "data-url": {
    tool: "image-to-base64",
    yes: [PIXEL, "data:image/svg+xml;charset=utf-8;base64,PHN2Zy8+"],
    no: ["data: image/png, which we save", "data:image/png;base64,", "data:image/png;base64,not base64!", "data:, and more of it"],
  },
  "hidden-characters": {
    tool: "hidden-character-finder",
    yes: ["Your invo\u200Bice is ready.", "Open the file \u202Efdp.exe\u202C now."],
    // A family joined by zero-width joiners, a half-space in Persian, a no-break space
    no: ["Our \u{1F468}\u200D\u{1F469}\u200D\u{1F467} trip", "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645", "That is 40\u00A0euros in all."],
  },
};

describe("kinds of pasted text with a tool of their own", () => {
  for (const [kind, { tool, yes, no }] of Object.entries(CASES)) {
    it.each(yes)(`${kind}: %j`, (text) => {
      const found = detectPastedText(text)!;
      expect(found.kind).toBe(kind);
      expect(found.suggestions[0]?.slug).toBe(tool);
      expect(found.suggestions.every((s) => s.handoff)).toBe(true);
    });
    it.each(no)(`not ${kind}: %j`, (text) => expect(detectPastedText(text)!.kind).not.toBe(kind));
  }

  it("says what the value is", () => {
    const summary = (text: string) => detectPastedText(text)!.summary;
    expect(summary("1760875200")).toContain("in seconds: 2025-10-19 12:00:00 UTC");
    expect(summary("1760875200123")).toContain("in milliseconds: 2025-10-19 12:00:00 UTC");
    expect(summary(MD5)).toContain("32 hex digits, the length of an MD5 checksum");
    expect(summary("3f2504e0-4f89-41d3-9a0c-0305e82c3301")).toMatch(/version 4\. No tool here reads more out of one/);
    expect(summary("018bcfe5-6800-7000-8000-000000000000")).toContain("version 7, made on 2023-11-14 22:13:20 UTC");
    expect(summary("Your invo\u200Bice")).toContain("ZERO WIDTH SPACE");
    expect(detectPastedText("10.0.0.1 - 10.0.0.20")!.badge).toBe("IP RANGE");
  });

  it("offers a tool that can read what a data link holds, or none", () => {
    const first = (text: string) => detectPastedText(text)!.suggestions.map((s) => s.slug);
    expect(first("data:application/json;base64,eyJhIjoxfQ==")).toEqual(["base64-encoder"]);
    expect(first("data:text/html,%3Ch1%3EHi%3C%2Fh1%3E")).toEqual(["url-encoder"]);
    expect(first("data:font/woff2;base64,d09GMgABAAAAAA==")).toEqual([]);
    expect(detectPastedText("data:font/woff2;base64,d09GMgABAAAAAA==")!.summary).toContain("No tool here turns it back into a file");
  });

  it("does not send a GraphQL schema to the tool that checks queries", () => {
    expect(detectPastedText("query { me { name } }")!.suggestions.map((s) => s.slug)).toEqual(["graphql-formatter", "graphql-validator"]);
    expect(detectPastedText("type Query { me: User }")!.suggestions.map((s) => s.slug)).toEqual(["graphql-formatter"]);
  });

  it("offers the link checker for a link, and the finder for hidden characters in any other kind", () => {
    expect(detectPastedText("https://example.com/a")!.suggestions.map((s) => s.slug)).toContain("suspicious-link-checker");
    const link = detectPastedText("https://exam\u200Bple.com/a")!;
    expect([link.kind, link.suggestions[0]!.slug, link.suggestions.at(-1)!.slug]).toEqual(["url", "url-parser", "hidden-character-finder"]);
  });

  it("carries only the part that the tool reads", () => {
    expect(textForTool("hash", "hash-generator", `${SHA256}  setup.exe`)).toBe(SHA256);
    expect(textForTool("data-url", "base64-encoder", "data:text/plain;base64,SGk=")).toBe("SGk=");
    expect(textForTool("data-url", "image-to-base64", PIXEL)).toBe(PIXEL);
  });

  it("reads the two ends of a range", () => {
    expect(kinds.readIpRange("10.0.0.1 \u2013 10.0.0.20")).toEqual({ start: "10.0.0.1", end: "10.0.0.20" });
    expect(kinds.readIpRange("10.0.0.1 - 2001:db8::1")).toBeNull();
  });

  it("stays quick on a long text", () => {
    const started = performance.now();
    for (const text of ["a-".repeat(100_000), "x: y\n".repeat(50_000), `{ a { ${"b(".repeat(50_000)}`, `type A {${"b(c ".repeat(50_000)}}`, `data:image/png;base64,${"iVBO".repeat(50_000)}!`]) {
      for (const check of Object.values(kinds)) check(text);
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
