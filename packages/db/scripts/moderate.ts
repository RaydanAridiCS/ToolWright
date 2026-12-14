/**
 * Maintainer command for the request board. The container image bundles it into /app/migrator/moderate.mjs:
 *
 *   node migrator/moderate.mjs list                    in the server's terminal (/app $)
 *   DATABASE_URL=… pnpm --filter @toolwright/db moderate list   from a checkout
 *
 * Changes are a dry run unless --yes is given. See docs/request-board.md for the commands and examples.
 */
import { createDatabase } from "../src/client";
import { DrizzleToolRequestRepository } from "../src/drizzle-repository";
import { runModeration } from "../src/moderation";
import { RequestService } from "../src/service";

let close: (() => Promise<void>) | undefined;
process.exitCode = await runModeration(process.argv.slice(2), {
  env: process.env,
  openService: (url) => {
    const database = createDatabase(url);
    close = database.close;
    return new RequestService(new DrizzleToolRequestRepository(database.db));
  },
  log: (line) => console.log(line),
  fail: (line) => console.error(line),
});
await close?.().catch(() => undefined);
