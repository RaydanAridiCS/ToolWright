import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DrizzleToolRequestRepository, RequestService } from "../src";
import { parseSince, printable, runModeration } from "../src/moderation";
import * as schema from "../src/schema";
// @ts-expect-error: plain ESM script without type declarations
import { buildModerate } from "../scripts/build-moderate.mjs";

const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), "..", "drizzle");
const HASH = (c: string) => c.repeat(64);
const UNKNOWN = "00000000-0000-4000-8000-000000000000";
const NOW = new Date("2026-12-14T12:00:00Z");

let pg: PGlite;
let service: RequestService;
let repo: DrizzleToolRequestRepository;

beforeAll(async () => {
  pg = new PGlite();
  await migrate(drizzle(pg, { schema }), { migrationsFolder });
  repo = new DrizzleToolRequestRepository(drizzle(pg, { schema }));
  service = new RequestService(repo);
});
afterAll(async () => pg.close());
beforeEach(async () => pg.exec("truncate table tool_request_votes, tool_requests cascade"));

/** Runs the command against the PGlite database and collects what it printed. */
async function cli(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  let opened = 0;
  const code = await runModeration(argv, {
    env: { DATABASE_URL: "postgres://test" },
    openService: () => {
      opened++;
      return service;
    },
    log: (s) => out.push(s),
    fail: (s) => err.push(s),
    now: () => NOW,
  });
  return { code, out: out.join("\n"), err: err.join("\n"), opened };
}

async function idea(title: string, voters: string[] = [], description = "") {
  const created = await repo.create({ title, description, creatorHash: HASH("a") });
  for (const v of voters) await repo.vote(created.id, HASH(v));
  return created.id;
}

const count = async (table: "tool_requests" | "tool_request_votes") => (await pg.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]?.n;

describe("moderation command: usage", () => {
  it("prints help, and exits 2 without a command or with an unknown one, without opening the database", async () => {
    const help = await cli("help");
    expect(help).toMatchObject({ code: 0, opened: 0 });
    expect(help.out).toMatch(/dry run unless you add --yes/);
    expect(await cli()).toMatchObject({ code: 2, opened: 0 });
    const unknown = await cli("drop-everything");
    expect(unknown).toMatchObject({ code: 2, opened: 0 });
    expect(unknown.err).toMatch(/Unknown command "drop-everything"/);
  });

  it("fails with exit code 1 when DATABASE_URL is not set", async () => {
    const err: string[] = [];
    let opened = false;
    const code = await runModeration(["list"], { env: {}, openService: () => ((opened = true), service), log: () => undefined, fail: (s) => err.push(s) });
    expect(code).toBe(1);
    expect(opened).toBe(false);
    expect(err[0]).toMatch(/DATABASE_URL is not set/);
  });

  it("refuses unknown options, missing arguments and duplicate flags with exit code 2", async () => {
    const id = await idea("Some idea");
    expect((await cli("list", "--force")).err).toMatch(/Unknown option --force/);
    expect((await cli("list", "--force")).code).toBe(2);
    expect((await cli("remove")).code).toBe(2);
    expect((await cli("remove", id, "extra")).code).toBe(2);
    expect((await cli("remove", id, "--yes", "--yes")).err).toMatch(/given twice/);
    expect((await cli("remove", id, "--yes=1")).err).toMatch(/takes no value/);
    expect((await cli("list", "--status")).err).toMatch(/--status needs a value/);
    expect((await cli("list", "--limit", "ten")).code).toBe(2);
    expect((await cli("set-status", id, "done")).err).toMatch(/one of: open, planned, building, shipped, declined/);
    expect(await count("tool_requests")).toBe(1);
  });

  it("turns database failures into one line without the error's own message", async () => {
    const err: string[] = [];
    const failing = (code: string) =>
      runModeration(["list"], {
        env: { DATABASE_URL: "postgres://admin:hunter2@db.internal:5432/toolwright" },
        openService: () => {
          throw Object.assign(new Error("connect to db.internal:5432 as admin failed"), { code });
        },
        log: () => undefined,
        fail: (s) => err.push(s),
      });
    expect(await failing("ECONNREFUSED")).toBe(1);
    expect(await failing("28P01")).toBe(1);
    expect(await failing("42P01")).toBe(1);
    expect(await failing("XX000")).toBe(1);
    expect(err[0]).toMatch(/cannot be reached/);
    expect(err[1]).toMatch(/rejected the login/);
    expect(err[2]).toMatch(/tables are missing/);
    expect(err[3]).toMatch(/unexpected database error/);
    for (const line of err) expect(line).not.toMatch(/hunter2|admin|db\.internal|5432/);
  });
});

describe("moderation command: list", () => {
  it("lists newest first with status and votes, and filters by status and text", async () => {
    const first = await idea("PDF compressor", ["b", "c"]);
    await new Promise((r) => setTimeout(r, 5));
    const second = await idea("Image resizer", ["b"], "Resize PNG files");
    await service.setStatus(second, "planned");

    const all = await cli("list");
    expect(all.code).toBe(0);
    const lines = all.out.split("\n");
    expect(lines[0]).toMatch(/^id\s+status\s+votes\s+created \(UTC\)\s+title$/);
    expect(lines[1]).toContain(second);
    expect(lines[1]).toMatch(/planned\s+1\s+\d{4}-\d{2}-\d{2} \d{2}:\d{2}\s+Image resizer$/);
    expect(lines[2]).toMatch(new RegExp(`^${first}\\s+open\\s+2\\s+.*PDF compressor$`));
    expect(lines[3]).toBe("2 ideas, newest first.");

    expect((await cli("list", "--status", "planned")).out).not.toContain("PDF compressor");
    expect((await cli("list", "--search", "png")).out).toContain("Image resizer");
    expect((await cli("list", "--search=png")).out).not.toContain("PDF compressor");
    expect((await cli("list", "--limit", "1")).out).toContain("1 idea, newest first.");
    expect((await cli("list", "--search", "nothing")).out).toBe("No ideas match.");
    const bad = await cli("list", "--status", "bogus");
    expect(bad.code).toBe(1);
    expect(bad.err).toMatch(/failed: The status must be one of/);
  });

  it("shows control characters and direction overrides in titles as ?", async () => {
    await idea("Evil \u001b[2Jtitle \u202eabc");
    const { out } = await cli("list");
    expect(out).toContain("Evil ?[2Jtitle ?abc");
    expect(out.includes("\u001b") || out.includes("\u202e")).toBe(false);
    expect(printable("tab\there\u0085\u2066x")).toBe("tab?here??x");
  });
});

describe("moderation command: changes", () => {
  it("set-status is a dry run without --yes, and applies with it", async () => {
    const id = await idea("Ship me", ["b"]);
    const dry = await cli("set-status", id, "shipped");
    expect(dry.code).toBe(0);
    expect(dry.out).toMatch(/Would change "Ship me" \(.+, open, 1 vote\) from open to shipped\./);
    expect(dry.out).toMatch(/Dry run: nothing was changed/);
    expect((await repo.getById(id))?.status).toBe("open");

    const real = await cli("set-status", id, "shipped", "--yes");
    expect(real.code).toBe(0);
    expect(real.out).toBe(`Changed "Ship me" (${id}) from open to shipped.`);
    expect((await repo.getById(id))?.status).toBe("shipped");
    expect((await cli("set-status", id, "shipped", "--yes")).out).toMatch(/already shipped\. Nothing to change\./);
  });

  it("reports unknown and malformed ids as failures", async () => {
    const unknown = await cli("set-status", UNKNOWN, "planned", "--yes");
    expect(unknown).toMatchObject({ code: 1, err: "failed: That request does not exist." });
    const malformed = await cli("remove", "12", "--yes");
    expect(malformed.code).toBe(1);
    expect(malformed.err).toMatch(/not a request id/);
  });

  it("remove is a dry run without --yes, and deletes the idea and its votes with it", async () => {
    const keep = await idea("Real idea", ["b"]);
    const spam = await idea("Buy cheap stuff", ["b", "c", "d"]);
    const dry = await cli("remove", spam);
    expect(dry.out).toMatch(/Would delete "Buy cheap stuff" \(.+, open, 3 votes\) and its 3 votes, permanently\./);
    expect(await count("tool_requests")).toBe(2);
    expect(await count("tool_request_votes")).toBe(4);

    const real = await cli("remove", spam, "--yes");
    expect(real).toMatchObject({ code: 0, out: `Deleted "Buy cheap stuff" (${spam}) and its 3 votes.` });
    expect(await count("tool_requests")).toBe(1);
    expect(await count("tool_request_votes")).toBe(1);
    expect((await repo.getById(keep))?.votes).toBe(1);
  });

  it("remove-votes needs --since, is a dry run without --yes, and deletes only the recent votes", async () => {
    const id = await idea("Inflated idea", ["b", "c", "d"]);
    await pg.query("update tool_request_votes set created_at = $1 where voter_hash = $2", [new Date("2026-12-01T00:00:00Z"), HASH("b")]);
    await pg.query("update tool_request_votes set created_at = $1 where voter_hash <> $2", [new Date("2026-12-14T09:30:00Z"), HASH("b")]);

    const noSince = await cli("remove-votes", id, "--yes");
    expect(noSince.code).toBe(2);
    expect(noSince.err).toMatch(/needs --since/);
    expect((await cli("remove-votes", id, "--since", "2026-12-14 09:00")).err).toMatch(/not understood/);

    const dry = await cli("remove-votes", id, "--since", "6h");
    expect(dry.out).toMatch(/Would delete 2 votes of 3 on "Inflated idea" .*, cast since 2026-12-14T06:00:00\.000Z\./);
    expect(await count("tool_request_votes")).toBe(3);

    const none = await cli("remove-votes", id, "--since", "2026-12-14T11:00Z", "--yes");
    expect(none.out).toMatch(/No votes .* were cast since 2026-12-14T11:00:00\.000Z\. Nothing to delete\./);

    const real = await cli("remove-votes", id, "--since", "2026-12-14T10:00+01:00", "--yes");
    expect(real.out).toBe(`Deleted 2 votes on "Inflated idea" (${id}) cast since 2026-12-14T09:00:00.000Z. It now has 1 vote.`);
    const { rows } = await pg.query<{ voter_hash: string }>("select voter_hash from tool_request_votes");
    expect(rows.map((r) => r.voter_hash)).toEqual([HASH("b")]);
  });
});

describe("parseSince", () => {
  it("reads spans back from now and times with a zone, and refuses anything else", () => {
    expect(parseSince("30m", NOW).toISOString()).toBe("2026-12-14T11:30:00.000Z");
    expect(parseSince("6h", NOW).toISOString()).toBe("2026-12-14T06:00:00.000Z");
    expect(parseSince("2d", NOW).toISOString()).toBe("2026-12-12T12:00:00.000Z");
    expect(parseSince("2026-12-14T08:00Z", NOW).toISOString()).toBe("2026-12-14T08:00:00.000Z");
    expect(parseSince("2026-12-14T08:00:30.5-05:00", NOW).toISOString()).toBe("2026-12-14T13:00:30.500Z");
    for (const bad of ["2026-12-14", "2026-12-14T08:00", "yesterday", "6", "-6h", "2026-13-40T08:00Z", ""]) {
      expect(() => parseSince(bad, NOW), bad).toThrow(/not understood/);
    }
  });
});

describe("moderation command: the bundle shipped in the image", () => {
  it("builds into one file that runs with node alone and never prints the connection string", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tw-moderate-"));
    try {
      const file = await buildModerate(join(dir, "moderate.mjs"));
      // A clean environment: only what node needs, never the developer's DATABASE_URL.
      const base = { PATH: process.env.PATH ?? "", SYSTEMROOT: process.env.SYSTEMROOT ?? "" };
      const run = (args: string[], env: Record<string, string>) => spawnSync(process.execPath, [file, ...args], { env: { ...base, ...env }, encoding: "utf8", timeout: 20_000 });

      const help = run(["help"], {});
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/remove-votes <id> --since <time>/);

      const missing = run(["list"], {});
      expect(missing.status).toBe(1);
      expect(missing.stderr).toMatch(/DATABASE_URL is not set/);

      const unreachable = run(["list"], { DATABASE_URL: "postgres://admin:hunter2@127.0.0.1:1/toolwright" });
      expect(unreachable.status).toBe(1);
      expect(unreachable.stderr.trim()).toBe("failed: the database cannot be reached. Check the host and port in DATABASE_URL.");
      expect(unreachable.stdout + unreachable.stderr).not.toMatch(/hunter2|admin|127\.0\.0\.1/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
