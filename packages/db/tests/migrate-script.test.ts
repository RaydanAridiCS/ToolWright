import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error: plain ESM script without type declarations
import { describeFailure, findMigrationsFolder, run } from "../scripts/migrate.mjs";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts");
const withCode = (code: string, extra: object = {}) => Object.assign(new Error(`${code} at secret-host:6543 for user admin`), { code, ...extra });

/** Runs the migrator and collects what it printed. */
async function runWith(options: object) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run({ log: (s: string) => out.push(s), fail: (s: string) => err.push(s), ...options });
  return { code, out, err };
}

describe("runtime migrator", () => {
  it("finds the committed migrations from its place in the repository", () => {
    expect(findMigrationsFolder(scripts)).toBe(join(scripts, "..", "drizzle"));
    expect(findMigrationsFolder(mkdtempSync(join(tmpdir(), "tw-migrate-")))).toBeNull();
  });

  it("fails with exit code 1 when DATABASE_URL is not set", async () => {
    const r = await runWith({ env: {} });
    expect(r.code).toBe(1);
    expect(r.out).toEqual([]);
    expect(r.err[0]).toMatch(/DATABASE_URL is not set/);
  });

  it("fails with exit code 1 when there are no migrations to apply", async () => {
    const r = await runWith({ env: { DATABASE_URL: "postgres://u:p@127.0.0.1:1/x" }, migrationsFolder: null });
    expect(r.code).toBe(1);
    expect(r.err[0]).toMatch(/no migrations folder/);
  });

  it("reports a database nothing listens on as unreachable, without printing the connection string", async () => {
    const url = "postgres://admin:hunter2@127.0.0.1:1/toolwright";
    const r = await runWith({ env: { DATABASE_URL: url } });
    expect(r.code).toBe(1);
    expect(r.out).toEqual([]);
    expect(r.err).toHaveLength(1);
    expect(r.err[0]).toMatch(/cannot be reached \(ECONNREFUSED\)/);
    expect(r.err[0]).not.toMatch(/hunter2|admin|127\.0\.0\.1|toolwright/);
  });

  it("closes the connection and fails cleanly when connecting throws", async () => {
    const r = await runWith({ env: { DATABASE_URL: "postgres://x" }, connect: async () => { throw withCode("28P01"); } });
    expect(r.code).toBe(1);
    expect(r.err[0]).toMatch(/rejected the login \(28P01\)/);
  });

  it("explains each kind of failure in one line that never repeats a connection error's message", () => {
    expect(describeFailure(withCode("28P01"))).toMatch(/rejected the login/);
    expect(describeFailure(withCode("3D000"))).toMatch(/rejected the login/);
    expect(describeFailure(withCode("ENOTFOUND"))).toMatch(/cannot be reached/);
    expect(describeFailure(withCode("08006"))).toMatch(/cannot be reached/);
    expect(describeFailure(new Error("Failed query", { cause: withCode("CONNECT_TIMEOUT") }))).toMatch(/cannot be reached/);
    for (const code of ["28P01", "ENOTFOUND", "08006"]) expect(describeFailure(withCode(code))).not.toMatch(/secret-host|admin/);
  });

  it("shows the SQL error of a migration Postgres rejected, and nothing for errors it does not know", () => {
    const sqlError = Object.assign(new Error('type "request_status" already exists'), { code: "42710", severity: "ERROR" });
    expect(describeFailure(new Error("Failed query", { cause: sqlError }))).toBe('failed: a migration was rejected (42710): type "request_status" already exists');
    expect(describeFailure(new Error("postgres://u:hunter2@h/db broke"))).not.toMatch(/hunter2/);
    for (const odd of [null, undefined, "text", 42]) expect(describeFailure(odd)).toMatch(/^failed: unexpected error/);
  });
});
