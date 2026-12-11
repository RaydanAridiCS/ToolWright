import { buildSecurityTxt } from "../../../lib/security-txt";

export const dynamic = "force-static";

export function GET() {
  return new Response(buildSecurityTxt(), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
