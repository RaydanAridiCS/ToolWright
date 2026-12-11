import { ServiceError, classifyDatabaseError } from "@toolwright/db";
import { SITE } from "./site";

export const TOKEN_HEADER = "x-tw-token";
const MAX_BODY_BYTES = 10_000;

export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}

export function json(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, { ...init, headers: { "Cache-Control": "no-store", ...init?.headers } });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ServiceError) {
    const body: ApiErrorBody = { error: { code: err.code, message: err.message, details: err.details } };
    return json(body, { status: err.status });
  }
  // A database we cannot reach or that has no tables yet is an outage to wait out, not a bug in the request.
  const problem = classifyDatabaseError(err);
  if (problem !== "error") {
    console.error(`Request board database problem (${problem}). Check /api/health and docs/maintainers.md.`, err);
    const body: ApiErrorBody = { error: { code: "unavailable", message: "The request board is taking a break. Please try again in a few minutes." } };
    return json(body, { status: 503, headers: { "Retry-After": "60" } });
  }
  console.error("Unhandled API error", err);
  const body: ApiErrorBody = { error: { code: "internal", message: "Something went wrong on our side. Please try again." } };
  return json(body, { status: 500 });
}

/** Reject cross-origin state-changing requests based on Origin and Sec-Fetch-Site. */
export function assertSameOrigin(request: Request): void {
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin") {
    throw new ServiceError("forbidden", "This request is not allowed.", 403);
  }
  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    const allowed = new Set<string>([new URL(SITE.url).origin]);
    try {
      allowed.add(new URL(request.url).origin);
    } catch {
      // Ignore malformed request.url; SITE.url still applies.
    }
    if (!allowed.has(origin)) {
      throw new ServiceError("forbidden", "This request is not allowed.", 403);
    }
  }
}

/** Parse a small JSON body, requiring application/json and enforcing the byte cap while reading. */
export async function readJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (contentType !== "application/json") {
    throw new ServiceError("invalid", "Requests must use application/json.", 415);
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new ServiceError("invalid", "That request is too large.", 413);
  }

  let bytes: Uint8Array;
  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > MAX_BODY_BYTES) {
          await reader.cancel();
          throw new ServiceError("invalid", "That request is too large.", 413);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_BODY_BYTES) {
      throw new ServiceError("invalid", "That request is too large.", 413);
    }
  }

  const text = new TextDecoder().decode(bytes);
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ServiceError("invalid", "The request body is not valid JSON.", 400);
  }
}

export function tokenFrom(request: Request): string | undefined {
  return request.headers.get(TOKEN_HEADER) ?? undefined;
}
