import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateAuditReport } from "../../../scripts/check-audit.mjs";
import { evaluateLicenses, isLicenseAllowed } from "../../../scripts/check-licenses.mjs";

describe("supply chain checks", () => {
  it("fails on high or critical advisories and passes when only moderate/low remain", () => {
    const clean = evaluateAuditReport({
      advisories: {
        "1": { github_advisory_id: "GHSA-0001-0001-0001", module_name: "css-what", severity: "moderate", title: "Moderate issue" },
      },
    });
    expect(clean.ok).toBe(true);
    expect(clean.blocking).toEqual([]);
    expect(clean.nonBlocking).toHaveLength(1);

    const high = evaluateAuditReport({
      advisories: {
        "2": { github_advisory_id: "GHSA-high-test-0001", module_name: "evil-pkg", severity: "high", title: "Known high advisory", patched_versions: ">=2.0.0" },
      },
    });
    expect(high.ok).toBe(false);
    expect(high.blocking).toHaveLength(1);
    expect(high.blocking[0]?.id).toBe("GHSA-high-test-0001");
  });

  it("honors unexpired audit allowlist entries and fails once expired", () => {
    const report = {
      advisories: {
        "1": { github_advisory_id: "GHSA-test-allow-0001", module_name: "some-pkg", severity: "high", title: "Unreachable issue" },
      },
    };
    const allowlist = [{ id: "GHSA-test-allow-0001", package: "some-pkg", reason: "Not called", reviewBy: "2027-01-01" }];
    expect(evaluateAuditReport(report, allowlist, "2026-12-11").ok).toBe(true);
    expect(evaluateAuditReport(report, allowlist, "2027-02-01").ok).toBe(false);
  });

  it("allows permissive and dual-permissive licenses and rejects unknown or copyleft packages", () => {
    expect(isLicenseAllowed("MIT")).toBe(true);
    expect(isLicenseAllowed("(MPL-2.0 OR Apache-2.0)")).toBe(true);
    expect(isLicenseAllowed("(MIT AND Zlib)")).toBe(true);
    expect(isLicenseAllowed("GPL-3.0-only")).toBe(false);
    expect(isLicenseAllowed("(MIT AND GPL-3.0-only)")).toBe(false);

    const ok = evaluateLicenses({
      MIT: [{ name: "foo", versions: ["1.0.0"] }],
      "EPL-2.0": [{ name: "elkjs", versions: ["0.9.3"] }],
    });
    expect(ok.ok).toBe(true);
    expect(ok.usedExceptions).toHaveLength(1);

    const bad = evaluateLicenses({
      "AGPL-3.0-only": [{ name: "bad-pkg", versions: ["1.0.0"] }],
    });
    expect(bad.ok).toBe(false);
    expect(bad.failures).toEqual([{ name: "bad-pkg", versions: ["1.0.0"], license: "AGPL-3.0-only" }]);
  });

  it("pins every GitHub Actions uses reference by full 40-character commit SHA and sets permissions", () => {
    const dir = path.resolve(import.meta.dirname, "../../../.github/workflows");
    const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const file of files) {
      const text = readFileSync(path.join(dir, file), "utf8");
      expect(text, `${file} missing permissions`).toMatch(/^permissions:/m);
      const uses = [...text.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)].map((m) => m[1] as string);
      expect(uses.length, `${file} has uses`).toBeGreaterThan(0);
      for (const ref of uses) {
        expect(ref, `${file} unpinned action: ${ref}`).toMatch(/^[^@]+@[0-9a-f]{40}$/);
      }
    }
  });
});
