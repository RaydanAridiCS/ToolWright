#!/usr/bin/env node
/**
 * Size budgets for the JavaScript a visitor downloads. Run it after `pnpm run build`:
 *
 *   node scripts/check-bundle-size.mjs            fails when a budget is exceeded
 *   node scripts/check-bundle-size.mjs --report   also lists every tool page
 *
 * Two numbers are checked, both as gzip bytes (what travels over the network):
 *
 *   shared     the JavaScript every page loads: the chunks that appear in the first load of every route.
 *   tool page  what one tool page loads before the tool is usable: the chunks of the `/tools/[slug]` route plus the
 *              chunks of that tool's own code. A library a tool loads later, on demand or in a worker, is not counted.
 *
 * Next.js does not print per-tool sizes, so the tool's chunks are read from the build output: the loader table in the
 * client bundle maps each tool to the chunk files it needs. That output is not a public format. If a Next.js or
 * Turbopack upgrade changes it, this script says so and fails, rather than passing on numbers it could not read.
 *
 * A budget is a guard, not a target. Each is set a little above the value measured on the date below. Raise one only
 * when the growth is real and wanted, in the same commit that says why. Do not split code only to get under a budget.
 * The numbers were measured on Windows; the first run on the CI image may show a small difference (see docs/testing.md).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";

const KB = 1024;

/**
 * gzip bytes. Measured 2026-12-17 with 175 tools (shared 167.2 KB; the largest ordinary tool page 372.4 KB) and set a
 * little above. The catalogue (every tool's name, icon and page copy) is not in the shared part: search loads it when it
 * is opened. The image tools still load it with their own code, for the order of their "Continue with" buttons, so the
 * tool page budget is set by them.
 */
export const BUDGETS = {
  shared: 177 * KB,
  toolPage: 378 * KB,
};

/**
 * A library whose code is part of a tool's first load. A tool that loads it may use this budget instead of the default.
 * `marker` is a string that appears in the library's code and survives minification; an entry that no tool matches is an
 * error, so the list cannot go stale. Heavy libraries that a tool loads later, on demand, do not belong here.
 */
export const ALLOW_LIBRARIES = [
  {
    name: "pdf-lib",
    marker: "Trying to parse invalid object",
    budget: 596 * KB,
    reason: "pdf-lib (about 160 KB gzip) reads and writes the PDF the tool is given, so it is part of every PDF tool's first screen. Measured 534 to 579 KB for 49 tools.",
  },
];

/** A single tool that needs more than the default, with the reason. Keep this list short. */
export const ALLOW_TOOLS = {
  "sql-formatter": { budget: 416 * KB, reason: "The sql-formatter library (about 75 KB gzip, all SQL dialects) formats the text on the first screen." },
};

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = join(root, "apps", "web", ".next");

/** "static/chunks/x.js" whatever the separator or prefix the build wrote. */
export const normalizeChunk = (path) => path.replaceAll("\\", "/").replace(/^(\.\/)?(\.next\/)?/, "");

/** The loader table in the client bundle: `"compress-pdf":()=>s.A(534252)` becomes slug -> module id. */
export function parseToolLoaders(js) {
  const loaders = new Map();
  for (const match of js.matchAll(/"([a-z0-9-]+)":\(\)=>\w+\.A\((\d+)\)/g)) loaders.set(match[1], match[2]);
  return loaders;
}

/** The chunk files one loader module names: `,534252,s=>{s.v(t=>Promise.all(["static/chunks/a.js", ...].map(...` */
export function chunksOfLoader(js, id) {
  const at = js.indexOf(`,${id},`);
  if (at === -1) return null;
  const match = /^,\d+,\w+=>\{\w+\.v\(\w+=>Promise\.all\(\[([^\]]*)\]/.exec(js.slice(at, at + 4000));
  if (!match) return null;
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => normalizeChunk(m[1]));
}

/** Chunks that are in the first load of every route. */
export function sharedChunks(routes) {
  const sets = routes.map((r) => new Set(r.firstLoadChunkPaths.map(normalizeChunk)));
  if (sets.length === 0) return new Set();
  return new Set([...sets[0]].filter((chunk) => sets.every((s) => s.has(chunk))));
}

const sum = (chunks, sizeOf) => [...chunks].reduce((n, chunk) => n + sizeOf(chunk), 0);

/**
 * Sizes and verdicts. `routes` is Next's route-bundle-stats, `toolChunks` maps each tool slug to its own chunks,
 * `sizeOf` gives a chunk's gzip bytes and `chunkHas(chunk, marker)` says whether a chunk's code contains a string.
 */
export function evaluate({ routes, toolChunks, sizeOf, chunkHas, budgets = BUDGETS, allowLibraries = ALLOW_LIBRARIES, allowTools = ALLOW_TOOLS }) {
  const failures = [];
  const shared = sharedChunks(routes);
  const sharedBytes = sum(shared, sizeOf);
  if (sharedBytes > budgets.shared) failures.push(`Shared JavaScript is ${sharedBytes} bytes gzip, over the budget of ${budgets.shared}.`);

  const toolRoute = routes.find((r) => r.route === "/tools/[slug]");
  if (!toolRoute) throw new Error("The /tools/[slug] route is missing from the build's route-bundle-stats.json.");
  const base = new Set(toolRoute.firstLoadChunkPaths.map(normalizeChunk));

  const matchedLibraries = new Set();
  const tools = [];
  for (const [slug, chunks] of toolChunks) {
    const loaded = new Set([...base, ...chunks]);
    const bytes = sum(loaded, sizeOf);
    const libraries = allowLibraries.filter((lib) => [...loaded].some((chunk) => chunkHas(chunk, lib.marker)));
    for (const lib of libraries) matchedLibraries.add(lib.name);
    const own = allowTools[slug];
    const budget = own ? own.budget : libraries.length > 0 ? Math.max(...libraries.map((l) => l.budget)) : budgets.toolPage;
    const why = own ? own.reason : libraries.map((l) => l.name).join(", ");
    tools.push({ slug, bytes, budget, why });
    if (bytes > budget) {
      failures.push(`${slug} loads ${bytes} bytes gzip before it is usable, over its budget of ${budget}.${why ? "" : " If a heavy library is the reason, add it to ALLOW_LIBRARIES or ALLOW_TOOLS with a reason."}`);
    }
  }
  for (const lib of allowLibraries) if (!matchedLibraries.has(lib.name)) failures.push(`ALLOW_LIBRARIES lists ${lib.name}, but no tool loads it any more. Remove the entry, or fix its marker.`);
  for (const slug of Object.keys(allowTools)) if (!toolChunks.has(slug)) failures.push(`ALLOW_TOOLS lists ${slug}, which is not a tool in this build.`);
  return { shared: sharedBytes, routeBase: sum(base, sizeOf), tools: tools.sort((a, b) => b.bytes - a.bytes), failures };
}

/** Reads the build and returns what `evaluate` needs. Throws a plain message when the build output is not as expected. */
export function readBuild(dir = buildDir) {
  const statsPath = join(dir, "diagnostics", "route-bundle-stats.json");
  if (!existsSync(statsPath)) throw new Error(`No ${statsPath}. Run \`pnpm run build\` first.`);
  const routes = JSON.parse(readFileSync(statsPath, "utf8"));
  const chunkDir = join(dir, "static", "chunks");
  const files = readdirSync(chunkDir).filter((f) => f.endsWith(".js"));
  const bundle = files.find((f) => readFileSync(join(chunkDir, f), "utf8").includes('"json-formatter":()=>'));
  if (!bundle) throw new Error("Could not find the tool loader table in the client bundle. The Next.js output format may have changed: update scripts/check-bundle-size.mjs.");
  const js = readFileSync(join(chunkDir, bundle), "utf8");
  const loaders = parseToolLoaders(js);
  const toolChunks = new Map();
  for (const [slug, id] of loaders) {
    const chunks = chunksOfLoader(js, id);
    if (!chunks) throw new Error(`Could not read the chunks of the ${slug} loader (module ${id}). The Next.js output format may have changed: update scripts/check-bundle-size.mjs.`);
    toolChunks.set(slug, chunks);
  }
  const sizes = new Map();
  const texts = new Map();
  const text = (chunk) => {
    if (!texts.has(chunk)) {
      const path = join(dir, chunk);
      if (!existsSync(path)) throw new Error(`The build names ${chunk}, which is not on disk.`);
      texts.set(chunk, readFileSync(path));
    }
    return texts.get(chunk);
  };
  const sizeOf = (chunk) => {
    if (!sizes.has(chunk)) sizes.set(chunk, gzipSync(text(chunk), { level: 9 }).length);
    return sizes.get(chunk);
  };
  const chunkHas = (chunk, marker) => text(chunk).includes(marker);
  return { routes, toolChunks, sizeOf, chunkHas, toolCount: loaders.size };
}

const kb = (bytes) => `${(bytes / KB).toFixed(1)} KB`;

function main() {
  const report = process.argv.includes("--report");
  const build = readBuild();
  if (build.toolCount < 100) throw new Error(`Only ${build.toolCount} tool loaders were found; expected well over 100. The Next.js output format may have changed.`);
  const result = evaluate(build);
  console.log(`Shared by every page: ${kb(result.shared)} gzip (budget ${kb(BUDGETS.shared)})`);
  console.log(`Tool page route:      ${kb(result.routeBase)} gzip before a tool's own code`);
  const own = result.tools.filter((t) => t.why).length;
  console.log(`Tool pages checked:   ${result.tools.length} (default budget ${kb(BUDGETS.toolPage)}; ${own} use a budget for a heavy library)`);
  const shown = report ? result.tools : result.tools.slice(0, 10);
  console.log(report ? "\nEvery tool page, largest first:" : "\nLargest tool pages:");
  for (const t of shown) console.log(`  ${t.slug.padEnd(34)} ${kb(t.bytes).padStart(10)}  budget ${kb(t.budget)}${t.why ? `  (${t.why.split(" (")[0].slice(0, 40)})` : ""}`);
  if (result.failures.length > 0) {
    console.error("\nBudget check failed:");
    for (const f of result.failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log("\nAll budgets met.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
