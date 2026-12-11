import { buildSiteAtomFeed } from "../../lib/changelog";

export const dynamic = "force-static";

export function GET() {
  return new Response(buildSiteAtomFeed(), {
    headers: {
      "Content-Type": "application/atom+xml; charset=utf-8",
    },
  });
}
