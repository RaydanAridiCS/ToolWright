#!/usr/bin/env node
/** Serve OCR's worker, WebAssembly engines and language data locally. No runtime CDN requests. */
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "packages/tools/package.json"));
const tesseract = dirname(require.resolve("tesseract.js/package.json"));
const engineRequire = createRequire(join(tesseract, "package.json"));
const core = dirname(engineRequire.resolve("tesseract.js-core/package.json"));
const target = join(root, "apps/web/public/ocr");
mkdirSync(join(target, "core"), { recursive: true });
mkdirSync(join(target, "lang"), { recursive: true });
cpSync(join(tesseract, "dist/worker.min.js"), join(target, "worker.min.js"));
for (const name of readdirSync(core)) {
  if (/^tesseract-core.*\.(wasm|js)$/.test(name)) cpSync(join(core, name), join(target, "core", name));
}
for (const language of ["eng", "ara"]) {
  const data = dirname(require.resolve(`@tesseract.js-data/${language}/package.json`));
  cpSync(join(data, "4.0.0_best_int", `${language}.traineddata.gz`), join(target, "lang", `${language}.traineddata.gz`));
}
// Retain notices alongside the redistributed runtime files.
for (const [source, name] of [[tesseract, "tesseract"], [core, "core"]]) {
  const license = readdirSync(source).find((file) => /^license(?:\.|$)/i.test(file));
  if (license) cpSync(join(source, license), join(target, `${name}-LICENSE`));
}
console.log("OCR assets copied to apps/web/public/ocr");
