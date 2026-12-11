// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "../src/app/api/requests/route";
import { DELETE, POST as VOTE } from "../src/app/api/requests/[id]/vote/route";

const TOKEN_A = "a".repeat(24);
const TOKEN_B = "b".repeat(24);

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(() => {
  // Fresh in-memory service for every test.
  delete (globalThis as { __toolwrightRequests?: unknown }).__toolwrightRequests;
  delete process.env.DATABASE_URL;
});

const req = (path: string, init: RequestInit & { token?: string } = {}) => {
  const { token, ...rest } = init;
  return new Request(`http://localhost${path}`, {
    ...rest,
    headers: { "content-type": "application/json", ...(token ? { "x-tw-token": token } : {}), ...(rest.headers as Record<string, string> | undefined) },
  });
};
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const create = (body: unknown, token: string | null = TOKEN_A) => POST(req("/api/requests", { method: "POST", body: JSON.stringify(body), token: token ?? undefined }));

describe("GET /api/requests", () => {
  it("returns the seeded ideas in demo mode, sorted, with no-store caching", async () => {
    const res = await GET(req("/api/requests"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as Json;
    expect(body.persistent).toBe(false);
    expect(body.requests.length).toBeGreaterThanOrEqual(3);
    expect(body.requests[0]).toEqual(expect.objectContaining({ id: expect.any(String), title: expect.any(String), votes: expect.any(Number), hasVoted: false, status: "open" }));
  });

  it("never exposes hashes or tokens", async () => {
    await create({ title: "Privacy preserving idea" });
    const text = await (await GET(req("/api/requests", { token: TOKEN_A }))).text();
    expect(text).not.toMatch(/creator|voter|hash/i);
    expect(text).not.toContain(TOKEN_A);
  });

  it("clamps limit, ignores bad parameters and supports sorting", async () => {
    const small = (await (await GET(req("/api/requests?limit=2"))).json()) as Json;
    expect(small.requests).toHaveLength(2);
    const huge = (await (await GET(req("/api/requests?limit=99999&sort=bogus&status=nope&offset=-5"))).json()) as Json;
    expect(huge.requests.length).toBeGreaterThan(0);
    const newest = (await (await GET(req("/api/requests?sort=new"))).json()) as Json;
    expect(newest.requests.length).toBeGreaterThan(0);
  });

  it("reports which ideas the caller has voted for", async () => {
    const created = (await (await create({ title: "Voted idea here" })).json()) as Json;
    const mine = (await (await GET(req("/api/requests", { token: TOKEN_A }))).json()) as Json;
    expect(mine.requests.find((r: Json) => r.id === created.request.id).hasVoted).toBe(true);
    const theirs = (await (await GET(req("/api/requests", { token: TOKEN_B }))).json()) as Json;
    expect(theirs.requests.find((r: Json) => r.id === created.request.id).hasVoted).toBe(false);
  });
});

describe("POST /api/requests", () => {
  it("creates an idea that starts with the creator's vote", async () => {
    const res = await create({ title: "  Regex visualizer  ", description: "Draw railroad diagrams" });
    expect(res.status).toBe(201);
    const { request } = (await res.json()) as Json;
    expect(request).toMatchObject({ title: "Regex visualizer", description: "Draw railroad diagrams", votes: 1, hasVoted: true, status: "open" });
  });

  it("validates input", async () => {
    for (const [body, pattern] of [
      [{ title: "x" }, /at least 4/],
      [{ title: "y".repeat(121) }, /120/],
      [{ title: "see https://spam.example" }, /links/],
      [{ title: "Valid title", description: "z".repeat(1001) }, /1,000/],
    ] as const) {
      const res = await create(body);
      expect(res.status).toBe(400);
      const json = (await res.json()) as Json;
      expect(json.error.code).toBe("invalid");
      expect(json.error.message).toMatch(pattern);
    }
  });

  it("requires a browser token in the header and ignores a token in the body", async () => {
    const res = await create({ title: "No token provided" }, null);
    expect(res.status).toBe(400);
    expect(((await res.json()) as Json).error.message).toMatch(/token/i);

    const bodyOnly = await create({ title: "Body token only", token: TOKEN_A }, null);
    expect(bodyOnly.status).toBe(400);
    expect(((await bodyOnly.json()) as Json).error.message).toMatch(/token/i);
  });

  it("rejects wrong Origin and cross-site Sec-Fetch-Site headers", async () => {
    const badOrigin = await POST(
      req("/api/requests", {
        method: "POST",
        body: JSON.stringify({ title: "Cross-origin idea" }),
        token: TOKEN_A,
        headers: { origin: "https://evil.example" },
      }),
    );
    expect(badOrigin.status).toBe(403);
    expect(((await badOrigin.json()) as Json).error.code).toBe("forbidden");

    const crossSite = await POST(
      req("/api/requests", {
        method: "POST",
        body: JSON.stringify({ title: "Cross-site idea" }),
        token: TOKEN_A,
        headers: { "sec-fetch-site": "cross-site" },
      }),
    );
    expect(crossSite.status).toBe(403);

    const sameOrigin = await POST(
      req("/api/requests", {
        method: "POST",
        body: JSON.stringify({ title: "Same-origin idea" }),
        token: TOKEN_A,
        headers: { origin: "http://localhost", "sec-fetch-site": "same-origin" },
      }),
    );
    expect(sameOrigin.status).toBe(201);
  });

  it("requires application/json Content-Type", async () => {
    const res = await POST(
      new Request("http://localhost/api/requests", {
        method: "POST",
        body: JSON.stringify({ title: "Plain text body" }),
        headers: { "content-type": "text/plain", "x-tw-token": TOKEN_A },
      }),
    );
    expect(res.status).toBe(415);

    const form = await POST(
      new Request("http://localhost/api/requests", {
        method: "POST",
        body: "title=Form+submission",
        headers: { "content-type": "application/x-www-form-urlencoded", "x-tw-token": TOKEN_A },
      }),
    );
    expect(form.status).toBe(415);
  });

  it("rejects malformed JSON and oversized bodies, including streamed bodies without Content-Length", async () => {
    const bad = await POST(req("/api/requests", { method: "POST", body: "{nope", token: TOKEN_A }));
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as Json).error.message).toMatch(/JSON/);
    const big = await POST(req("/api/requests", { method: "POST", body: JSON.stringify({ title: "a".repeat(20_000) }), token: TOKEN_A }));
    expect(big.status).toBe(413);

    let pulled = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        if (pulled > 10) {
          controller.close();
          return;
        }
        controller.enqueue(new Uint8Array(4096).fill(0x61));
      },
      cancel() {
        cancelled = true;
      },
    });
    const streamed = new Request("http://localhost/api/requests", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tw-token": TOKEN_A },
      body: stream,
      // @ts-expect-error Node fetch requires duplex for ReadableStream bodies
      duplex: "half",
    });
    const res = await POST(streamed);
    expect(res.status).toBe(413);
    expect(cancelled).toBe(true);
    expect(pulled).toBeLessThan(10);
  });

  it("treats the honeypot as spam", async () => {
    expect((await create({ title: "Looks legitimate", website: "http://spam.example" })).status).toBe(400);
  });

  it("rejects duplicates with the existing id, ignoring case", async () => {
    const first = (await (await create({ title: "Color blindness simulator" })).json()) as Json;
    const res = await create({ title: "COLOR  blindness simulator" }, TOKEN_B);
    expect(res.status).toBe(409);
    const json = (await res.json()) as Json;
    expect(json.error).toMatchObject({ code: "duplicate", details: { existingId: first.request.id } });
  });

  it("rate limits a browser to three new ideas per day", async () => {
    for (let i = 1; i <= 3; i++) expect((await create({ title: `Rate limited idea ${i}` })).status).toBe(201);
    const res = await create({ title: "Rate limited idea 4" });
    expect(res.status).toBe(429);
    expect(((await res.json()) as Json).error.code).toBe("rate_limited");
    expect((await create({ title: "Rate limited idea 4" }, TOKEN_B)).status).toBe(201);
  });
});

describe("vote endpoints", () => {
  async function idea() {
    return ((await (await create({ title: `Idea ${Math.random().toString(36).slice(2)}` })).json()) as Json).request as Json;
  }

  it("adds a vote idempotently and removes it again", async () => {
    const { id } = await idea();
    const first = (await (await VOTE(req(`/api/requests/${id}/vote`, { method: "POST", token: TOKEN_B }), ctx(id))).json()) as Json;
    expect(first).toEqual({ votes: 2, hasVoted: true });
    const again = (await (await VOTE(req(`/api/requests/${id}/vote`, { method: "POST", token: TOKEN_B }), ctx(id))).json()) as Json;
    expect(again.votes).toBe(2);
    const removed = (await (await DELETE(req(`/api/requests/${id}/vote`, { method: "DELETE", token: TOKEN_B }), ctx(id))).json()) as Json;
    expect(removed).toEqual({ votes: 1, hasVoted: false });
  });

  it("returns 404 for unknown ideas and 400 without a token", async () => {
    const missing = await VOTE(req("/api/requests/x/vote", { method: "POST", token: TOKEN_A }), ctx("00000000-0000-4000-8000-000000000000"));
    expect(missing.status).toBe(404);
    const { id } = await idea();
    const noToken = await VOTE(req(`/api/requests/${id}/vote`, { method: "POST" }), ctx(id));
    expect(noToken.status).toBe(400);
  });

  it("rejects cross-origin vote and unvote requests", async () => {
    const { id } = await idea();
    const badPost = await VOTE(
      req(`/api/requests/${id}/vote`, { method: "POST", token: TOKEN_B, headers: { origin: "https://evil.example" } }),
      ctx(id),
    );
    expect(badPost.status).toBe(403);

    const badDelete = await DELETE(
      req(`/api/requests/${id}/vote`, { method: "DELETE", token: TOKEN_B, headers: { "sec-fetch-site": "cross-site" } }),
      ctx(id),
    );
    expect(badDelete.status).toBe(403);
  });

  it("rate limits a browser to 30 votes per day", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 31; i++) {
      const creator = `creator-${String(i).padStart(16, "0")}`;
      const created = (await (await create({ title: `Vote cap target ${i}` }, creator)).json()) as Json;
      ids.push(created.request.id as string);
    }
    for (let i = 0; i < 30; i++) {
      const res = await VOTE(req(`/api/requests/${ids[i]}/vote`, { method: "POST", token: TOKEN_B }), ctx(ids[i]!));
      expect(res.status, `vote #${i + 1}`).toBe(200);
    }
    const over = await VOTE(req(`/api/requests/${ids[30]}/vote`, { method: "POST", token: TOKEN_B }), ctx(ids[30]!));
    expect(over.status).toBe(429);
    expect(((await over.json()) as Json).error.code).toBe("rate_limited");
  });
});
