import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CV_LIMITS, emptyCv, parseCv, sampleCv, serializeCv, type Cv } from "@toolwright/core/cv";
import { createDefaultInvoice, parseInvoiceJson, serializeInvoiceJson } from "@toolwright/core/invoice-generator";
import { THEME_KEY } from "../src/components/theme-toggle";
import { FAVORITES_KEY, MAX_RECENTS, RECENTS_KEY } from "../src/lib/local-list";
import { buildDataFile, combine, FILES_ITEMS, formatStored, MAX_FILE_MB, parseStored, readDataFile, VALUE_ITEMS, type DataFile, type Values } from "../src/lib/stored-data";

const ROOT = join(import.meta.dirname, "../../..");
const KNOWN = new Set(["json-formatter", "merge-pdf", "word-counter"]);
const CODE = "made-up-code_0123456789";
const invoice = JSON.parse(serializeInvoiceJson({ ...createDefaultInvoice("2026-01-31"), notes: "Invented customer" })) as NonNullable<Values["invoiceDraft"]>;
const cv = JSON.parse(serializeCv(sampleCv("english"))) as NonNullable<Values["cvDraft"]>;
const ALL: Required<Values> = { theme: "dark", favorites: ["merge-pdf", "json-formatter"], recents: ["word-counter"], currency: "KWD", boardCode: CODE, invoiceDraft: invoice, cvDraft: cv };

const items = (file: DataFile) => {
  if (!file.ok) throw new Error(file.message);
  return file.values;
};
const refused = (content: string) => {
  const result = readDataFile(content, KNOWN);
  expect(result.ok).toBe(false);
  return (result as { message: string }).message;
};
const file = (values: unknown, extra: object = {}) => JSON.stringify({ app: "toolwright", version: 1, items: values, ...extra });

describe("the list of stored items is complete", () => {
  const sources: { rel: string; code: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules") continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(?:ts|tsx|js|mjs)$/.test(entry.name)) {
        const code = readFileSync(path, "utf8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
        sources.push({ rel: relative(ROOT, path).replaceAll("\\", "/"), code });
      }
    }
  };
  for (const dir of ["apps/web/src", "packages/core/src", "packages/tools/src", "packages/ui/src"]) walk(join(ROOT, dir));
  for (const name of ["sw.js"]) sources.push({ rel: `apps/web/public/${name}`, code: readFileSync(join(ROOT, "apps/web/public", name), "utf8") });

  // Files that may touch the browser's storage, with what they store. To add one: put the item on the list in
  // apps/web/src/lib/stored-data.ts first, so that /your-data shows it and /privacy names it.
  const REVIEWED: Record<string, string[]> = {
    "apps/web/src/components/theme-toggle.tsx": ["theme"],
    "apps/web/src/lib/local-list.ts": ["favorites", "recents"],
    "apps/web/src/lib/request-client.ts": ["boardCode"],
    "packages/tools/src/shared/currency.tsx": ["currency"],
    "packages/tools/src/tools/invoice-generator/Tool.tsx": ["invoiceDraft"],
    "packages/tools/src/tools/cv-maker/Tool.tsx": ["cvDraft"],
    "apps/web/public/sw.js": ["offline"],
    "packages/tools/src/shared/ocr-client.ts": ["languages"],
    "apps/web/src/lib/browser-data.ts": [], // reads and deletes what the others store
  };
  // Calls only, so a sentence that names localStorage does not count.
  const STORAGE = /\b(?:local|session)Storage\s*(?:\.\s*(?:(?:get|set|remove)Item|clear|key)\b|\[)|\.setItem\(|\bindexedDB\s*\.\s*\w+\(|\bcaches\s*\.\s*\w+\(|document\.cookie\s*=[^=]|\bcookieStore\s*\.|\bcacheMethod\b|storage\.getDirectory/;

  it("every file that touches browser storage is known", () => {
    const touching = sources.filter(({ code }) => STORAGE.test(code)).map(({ rel }) => rel);
    expect(touching.sort()).toEqual(Object.keys(REVIEWED).sort());
    expect(Object.values(REVIEWED).flat().sort()).toEqual([...VALUE_ITEMS, ...FILES_ITEMS].map(({ id }) => id).sort());
  });

  it("every key those files use is on the list", () => {
    const keys = VALUE_ITEMS.map(({ key }) => key);
    for (const { rel, code } of sources) {
      if (!(rel in REVIEWED)) continue;
      for (const [, key] of code.matchAll(/_KEY\s*=\s*"([^"]+)"/g)) expect(keys, rel).toContain(key);
      for (const [, key] of code.matchAll(/etItem\(\s*["'`]([^"'`$]+)["'`]/g)) expect(keys, rel).toContain(key);
    }
    expect(keys).toEqual([THEME_KEY, FAVORITES_KEY, RECENTS_KEY, "tw-currency", "tw-token", "tw-invoice-draft", "tw-cv-draft"]);
    const worker = sources.find(({ rel }) => rel.endsWith("sw.js"))!.code;
    for (const [, name] of worker.matchAll(/_CACHE = `([^`]+)`/g)) expect(name!.startsWith(FILES_ITEMS[0]!.key)).toBe(true);
  });
});

describe("stored values", () => {
  it("reads and writes the same text as the rest of the site", () => {
    expect(formatStored("theme", "dark")).toBe("dark");
    expect(formatStored("favorites", ["merge-pdf"])).toBe('["merge-pdf"]');
    expect(formatStored("invoiceDraft", invoice)).toBe(serializeInvoiceJson(parseInvoiceJson(JSON.stringify(invoice))));
    expect(formatStored("cvDraft", cv)).toBe(serializeCv(parseCv(JSON.stringify(cv))));
    for (const { id } of VALUE_ITEMS) expect(parseStored(id, formatStored(id, ALL[id]))).toEqual(ALL[id]);
  });

  it("the invoice schema keeps every field of an invoice", () => {
    expect(parseStored("invoiceDraft", serializeInvoiceJson(createDefaultInvoice()))).toEqual(JSON.parse(serializeInvoiceJson(createDefaultInvoice())));
  });

  it("the CV schema keeps every field of a CV", () => {
    for (const made of [emptyCv(), sampleCv("english"), { ...sampleCv("arabic"), layout: "classic" as const, direction: "rtl" as const }]) expect(parseStored("cvDraft", serializeCv(made))).toEqual(JSON.parse(serializeCv(made)));
  });

  it("says when something stored is not in the expected form", () => {
    expect(parseStored("theme", "sepia")).toBeNull();
    expect(parseStored("currency", "XXX")).toBeNull();
    expect(parseStored("favorites", "{not json")).toBeNull();
    expect(parseStored("favorites", '[1,2]')).toBeNull();
    expect(parseStored("boardCode", "<script>")).toBeNull();
  });
});

describe("the file", () => {
  it("brings back everything that was put in", () => {
    expect(items(readDataFile(buildDataFile(ALL), KNOWN))).toEqual(ALL);
    expect(items(readDataFile(`\ufeff${buildDataFile({ theme: "light" })}`, KNOWN))).toEqual({ theme: "light" });
  });

  it("drops unknown keys and unknown tool names, and says how many names", () => {
    const result = readDataFile(file({ favorites: ["merge-pdf", "not-a-tool", "<img src=x>", "merge-pdf"], somethingElse: 1, offline: ["x"] }, { more: true }), KNOWN);
    expect(result).toEqual({ ok: true, values: { favorites: ["merge-pdf"] }, unknownTools: 2 });
  });

  it("keeps 8 recent tools at most", () => {
    const many = Array.from({ length: 30 }, (_, i) => `tool-${i}`);
    expect(items(readDataFile(file({ recents: many }), new Set(many))).recents).toEqual(many.slice(0, MAX_RECENTS));
  });

  it("refuses what is not a file of this page", () => {
    for (const content of ["", "not json", "null", "[]", "42", '"text"', "{}", JSON.stringify({ app: "other", version: 1, items: {} }), file([]), file(null), JSON.stringify({ app: "toolwright", version: "1", items: {} })]) {
      expect(refused(content), content).toMatch(/not made by/);
    }
    expect(refused(file({}))).toMatch(/nothing in this file/);
    expect(refused(file({ favorites: ["not-a-tool"] }))).toMatch(/nothing in this file/);
    expect(refused(JSON.stringify({ app: "toolwright", version: 2, items: { theme: "dark" } }))).toMatch(/newer version/);
  });

  it("refuses the whole file when one item is wrong, without repeating its content", () => {
    const bad: [string, unknown][] = [
      ["theme", "MARKER"],
      ["favorites", "MARKER"],
      ["favorites", Array(1001).fill("merge-pdf")],
      ["recents", [{ MARKER: 1 }]],
      ["currency", "MARKER"],
      ["boardCode", "MARKER; drop"],
      ["invoiceDraft", { schema: "toolwright-invoice-v1", data: { notes: "MARKER" } }],
      ["invoiceDraft", { ...invoice, data: { ...invoice.data, notes: "MARKER".repeat(1000) } }],
      ["invoiceDraft", { ...invoice, data: { ...invoice.data, items: Array(101).fill(invoice.data.items[0]) } }],
      ["cvDraft", { schema: "toolwright-cv-v1", data: { name: "MARKER" } }],
      ["cvDraft", { ...cv, data: { ...cv.data, name: "MARKER".repeat(100) } }],
      ["cvDraft", { ...cv, data: { ...cv.data, sections: [{ kind: "MARKER" }] } }],
    ];
    for (const [id, value] of bad) {
      const message = refused(file({ theme: "dark", [id]: value }));
      expect(message).toMatch(/damaged or was changed/);
      expect(message).not.toContain("MARKER");
    }
  });

  it("is not fooled by keys that mean something to JavaScript", () => {
    const content = `{"app":"toolwright","version":1,"items":{"__proto__":{"theme":"dark"},"constructor":{"x":1},"theme":"light"}}`;
    expect(items(readDataFile(content, KNOWN))).toEqual({ theme: "light" });
    expect(refused(`{"app":"toolwright","version":1,"items":{"__proto__":{"theme":"dark"}}}`)).toMatch(/nothing in this file/);
    expect(({} as { theme?: string }).theme).toBeUndefined();
  });

  it("refuses a very large or very deep file", () => {
    expect(refused(" ".repeat(MAX_FILE_MB * 1024 * 1024 + 1))).toMatch(/larger than 4 MB/);
    expect(refused("[".repeat(200_000) + "]".repeat(200_000))).toMatch(/not made by/);
    expect(refused(file({ theme: JSON.parse("[".repeat(500) + "]".repeat(500)) as unknown }))).toMatch(/damaged/);
  });

  it("has room for the largest invoice and the largest CV that the tools can save", () => {
    const long = "ك".repeat(2000);
    const largest = { ...invoice, data: { ...invoice.data, notes: long, items: Array.from({ length: 100 }, () => ({ id: long, description: long, quantity: long, unitPrice: long, taxRate: long })) } };
    const line = "ك".repeat(CV_LIMITS.line);
    const text = "ك".repeat(CV_LIMITS.text);
    const entries = Array.from({ length: CV_LIMITS.entries }, (_, id) => ({ id, title: line, place: line, from: line, to: line, text }));
    const pairs = Array.from({ length: CV_LIMITS.pairs }, (_, id) => ({ id, name: line, value: line }));
    const full: Cv = { ...emptyCv(), name: line, role: line, sections: emptyCv().sections.map((s) => ("entries" in s ? { ...s, entries } : "pairs" in s ? { ...s, pairs } : "text" in s ? { ...s, text } : { ...s, email: line, phone: line, address: line })) };
    const content = buildDataFile({ ...ALL, invoiceDraft: largest, cvDraft: JSON.parse(serializeCv(full)) as Values["cvDraft"] });
    expect(new TextEncoder().encode(content).length).toBeLessThan(MAX_FILE_MB * 1024 * 1024);
    expect(readDataFile(content, KNOWN).ok).toBe(true);
  });
});

describe("combine", () => {
  const here: Values = { theme: "light", favorites: ["word-counter"], recents: ["a", "b", "c", "d", "e", "f", "g"] };

  it("add joins the lists, keeps what is here first, and fills in what is missing", () => {
    expect(combine(here, { ...ALL, recents: ["x", "a", "y"] }, "add")).toEqual({
      favorites: ["word-counter", "merge-pdf", "json-formatter"],
      recents: ["a", "b", "c", "d", "e", "f", "g", "x"],
      currency: "KWD",
      boardCode: CODE,
      invoiceDraft: invoice,
      cvDraft: cv,
    });
  });

  it("add writes nothing when everything is already here", () => {
    expect(combine(ALL, ALL, "add")).toEqual({});
  });

  it("replace takes what is in the file and leaves the rest alone", () => {
    expect(combine(here, { theme: "dark", favorites: ["merge-pdf"] }, "replace")).toEqual({ theme: "dark", favorites: ["merge-pdf"] });
  });
});
