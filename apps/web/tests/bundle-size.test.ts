import { describe, expect, it } from "vitest";
// @ts-expect-error: plain ESM script without type declarations
import { ALLOW_LIBRARIES, ALLOW_TOOLS, BUDGETS, chunksOfLoader, evaluate, normalizeChunk, parseToolLoaders, sharedChunks } from "../../../scripts/check-bundle-size.mjs";

/** A made-up piece of client bundle in the shape Turbopack writes: a loader table, then the loader modules. */
const BUNDLE = `x=1;let t={"json-formatter":()=>s.A(111),"compress-pdf":()=>s.A(222),"word-counter":()=>s.A(333)};,111,s=>{s.v(t=>Promise.all(["static/chunks/own-json.js"].map(t=>s.l(t))).then(()=>t(9)))},222,s=>{s.v(t=>Promise.all(["static/chunks/pdf-lib.js","static/chunks/own-pdf.js","static/chunks/common.js"].map(t=>s.l(t))).then(()=>t(8)))},333,s=>{s.v(t=>Promise.all(["static/chunks/own-words.js"].map(t=>s.l(t))).then(()=>t(7)))},999`;

const routes = [
  { route: "/", firstLoadChunkPaths: [".next\\static\\chunks\\app.js", ".next\\static\\chunks\\common.js", ".next\\static\\chunks\\home.js"] },
  { route: "/tools/[slug]", firstLoadChunkPaths: [".next\\static\\chunks\\app.js", ".next\\static\\chunks\\common.js", ".next\\static\\chunks\\tool-route.js"] },
  { route: "/requests", firstLoadChunkPaths: [".next\\static\\chunks\\app.js", ".next\\static\\chunks\\common.js"] },
];

const SIZES: Record<string, number> = {
  "static/chunks/app.js": 100,
  "static/chunks/common.js": 50,
  "static/chunks/home.js": 999,
  "static/chunks/tool-route.js": 40,
  "static/chunks/own-json.js": 10,
  "static/chunks/own-words.js": 10,
  "static/chunks/own-pdf.js": 20,
  "static/chunks/pdf-lib.js": 160,
};
const sizeOf = (chunk: string) => SIZES[chunk] ?? Number.NaN;
const chunkHas = (chunk: string, marker: string) => chunk === "static/chunks/pdf-lib.js" && marker === "pdf-lib marker";

const toolChunks = new Map([
  ["json-formatter", ["static/chunks/own-json.js"]],
  ["compress-pdf", ["static/chunks/pdf-lib.js", "static/chunks/own-pdf.js", "static/chunks/common.js"]],
  ["word-counter", ["static/chunks/own-words.js"]],
]);

const run = (overrides: Record<string, unknown> = {}) =>
  evaluate({
    routes,
    toolChunks,
    sizeOf,
    chunkHas,
    budgets: { shared: 160, toolPage: 220 },
    allowLibraries: [{ name: "pdf-lib", marker: "pdf-lib marker", budget: 420, reason: "the PDF library" }],
    allowTools: {},
    ...overrides,
  });

describe("reading the build output", () => {
  it("turns Windows and Linux chunk paths into the same name", () => {
    expect(normalizeChunk(".next\\static\\chunks\\a.js")).toBe("static/chunks/a.js");
    expect(normalizeChunk(".next/static/chunks/a.js")).toBe("static/chunks/a.js");
    expect(normalizeChunk("static/chunks/a.js")).toBe("static/chunks/a.js");
  });

  it("finds the tool loader table and each loader's chunks", () => {
    const loaders = parseToolLoaders(BUNDLE);
    expect([...loaders]).toEqual([["json-formatter", "111"], ["compress-pdf", "222"], ["word-counter", "333"]]);
    expect(chunksOfLoader(BUNDLE, "222")).toEqual(["static/chunks/pdf-lib.js", "static/chunks/own-pdf.js", "static/chunks/common.js"]);
    expect(chunksOfLoader(BUNDLE, "111")).toEqual(["static/chunks/own-json.js"]);
  });

  it("says so, instead of guessing, when a loader is missing or in a different shape", () => {
    expect(chunksOfLoader(BUNDLE, "404")).toBeNull();
    expect(chunksOfLoader(",555,s=>{somethingElse()},", "555")).toBeNull();
    expect(parseToolLoaders("nothing here").size).toBe(0);
  });

  it("shared JavaScript is what every route loads", () => {
    expect([...sharedChunks(routes)].sort()).toEqual(["static/chunks/app.js", "static/chunks/common.js"]);
    expect(sharedChunks([]).size).toBe(0);
  });
});

describe("the budgets", () => {
  it("passes when every number is inside its budget, counting a chunk once even if two lists name it", () => {
    const result = run();
    expect(result.failures).toEqual([]);
    expect(result.shared).toBe(150);
    // The tool route (app, common, tool-route = 190) plus the tool's own code; common.js is not counted twice.
    expect(result.routeBase).toBe(190);
    const byName = Object.fromEntries(result.tools.map((t: { slug: string; bytes: number }) => [t.slug, t.bytes]));
    expect(byName).toEqual({ "json-formatter": 200, "word-counter": 200, "compress-pdf": 370 });
  });

  it("fails when the shared JavaScript grows past its budget", () => {
    expect(run({ budgets: { shared: 149, toolPage: 220 } }).failures).toEqual([expect.stringContaining("Shared JavaScript is 150 bytes gzip, over the budget of 149")]);
  });

  it("fails when an ordinary tool page grows past the default budget, and says what to do", () => {
    const grown = new Map(toolChunks);
    grown.set("word-counter", ["static/chunks/own-words.js", "static/chunks/pdf-lib.js"]);
    const result = run({ toolChunks: grown, allowLibraries: [] });
    expect(result.failures).toHaveLength(2);
    expect(result.failures.join("\n")).toContain("word-counter loads 360 bytes gzip");
    expect(result.failures.join("\n")).toContain("ALLOW_LIBRARIES or ALLOW_TOOLS");
  });

  it("lets a tool that loads a listed library use that library's budget, and no other tool", () => {
    expect(run().failures).toEqual([]);
    const tight = run({ allowLibraries: [{ name: "pdf-lib", marker: "pdf-lib marker", budget: 369, reason: "x" }] });
    expect(tight.failures).toEqual([expect.stringContaining("compress-pdf loads 370 bytes gzip before it is usable, over its budget of 369")]);
  });

  it("lets a single listed tool use its own budget", () => {
    expect(run({ budgets: { shared: 160, toolPage: 150 }, allowTools: { "json-formatter": { budget: 200, reason: "x" }, "word-counter": { budget: 200, reason: "x" } }, allowLibraries: [{ name: "pdf-lib", marker: "pdf-lib marker", budget: 400, reason: "x" }] }).failures).toEqual([]);
  });

  it("fails on a list entry that no longer matches anything, so the lists cannot go stale", () => {
    expect(run({ allowLibraries: [{ name: "gone-lib", marker: "no such text", budget: 999, reason: "x" }] }).failures.join("\n")).toContain("gone-lib, but no tool loads it any more");
    expect(run({ allowTools: { "deleted-tool": { budget: 999, reason: "x" } } }).failures).toEqual([expect.stringContaining("deleted-tool, which is not a tool in this build")]);
  });

  it("refuses to run without the tool page route", () => {
    expect(() => run({ routes: routes.filter((r) => r.route !== "/tools/[slug]") })).toThrow(/\/tools\/\[slug\]/);
  });
});

describe("the committed budgets", () => {
  it("are real numbers, and every allowance carries a reason", () => {
    expect(BUDGETS.shared).toBeGreaterThan(100 * 1024);
    expect(BUDGETS.toolPage).toBeGreaterThan(BUDGETS.shared);
    for (const lib of ALLOW_LIBRARIES) {
      expect(lib.reason.length, lib.name).toBeGreaterThan(30);
      expect(lib.marker.length, lib.name).toBeGreaterThan(10);
      expect(lib.budget, lib.name).toBeGreaterThan(BUDGETS.toolPage);
    }
    for (const [slug, entry] of Object.entries(ALLOW_TOOLS) as [string, { budget: number; reason: string }][]) {
      expect(entry.reason.length, slug).toBeGreaterThan(30);
      expect(entry.budget, slug).toBeGreaterThan(BUDGETS.toolPage);
    }
  });
});
