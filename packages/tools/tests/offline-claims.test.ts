// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { offlineSupport, tools } from "../src";

/**
 * A tool page says "Works offline once opened" unless `src/offline.ts` says otherwise. That sentence is only true when
 * opening the page loads everything the tool needs. This test follows each tool's imports and looks for code that loads
 * a script, a worker or a file later, when the tool is used, and compares the result with that list.
 */

const ROOT = join(import.meta.dirname, "..", "..", "..");
const TOOLS = join(ROOT, "packages/tools/src/tools");
const IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/g;
/** Its worker is only for long texts, and without it the page does the work itself (`text-work.test.tsx`). */
const HAS_A_WAY_WITHOUT = ["packages/tools/src/shared/text-work-client.ts"];
const LATER = /(?<!typeof )\bimport\(\s*["']|new Worker\(|fetch\(\s*(?:path|["'`]\/)/;

function resolveImport(from: string, spec: string): string | null {
  let base: string | null = null;
  if (spec.startsWith(".")) base = join(dirname(from), spec);
  else if (spec.startsWith("@toolwright/core/")) base = join(ROOT, "packages/core/src", spec.slice("@toolwright/core/".length));
  else if (spec === "@toolwright/core") base = join(ROOT, "packages/core/src/index");
  else if (spec === "@toolwright/ui") base = join(ROOT, "packages/ui/src/index");
  else if (spec.startsWith("@toolwright/ui/")) base = join(ROOT, "packages/ui/src", spec.slice("@toolwright/ui/".length));
  if (!base) return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  return null;
}

/** Comments and strings with sample code must not count, so whole comment lines are dropped. */
const read = (file: string) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const cache = new Map<string, { later: boolean; imports: string[] }>();
function inspect(file: string) {
  let found = cache.get(file);
  if (!found) {
    const src = read(file);
    found = { later: LATER.test(src), imports: [...src.matchAll(IMPORT)].flatMap((m) => resolveImport(file, m[1]!) ?? []) };
    cache.set(file, found);
  }
  return found;
}

/** The files in a tool's own code that load something later. */
function loadsLater(slug: string): string[] {
  const seen = new Set<string>();
  const queue = [join(TOOLS, slug, "Tool.tsx")];
  const hits: string[] = [];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const { later, imports } = inspect(file);
    const name = relative(ROOT, file).replaceAll("\\", "/");
    if (later && !HAS_A_WAY_WITHOUT.includes(name)) hits.push(name);
    queue.push(...imports);
  }
  return hits.sort();
}

describe("what the tool pages say about working offline", () => {
  it("reads every tool folder", () => {
    expect(readdirSync(TOOLS).length).toBe(tools.length);
  });

  it("finds the loads it is meant to find", () => {
    expect(loadsLater("image-to-text")).toContain("packages/tools/src/shared/ocr-client.ts");
    expect(loadsLater("heic-to-jpg")).toContain("packages/tools/src/shared/heic-decode.ts");
    expect(loadsLater("word-counter")).toEqual([]);
  });

  it("marks exactly the tools that load something on first use", () => {
    const expected = tools.filter((t) => loadsLater(t.slug).length > 0).map((t) => t.slug);
    const marked = tools.filter((t) => offlineSupport(t.slug) === "after-first-use").map((t) => t.slug);
    expect(marked.sort()).toEqual(expected.sort());
  });

  it("does not promise that browser voices work offline", () => {
    expect(offlineSupport("text-to-speech")).toBe("local-voices");
  });
});
