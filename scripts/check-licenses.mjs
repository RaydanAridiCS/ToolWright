#!/usr/bin/env node
/**
 * Checks licenses of installed production dependencies against an MIT-compatible allow list,
 * with explicit, documented exceptions for pre-existing dependencies.
 *
 *   node scripts/check-licenses.mjs
 *   pnpm run check:licenses
 */
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const ALLOWED_LICENSES = new Set([
  "MIT",
  "ISC",
  "BSD",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "0BSD",
  "CC0-1.0",
  "Unlicense",
  "BlueOak-1.0.0",
  "Python-2.0",
  "Zlib",
  "CC-BY-4.0",
  "OFL-1.1",
  "SIL OPEN FONT LICENSE",
]);

/**
 * Pre-existing production dependencies whose license field needs an explicit recorded exception.
 * Adding a new dependency outside ALLOWED_LICENSES requires owner approval (see AGENTS.md).
 */
export const LICENSE_EXCEPTIONS = [
  {
    match: (name) => name === "khroma",
    licenses: new Set(["Unknown"]),
    reason: "Transitive dependency of mermaid; omits the package.json license field but ships an MIT LICENSE file.",
  },
  {
    match: (name) => name === "elkjs",
    licenses: new Set(["EPL-2.0"]),
    reason: "Transitive dependency of mermaid (weak copyleft, dynamically loaded with the Mermaid Editor tool).",
  },
  {
    match: (name) => name.startsWith("@img/sharp"),
    licenses: new Set(["Apache-2.0 AND LGPL-3.0-or-later", "LGPL-3.0-or-later"]),
    reason: "Optional prebuilt server-side native sharp/libvips binaries pulled by Next.js; never bundled into browser JS.",
  },
  {
    match: (name) => name === "libheif-js",
    licenses: new Set(["LGPL-3.0"]),
    reason:
      "Owner-approved exception for HEIC to JPG: unmodified libheif.wasm, libheif.js and LICENSE are served separately under /heic/, loaded only by a worker on that path, never bundled into application code.",
  },
];

/**
 * Evaluate a simple SPDX expression (handles parenthesized OR and AND clauses).
 * For `A OR B`, allowed if any branch is allowed; for `A AND B`, allowed only if every branch is allowed.
 */
export function isLicenseAllowed(expr, allowed = ALLOWED_LICENSES) {
  const clean = expr.trim().replace(/^\((.+)\)$/, "$1").trim();
  if (allowed.has(clean)) return true;

  if (/\s+OR\s+/.test(clean)) {
    return clean.split(/\s+OR\s+/).some((part) => isLicenseAllowed(part, allowed));
  }
  if (/\s+AND\s+/.test(clean)) {
    return clean.split(/\s+AND\s+/).every((part) => isLicenseAllowed(part, allowed));
  }
  return false;
}

/**
 * Evaluate the JSON output of `pnpm licenses list --prod --json`.
 */
export function evaluateLicenses(licenseMap, allowed = ALLOWED_LICENSES, exceptions = LICENSE_EXCEPTIONS) {
  const failures = [];
  const usedExceptions = [];
  let checked = 0;

  for (const [license, packages] of Object.entries(licenseMap)) {
    for (const pkg of packages) {
      checked++;
      if (isLicenseAllowed(license, allowed)) continue;
      const exception = exceptions.find((ex) => ex.match(pkg.name) && ex.licenses.has(license));
      if (exception) {
        usedExceptions.push({ name: pkg.name, license, reason: exception.reason });
      } else {
        failures.push({ name: pkg.name, versions: pkg.versions ?? [], license });
      }
    }
  }

  return { ok: failures.length === 0, checked, failures, usedExceptions };
}

function runCli() {
  const res =
    process.platform === "win32"
      ? spawnSync("cmd.exe", ["/d", "/s", "/c", "pnpm licenses list --prod --json"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 })
      : spawnSync("pnpm", ["licenses", "list", "--prod", "--json"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });

  if (res.status !== 0 || !res.stdout.trim()) {
    console.error("Failed to run `pnpm licenses list --prod --json`.");
    if (res.stderr) console.error(res.stderr.trim());
    process.exit(1);
  }

  const licenseMap = JSON.parse(res.stdout);
  const result = evaluateLicenses(licenseMap);

  if (!result.ok) {
    console.error(`FAIL: ${result.failures.length} production package(s) outside the license allow list:`);
    for (const f of result.failures) {
      console.error(`  - ${f.name}@${f.versions.join(",")} (${f.license})`);
    }
    process.exit(1);
  }

  console.log(`PASS: ${result.checked} production package(s) checked (${result.usedExceptions.length} recorded exception(s)).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
