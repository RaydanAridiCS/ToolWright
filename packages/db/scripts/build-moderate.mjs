#!/usr/bin/env node
/**
 * Bundles the moderation command (scripts/moderate.ts and the service and repository code it uses, with drizzle-orm,
 * postgres and zod) into one plain JavaScript file that runs with `node` alone. The container image has no pnpm and
 * no TypeScript, so the Dockerfile runs this and copies the result to /app/migrator/moderate.mjs.
 *
 *   node packages/db/scripts/build-moderate.mjs [outfile]     default: packages/db/dist/moderate.mjs
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));

export async function buildModerate(outfile = join(here, "..", "dist", "moderate.mjs")) {
  await build({
    entryPoints: [join(here, "moderate.ts")],
    outfile,
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
    minify: true,
    logLevel: "warning",
    // Bundled CommonJS code calls require() for Node's own modules; give the ES module a require that can.
    banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
  });
  return outfile;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const out = await buildModerate(process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(`built ${out}`);
}
