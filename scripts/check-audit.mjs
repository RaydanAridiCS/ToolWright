#!/usr/bin/env node
/**
 * Runs `pnpm audit --prod --json` and fails on high or critical advisories unless explicitly allowlisted
 * with a written reason and an unexpired review date.
 *
 *   node scripts/check-audit.mjs
 *   pnpm run check:audit
 */
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/**
 * Temporary exceptions for high/critical advisories that have been verified unreachable in Toolwright.
 * Every entry requires:
 *   - id: GitHub Security Advisory ID (e.g. "GHSA-xxxx-xxxx-xxxx")
 *   - package: npm package name
 *   - reason: why it does not apply to Toolwright
 *   - reviewBy: ISO date (YYYY-MM-DD); expired entries fail the check
 *
 * @type {Array<{ id: string; package: string; reason: string; reviewBy: string }>}
 */
export const AUDIT_ALLOWLIST = [];

const BLOCKING_SEVERITIES = new Set(["high", "critical"]);

/**
 * Evaluate a parsed `pnpm audit --prod --json` report.
 * Returns blocking advisories, expired allowlist entries, and non-blocking counts.
 */
export function evaluateAuditReport(report, allowlist = AUDIT_ALLOWLIST, today = new Date().toISOString().slice(0, 10)) {
  const expiredAllowlist = allowlist.filter((entry) => !/^\d{4}-\d{2}-\d{2}$/.test(entry.reviewBy) || entry.reviewBy < today);
  const validAllowlistIds = new Set(allowlist.filter((entry) => !expiredAllowlist.includes(entry)).map((entry) => entry.id));

  const advisories = Object.values(report?.advisories ?? {});
  const blocking = [];
  const ignored = [];
  const nonBlocking = [];

  for (const adv of advisories) {
    const severity = String(adv.severity ?? "").toLowerCase();
    const id = adv.github_advisory_id ?? String(adv.id ?? "");
    if (BLOCKING_SEVERITIES.has(severity)) {
      if (validAllowlistIds.has(id)) ignored.push({ id, package: adv.module_name, severity, title: adv.title });
      else blocking.push({ id, package: adv.module_name, severity, title: adv.title, patched: adv.patched_versions ?? "", url: adv.url ?? "" });
    } else {
      nonBlocking.push({ id, package: adv.module_name, severity, title: adv.title });
    }
  }

  return { ok: blocking.length === 0 && expiredAllowlist.length === 0, blocking, ignored, nonBlocking, expiredAllowlist };
}

function runCli() {
  const res =
    process.platform === "win32"
      ? spawnSync("cmd.exe", ["/d", "/s", "/c", "pnpm audit --prod --json"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 })
      : spawnSync("pnpm", ["audit", "--prod", "--json"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });

  if (!res.stdout || !res.stdout.trim()) {
    console.error("Failed to read JSON output from `pnpm audit --prod --json`.");
    if (res.stderr) console.error(res.stderr.trim());
    process.exit(1);
  }

  let report;
  try {
    report = JSON.parse(res.stdout);
  } catch (err) {
    console.error("Could not parse `pnpm audit --prod --json` output:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  const result = evaluateAuditReport(report);

  if (result.expiredAllowlist.length > 0) {
    console.error("Expired audit allowlist entries (review and remove or update reviewBy):");
    for (const entry of result.expiredAllowlist) {
      console.error(`  - ${entry.id} (${entry.package}), reviewBy: ${entry.reviewBy}`);
    }
  }

  if (result.blocking.length > 0) {
    console.error(`FAIL: ${result.blocking.length} high/critical production advisories found:`);
    for (const adv of result.blocking) {
      console.error(`  - [${adv.severity}] ${adv.package} (${adv.id}): ${adv.title} (patched: ${adv.patched}) ${adv.url}`);
    }
  }

  if (!result.ok) process.exit(1);

  console.log(
    `PASS: 0 blocking (high/critical) production advisories (${result.nonBlocking.length} lower-severity noted, ${result.ignored.length} allowlisted).`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
