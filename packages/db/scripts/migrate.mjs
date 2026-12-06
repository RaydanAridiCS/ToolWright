#!/usr/bin/env node
/**
 * Applies the request board's SQL migrations. Needs only drizzle-orm and postgres (no drizzle-kit, no pnpm), so it
 * also runs inside the production container, where the image copies it to /app/migrator/migrate.mjs:
 *
 *   node migrator/migrate.mjs                         in the server's terminal (/app $)
 *   DATABASE_URL=… node packages/db/scripts/migrate.mjs   from a checkout
 *
 * Safe to run any number of times: drizzle records each applied migration in drizzle.__drizzle_migrations and skips it
 * next time. Prints one line, never the connection string, and exits 1 on failure.
 */
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** The image puts the SQL next to the script (migrator/drizzle); a checkout has it one level up (packages/db/drizzle). */
export function findMigrationsFolder(dir = here) {
  return [join(dir, "drizzle"), join(dir, "..", "drizzle")].find((d) => existsSync(join(d, "meta", "_journal.json"))) ?? null;
}

// Connection problems, sorted the same way as /api/health (packages/db/src/health.ts) so the advice matches.
const REJECTED = new Set(["28P01", "28000", "3D000"]);
const UNREACHABLE = new Set([
  "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH",
  "CONNECT_TIMEOUT", "CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "57P03", "53300",
]);

/** The error and the ones it wraps (Drizzle puts the Postgres error in `cause`, Node puts attempts in `errors`). */
function* chain(err, depth = 0) {
  if (!err || typeof err !== "object" || depth > 5) return;
  yield err;
  yield* chain(err.cause, depth + 1);
  if (Array.isArray(err.errors)) for (const e of err.errors) yield* chain(e, depth + 1);
}

/**
 * One short line about a failure. It names the Postgres error code and what to check, and never repeats the error
 * message of a connection failure, because those can contain the host, the port or the user name.
 */
export function describeFailure(err) {
  for (const e of chain(err)) {
    const code = typeof e.code === "string" ? e.code : "";
    if (!code) continue;
    if (REJECTED.has(code)) return `failed: the database rejected the login (${code}). Check the user, password and database name in DATABASE_URL, and add ?sslmode=require for hosted Postgres.`;
    if (UNREACHABLE.has(code) || code.startsWith("08")) return `failed: the database cannot be reached (${code}). Check the host and port in DATABASE_URL and the provider's allow-list.`;
    // A server-side SQL error inside a migration: its message is about the SQL (e.g. a type already exists), not the connection.
    if (/^[0-9A-Z]{5}$/.test(code) && typeof e.severity === "string") return `failed: a migration was rejected (${code}): ${String(e.message).slice(0, 200)}`;
  }
  return "failed: unexpected error while migrating (no details are printed, to keep the connection string out of logs).";
}

async function appliedCount(sql) {
  const [row] = await sql`select to_regclass('drizzle.__drizzle_migrations') is not null as present`;
  if (!row.present) return 0;
  const [{ n }] = await sql`select count(*)::int as n from drizzle.__drizzle_migrations`;
  return n;
}

/**
 * Runs the migrations and returns the exit code. `log` gets the success line, `fail` the error line.
 * `connect` exists for tests; normally it opens a postgres.js client.
 */
export async function run({ env = process.env, migrationsFolder = findMigrationsFolder(), log = console.log, fail = console.error, connect } = {}) {
  if (!env.DATABASE_URL) {
    fail("failed: DATABASE_URL is not set, so there is no database to migrate (the request board keeps ideas in memory).");
    return 1;
  }
  if (!migrationsFolder) {
    fail("failed: no migrations folder found (expected drizzle/meta/_journal.json next to this script or one level up).");
    return 1;
  }
  let sql;
  try {
    sql = connect ? await connect(env.DATABASE_URL) : await openClient(env.DATABASE_URL);
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const before = await appliedCount(sql);
    await migrate(drizzle(sql), { migrationsFolder });
    const added = (await appliedCount(sql)) - before;
    log(added > 0 ? `applied: ${added} new migration${added === 1 ? "" : "s"}` : "applied: the database was already up to date");
    return 0;
  } catch (err) {
    fail(describeFailure(err));
    return 1;
  } finally {
    await sql?.end({ timeout: 2 }).catch(() => undefined);
  }
}

async function openClient(url) {
  const { default: postgres } = await import("postgres");
  // One connection, a short connect timeout so a container start is never held up for long, and no NOTICE chatter.
  return postgres(url, { max: 1, prepare: false, connect_timeout: 10, onnotice: () => undefined });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = await run();
}
