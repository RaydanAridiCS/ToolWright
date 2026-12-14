import { classifyDatabaseError } from "./health";
import type { RequestStatus, ToolRequest } from "./repository";
import { REQUEST_STATUSES } from "./schema";
import { ServiceError, type RequestService } from "./service";

/**
 * The maintainer command for the request board: list ideas, change a status, delete spam, delete a burst of votes.
 * Every change is a dry run unless `--yes` is given. It talks to the database only through RequestService, and there
 * is no HTTP route for any of it. The entry point is packages/db/scripts/moderate.ts; see docs/request-board.md.
 */

export const USAGE = `Request board moderation. Changes are a dry run unless you add --yes.

  list [--status <status>] [--search <text>] [--limit <n>]
                                       newest first, with status and votes (default limit 100)
  set-status <id> <status> [--yes]     status is one of: ${REQUEST_STATUSES.join(", ")}
  remove <id> [--yes]                  deletes the idea and all its votes, permanently
  remove-votes <id> --since <time> [--yes]
                                       deletes the votes on one idea cast at or after <time>
  help                                 this text

<time> is a moment with its time zone, such as 2026-12-14T08:00Z or 2026-12-14T10:00+02:00,
or a span back from now: 30m, 6h, 2d.
Needs DATABASE_URL. Exit codes: 0 done, 1 failed, 2 the command was not understood.`;

export interface ModerationContext {
  env: Record<string, string | undefined>;
  /** Opens the service for a database URL. Called only for commands that need the database. */
  openService: (databaseUrl: string) => RequestService | Promise<RequestService>;
  log: (line: string) => void;
  fail: (line: string) => void;
  now?: () => Date;
}

class UsageError extends Error {}

interface Parsed {
  positional: string[];
  flags: Map<string, string | true>;
}

/** Splits arguments into positional values and `--flag value` / `--flag` pairs, allowing only the given flags. */
function parseArgs(args: string[], valueFlags: string[], booleanFlags: string[]): Parsed {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const [name, inline] = arg.slice(2).split(/=(.*)/s, 2) as [string, string | undefined];
    if (flags.has(name)) throw new UsageError(`--${name} is given twice.`);
    if (booleanFlags.includes(name)) {
      if (inline !== undefined) throw new UsageError(`--${name} takes no value.`);
      flags.set(name, true);
    } else if (valueFlags.includes(name)) {
      const value = inline ?? args[++i];
      if (value === undefined || value.startsWith("--")) throw new UsageError(`--${name} needs a value.`);
      flags.set(name, value);
    } else {
      throw new UsageError(`Unknown option --${name}.`);
    }
  }
  return { positional, flags };
}

function expectPositional(parsed: Parsed, names: string[]): string[] {
  if (parsed.positional.length !== names.length) {
    throw new UsageError(names.length === 0 ? "This command takes no arguments besides its options." : `Expected ${names.map((n) => `<${n}>`).join(" ")}.`);
  }
  return parsed.positional;
}

const SPAN = /^(\d{1,4})([mhd])$/;
const ZONED_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i;

/** A moment with an explicit time zone, or a span back from `now`. A time without a zone is refused, never guessed. */
export function parseSince(value: string, now: Date): Date {
  const span = SPAN.exec(value);
  if (span) {
    const unit = { m: 60_000, h: 3_600_000, d: 86_400_000 }[span[2] as "m" | "h" | "d"];
    return new Date(now.getTime() - Number(span[1]) * unit);
  }
  if (ZONED_TIME.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  throw new UsageError(`--since ${value} is not understood. Use a time with its zone (2026-12-14T08:00Z) or a span such as 6h.`);
}

/**
 * Titles and descriptions come from the public. Control characters (which can drive the terminal, such as escape
 * sequences) and bidirectional overrides (which can make text read differently from what it is) are shown as "?".
 */
export function printable(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "?");
}

const describe = (r: ToolRequest) => `"${printable(r.title)}" (${r.id}, ${r.status}, ${r.votes} vote${r.votes === 1 ? "" : "s"})`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const DRY_RUN = "Dry run: nothing was changed. Run the same command with --yes to apply it.";

async function list(service: RequestService, args: string[], log: (line: string) => void) {
  const parsed = parseArgs(args, ["status", "search", "limit"], []);
  expectPositional(parsed, []);
  const limitFlag = parsed.flags.get("limit");
  const limit = typeof limitFlag === "string" ? Number(limitFlag) : undefined;
  if (limit !== undefined && !Number.isInteger(limit)) throw new UsageError("--limit must be a whole number.");
  const rows = await service.listForModeration({ status: parsed.flags.get("status"), query: parsed.flags.get("search"), limit });
  if (rows.length === 0) {
    log("No ideas match.");
    return;
  }
  log(["id".padEnd(36), "status".padEnd(8), "votes", "created (UTC)".padEnd(16), "title"].join("  "));
  for (const r of rows) {
    log([r.id, r.status.padEnd(8), String(r.votes).padStart(5), r.createdAt.toISOString().slice(0, 16).replace("T", " "), printable(r.title)].join("  "));
  }
  log(`${plural(rows.length, "idea")}, newest first.`);
}

async function setStatus(service: RequestService, args: string[], log: (line: string) => void) {
  const parsed = parseArgs(args, [], ["yes"]);
  const [id, status] = expectPositional(parsed, ["id", "status"]) as [string, string];
  if (!(REQUEST_STATUSES as readonly string[]).includes(status)) throw new UsageError(`The status must be one of: ${REQUEST_STATUSES.join(", ")}.`);
  const request = await service.getForModeration(id);
  if (request.status === status) {
    log(`${describe(request)} is already ${status}. Nothing to change.`);
    return;
  }
  if (!parsed.flags.has("yes")) {
    log(`Would change ${describe(request)} from ${request.status} to ${status}.`);
    log(DRY_RUN);
    return;
  }
  await service.setStatus(request.id, status as RequestStatus);
  log(`Changed "${printable(request.title)}" (${request.id}) from ${request.status} to ${status}.`);
}

async function remove(service: RequestService, args: string[], log: (line: string) => void) {
  const parsed = parseArgs(args, [], ["yes"]);
  const [id] = expectPositional(parsed, ["id"]) as [string];
  const request = await service.getForModeration(id);
  if (!parsed.flags.has("yes")) {
    log(`Would delete ${describe(request)} and its ${plural(request.votes, "vote")}, permanently.`);
    log(DRY_RUN);
    return;
  }
  const { votes } = await service.remove(request.id);
  log(`Deleted "${printable(request.title)}" (${request.id}) and its ${plural(votes, "vote")}.`);
}

async function removeVotes(service: RequestService, args: string[], log: (line: string) => void, now: Date) {
  const parsed = parseArgs(args, ["since"], ["yes"]);
  const [id] = expectPositional(parsed, ["id"]) as [string];
  const sinceFlag = parsed.flags.get("since");
  if (typeof sinceFlag !== "string") throw new UsageError("remove-votes needs --since <time>, so it never deletes every vote by accident.");
  const since = parseSince(sinceFlag, now);
  const request = await service.getForModeration(id);
  const matching = await service.countVotesSince(request.id, since);
  const when = since.toISOString();
  if (matching === 0) {
    log(`No votes on ${describe(request)} were cast since ${when}. Nothing to delete.`);
    return;
  }
  if (!parsed.flags.has("yes")) {
    log(`Would delete ${plural(matching, "vote")} of ${request.votes} on ${describe(request)}, cast since ${when}.`);
    log(DRY_RUN);
    return;
  }
  const removed = await service.removeVotesSince(request.id, since);
  log(`Deleted ${plural(removed, "vote")} on "${printable(request.title)}" (${request.id}) cast since ${when}. It now has ${plural(request.votes - removed, "vote")}.`);
}

const COMMANDS = ["list", "set-status", "remove", "remove-votes"] as const;

/** Runs one command and returns the exit code. Never prints the connection string or a database error message. */
export async function runModeration(argv: string[], context: ModerationContext): Promise<number> {
  const { env, openService, log, fail, now = () => new Date() } = context;
  const [command, ...args] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    log(USAGE);
    return command ? 0 : 2;
  }
  if (!(COMMANDS as readonly string[]).includes(command)) {
    fail(`Unknown command "${printable(command)}".\n\n${USAGE}`);
    return 2;
  }
  if (!env.DATABASE_URL) {
    fail("failed: DATABASE_URL is not set, so there is no request board database to work on.");
    return 1;
  }
  try {
    const service = await openService(env.DATABASE_URL);
    if (command === "list") await list(service, args, log);
    else if (command === "set-status") await setStatus(service, args, log);
    else if (command === "remove") await remove(service, args, log);
    else await removeVotes(service, args, log, now());
    return 0;
  } catch (err) {
    if (err instanceof UsageError) {
      fail(`${err.message}\n\n${USAGE}`);
      return 2;
    }
    if (err instanceof ServiceError) {
      fail(`failed: ${err.message}`);
      return 1;
    }
    const problem = classifyDatabaseError(err);
    const advice: Record<typeof problem, string> = {
      unreachable: "the database cannot be reached. Check the host and port in DATABASE_URL.",
      rejected: "the database rejected the login. Check the user, password and database name in DATABASE_URL.",
      not_migrated: "the request board tables are missing. Run node migrator/migrate.mjs first.",
      error: "unexpected database error (no details are printed, to keep the connection string out of logs).",
    };
    fail(`failed: ${advice[problem]}`);
    return 1;
  }
}
