#!/usr/bin/env node
/**
 * Copy unmodified libheif-js WASM decoder files and its LICENSE, plus the /heic/ worker,
 * into apps/web/public/heic/. Keeps WebAssembly off pages and keeps LGPL-3.0 libheif-js
 * separate from Toolwright's application bundles.
 */
import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "packages/tools/package.json"));
const pkgDir = dirname(require.resolve("libheif-js/package.json"));
const wasmDir = join(pkgDir, "libheif-wasm");
const target = join(root, "apps/web/public/heic");

mkdirSync(target, { recursive: true });
cpSync(join(wasmDir, "libheif.wasm"), join(target, "libheif.wasm"));
cpSync(join(wasmDir, "libheif.js"), join(target, "libheif.js"));
cpSync(join(wasmDir, "LICENSE"), join(target, "LICENSE"));
cpSync(join(root, "scripts/heic-worker.js"), join(target, "worker.js"));

console.log("HEIC assets copied to apps/web/public/heic");
