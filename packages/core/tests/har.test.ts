import { describe, expect, it } from "vitest";
import { HAR_LIMITS, HarCleaner, harDetails, harProblems, harRow, parseHar, queryHar, splitUrl, type CleanOptions, type HarQuery } from "../src/har";

// Every value here is invented. Keys are put together at run time, so no scanner takes this file for a leak.
const mixed = (n: number, from = 0) => "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0u1V2w3X4y5Z6".repeat(3).slice(from, from + n);
const SESSION = `s%3A${mixed(32)}`;
const BEARER = `eyJ${mixed(20)}.eyJ${mixed(30)}.${mixed(43)}`;
const ADDRESS_TOKEN = `tok-${mixed(24, 7)}`;
const REFRESH = mixed(40, 11);
const PASSWORD = "Sommer2024!x";
const b64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

type Pairs = Record<string, string>;
const list = (pairs: Pairs) => Object.entries(pairs).map(([name, value]) => ({ name, value }));
interface Made {
  method?: string;
  url: string;
  status?: number;
  ask?: Pairs;
  answer?: Pairs;
  cookies?: Pairs;
  setCookies?: Pairs;
  sent?: { mimeType: string; text?: string; params?: { name: string; value: string }[] };
  content?: Record<string, unknown>;
  time?: number;
  more?: Record<string, unknown>;
}
const entry = ({ method = "GET", url, status = 200, ask = {}, answer = {}, cookies = {}, setCookies = {}, sent, content = {}, time = 12.5, more = {} }: Made) => ({
  startedDateTime: "2026-12-22T08:00:00.000Z",
  time,
  request: { method, url, httpVersion: "http/2.0", headers: list(ask), queryString: [...new URL(url).searchParams].map(([name, value]) => ({ name, value })), cookies: list(cookies), headersSize: -1, bodySize: 0, ...(sent ? { postData: sent } : {}) },
  response: { status, statusText: "", httpVersion: "http/2.0", headers: list(answer), cookies: list(setCookies), content: { size: 10, mimeType: "application/json", ...content }, redirectURL: "", headersSize: -1, bodySize: -1 },
  cache: {},
  timings: { blocked: 1, dns: -1, connect: -1, ssl: -1, send: 0.5, wait: 10, receive: 1 },
  ...more,
});
const har = (...entries: Made[]) => JSON.stringify({ log: { version: "1.2", creator: { name: "Test", version: "1" }, pages: [], entries: entries.map(entry) } });

const FULL = har(
  { url: "https://shop.example.com/", ask: { cookie: `sid=${SESSION}; theme=dark`, "user-agent": "Test/1.0" }, cookies: { sid: SESSION, theme: "dark" }, content: { mimeType: "text/html", size: 4000, text: `<html><meta name="csrf-token" content="${mixed(20, 3)}"><script>var s = "${SESSION}"</script></html>` } },
  { method: "POST", url: "https://api.example.com/login", ask: { authorization: `Bearer ${BEARER}`, "content-type": "application/json", "content-length": "99" }, sent: { mimeType: "application/json", text: JSON.stringify({ user: "ann", password: PASSWORD }) }, answer: { "set-cookie": `refresh=${REFRESH}; Path=/; HttpOnly\nlang=en; Path=/` }, content: { text: JSON.stringify({ access_token: BEARER, token_type: "Bearer", expires_in: 3600, name: "Ann" }) } },
  { url: `https://api.example.com/files?page=2&token=${ADDRESS_TOKEN}&sort=name`, ask: { referer: `https://shop.example.com/open?token=${ADDRESS_TOKEN}`, ":path": `/files?page=2&token=${ADDRESS_TOKEN}&sort=name` }, status: 404, time: 90, content: { encoding: "base64", text: b64(JSON.stringify({ note: "ü", refresh_token: REFRESH })) } },
  { url: "https://cdn.example.net/app.js", content: { mimeType: "application/javascript", size: 90_000, text: 'const token = "token"; var tokenType = "x";' } },
  { url: "https://cdn.example.net/logo.png", status: 304, time: 3, content: { mimeType: "image/png", size: 512, encoding: "base64", text: btoa("\x89PNG\r\n\x1a\n") } },
);
const SECRETS = [SESSION, decodeURIComponent(SESSION), BEARER, ADDRESS_TOKEN, REFRESH, PASSWORD];
const ALL: CleanOptions = { mode: "mask", keep: [], dropHosts: [], dropBodies: false };
const clean = (text: string, options: Partial<CleanOptions> = {}) => {
  const cleaner = new HarCleaner(parseHar(text));
  const result = cleaner.clean({ ...ALL, ...options });
  return { found: cleaner.found(), result, har: parseHar(result.text) };
};
/** The file with every Base64 text opened, so that a search sees all of it. */
const opened = (text: string) => text.replace(/"text": ?"([A-Za-z0-9+/=]{20,})"/g, (_, code: string) => new TextDecoder().decode(Uint8Array.from(atob(code), (c) => c.charCodeAt(0))));

describe("reading", () => {
  it("says what is wrong with a file that is no HAR file", () => {
    expect(() => parseHar("hello")).toThrow("This is not a HAR file.");
    expect(() => parseHar(FULL.slice(0, -40))).toThrow("breaks in the middle");
    expect(() => parseHar('{"a":1}')).toThrow("no list of requests");
    expect(() => parseHar('{"log":{"entries":[1]}}')).toThrow("damaged");
    expect(() => parseHar(`{"log":{"entries":[${"{},".repeat(HAR_LIMITS.entries)}{}]}}`)).toThrow("up to 100,000");
    expect(parseHar(`\ufeff${FULL}`).entries).toHaveLength(5);
  });

  it("names the parts that a program needs and does not find", () => {
    expect(harProblems(parseHar(FULL))).toEqual([]);
    expect(harProblems(parseHar('{"log":{"entries":[{"request":{"url":5}}]}}'))).toEqual(expect.arrayContaining(["log.version", "entries[0].time", "entries[0].request.url", "entries[0].response"].map((name) => (name === "entries[0].response" ? "entries[0].response" : name))));
    expect(harProblems(parseHar(`{"log":{"entries":[${"{},".repeat(50)}{}]}}`))).toHaveLength(20);
  });

  it("lists the requests", () => {
    const { entries } = parseHar(FULL);
    const rows = entries.map(harRow);
    expect(rows.map(({ method, host, path, status, type, size }) => [method, host, path, status, type, size])).toEqual([
      ["GET", "shop.example.com", "/", 200, "page", 4000],
      ["POST", "api.example.com", "/login", 200, "data", 10],
      ["GET", "api.example.com", `/files?page=2&token=${ADDRESS_TOKEN}&sort=name`, 404, "data", 10],
      ["GET", "cdn.example.net", "/app.js", 200, "script", 90_000],
      ["GET", "cdn.example.net", "/logo.png", 304, "image", 512],
    ]);
    expect(harRow({}, 7)).toEqual({ index: 7, method: "GET", url: "", host: "", path: "", status: 0, type: "other", size: null, time: null });
    expect(splitUrl("https://ann:pw@Example.com:8443/a")).toEqual({ host: "example.com:8443", path: "/a" });
    expect(splitUrl("wss://example.com")).toEqual({ host: "example.com", path: "/" });
  });

  it("filters, searches and sorts", () => {
    const rows = parseHar(FULL).entries.map(harRow);
    const ask = (query: Partial<HarQuery>) => queryHar(rows, { search: "", type: "all", status: "all", host: "", sort: { by: "index", down: false }, ...query });
    expect(ask({})).toEqual([0, 1, 2, 3, 4]);
    expect(ask({ search: "LOGIN" })).toEqual([1]);
    expect(ask({ search: "post" })).toEqual([1]);
    expect(ask({ search: "404" })).toEqual([2]);
    expect(ask({ type: "data" })).toEqual([1, 2]);
    expect(ask({ status: "failed" })).toEqual([2]);
    expect(ask({ status: "redirect" })).toEqual([4]);
    expect(ask({ host: "cdn.example.net" })).toEqual([3, 4]);
    expect(ask({ sort: { by: "size", down: true } })).toEqual([3, 0, 4, 1, 2]);
    expect(ask({ sort: { by: "time", down: false } })[0]).toBe(4);
    const none = { ...rows[0]!, index: 5, size: null };
    expect(queryHar([none, ...rows], { search: "", type: "all", status: "all", host: "", sort: { by: "size", down: false } }).at(-1)).toBe(5);
  });

  it("shows one request, with its body as text and as a cURL command", () => {
    const { entries } = parseHar(FULL);
    const login = harDetails(entries[1]!, 1);
    expect(login.timings).toEqual([{ name: "blocked", ms: 1 }, { name: "send", ms: 0.5 }, { name: "wait", ms: 10 }, { name: "receive", ms: 1 }]);
    expect(login.sent.text).toContain(PASSWORD);
    expect(login.curl).toBe(`curl 'https://api.example.com/login' \\\n  -H 'authorization: Bearer ${BEARER}' \\\n  -H 'content-type: application/json' \\\n  --data-raw '{"user":"ann","password":"${PASSWORD}"}'`);
    expect(harDetails(entries[2]!, 2).received.text).toBe(JSON.stringify({ note: "ü", refresh_token: REFRESH }));
    expect(harDetails(entries[2]!, 2).query).toHaveLength(3);
    expect(harDetails(entries[2]!, 2).curl).not.toContain(":path");
    expect(harDetails(entries[4]!, 4).received).toMatchObject({ text: null, missing: "binary" });
    expect(harDetails(entries[4]!, 4).sent.missing).toBe("none");
    expect(harDetails({}, 0).curl).toBe("curl ''");
  });
});

describe("cleaning", () => {
  it("takes the cookies, the bearer token and the token in the address out, wherever they stand", () => {
    for (const mode of ["mask", "remove"] as const) {
      const { result, har: next } = clean(FULL, { mode });
      for (const secret of SECRETS) expect(opened(result.text), `${mode}: ${secret}`).not.toContain(secret);
      expect(result).toMatchObject({ requests: 5, dropped: 0, left: 0 });
      expect(result.checked).toBeGreaterThanOrEqual(5);
      expect(harProblems(next)).toEqual([]);
      expect(new HarCleaner(next).found().filter(({ kind }) => mode === "remove" && kind !== "body")).toEqual([]);
    }
  });

  it("lists what was found by kind", () => {
    const { found } = clean(FULL);
    const names = (kind: string) => found.filter((f) => f.kind === kind).map(({ name }) => name);
    expect(names("cookie").sort()).toEqual(["lang", "refresh", "sid", "theme"]);
    expect(names("header")).toEqual(["authorization"]);
    expect(names("address")).toEqual(["token"]);
    expect(names("body").sort()).toEqual(["access_token", "csrf-token", "password", "refresh_token"]);
    expect(found.find(({ name }) => name === "token")).toMatchObject({ places: 4, values: 1, first: 2 });
    expect(found.find(({ name }) => name === "sid")).toMatchObject({ places: 2, values: 1, first: 0 });
  });

  it("gives the same value the same number, and leaves everything else as it was", () => {
    const { har: next } = clean(FULL);
    const [page, login, files, script, image] = next.entries.map((e, i) => harDetails(e, i));
    const sid = /sid=(HIDDEN_\d+)/.exec(page!.requestHeaders[0]!.value)![1]!;
    expect(page!.requestHeaders[0]!.value).toMatch(/^sid=HIDDEN_\d+; theme=HIDDEN_\d+$/);
    expect(page!.received.text).toContain(`var s = "${sid}"`);
    const bearer = /^Bearer (HIDDEN_\d+)$/.exec(login!.requestHeaders[0]!.value)![1]!;
    expect(JSON.parse(login!.received.text!)).toEqual({ access_token: bearer, token_type: "Bearer", expires_in: 3600, name: "Ann" });
    expect(login!.responseHeaders[0]!.value).toMatch(/^refresh=HIDDEN_\d+; Path=\/; HttpOnly\nlang=HIDDEN_\d+; Path=\/$/);
    expect(files!.row.url).toMatch(/^https:\/\/api\.example\.com\/files\?page=2&token=HIDDEN_\d+&sort=name$/);
    expect(JSON.parse(files!.received.text!).note).toBe("ü");
    expect(script).toEqual(harDetails(parseHar(FULL).entries[3]!, 3));
    expect(image).toEqual(harDetails(parseHar(FULL).entries[4]!, 4));
  });

  it("removes the header, cookie and parameter as a whole when asked", () => {
    const { har: next } = clean(FULL, { mode: "remove" });
    const [page, login, files] = next.entries.map((e, i) => harDetails(e, i));
    expect(page!.requestHeaders).toEqual([{ name: "user-agent", value: "Test/1.0" }]);
    expect(login!.requestHeaders.map(({ name }) => name)).toEqual(["content-type", "content-length"]);
    expect(login!.responseHeaders).toEqual([]);
    expect(files!.row.url).toBe("https://api.example.com/files?page=2&sort=name");
    expect(files!.query.map(({ name }) => name)).toEqual(["page", "sort"]);
    expect(files!.requestHeaders).toEqual([{ name: "referer", value: "https://shop.example.com/open" }, { name: ":path", value: "/files?page=2&sort=name" }]);
    expect(login!.sent.text).toMatch(/^\{"user":"ann","password":"HIDDEN_\d+"\}$/);
  });

  it("keeps what the visitor wants to keep", () => {
    const { result } = clean(FULL, { keep: ["cookie:theme", "address:token"] });
    expect(result.text).toContain("theme=dark");
    expect(result.text).toContain(ADDRESS_TOKEN);
    expect(result.text).not.toContain(SESSION);
    expect(result.left).toBe(0);
  });

  it("leaves out hosts and the text of bodies", () => {
    const { result, har: next } = clean(FULL, { dropHosts: ["cdn.example.net"], dropBodies: true });
    expect(result).toMatchObject({ requests: 3, dropped: 2 });
    expect(result.text).not.toContain("cdn.example.net");
    expect(next.entries.map((e, i) => harDetails(e, i)).every(({ sent, received }) => sent.text === null && received.text === null)).toBe(true);
    expect(harProblems(next)).toEqual([]);
  });

  it("finds a password in Basic, in an address, in a form, in XML and in JSON inside JSON", () => {
    const secret = (n: number) => `Pass${n}word-x${n}`;
    const inner = JSON.stringify({ deep: JSON.stringify({ password: `${secret(4)}"q\\` }) });
    const text = har(
      { url: "https://example.com/a", ask: { authorization: `Basic ${b64(`ann:${secret(1)}`)}` }, content: { text: `again ${secret(1)}` } },
      { url: `https://ann:${secret(2)}@example.com/b` },
      { method: "POST", url: "https://example.com/c", sent: { mimeType: "application/x-www-form-urlencoded", text: `user=ann&password=${encodeURIComponent(secret(3))}`, params: [{ name: "password", value: secret(3) }] } },
      { method: "POST", url: "https://example.com/d", sent: { mimeType: "application/json", text: inner } },
      { method: "POST", url: "https://example.com/e", sent: { mimeType: "text/xml", text: `<Login><wsse:Password>${secret(5)}</wsse:Password></Login>` } },
      { method: "POST", url: "https://example.com/f", sent: { mimeType: "multipart/form-data", text: `--x\r\nContent-Disposition: form-data; name="password"\r\n\r\n${secret(6)}\r\n--x--` } },
      { url: "https://example.com/g", content: { text: '{"pin":1234,"otp":493817}' } },
      { url: "wss://example.com/h", more: { _webSocketMessages: [{ type: "send", time: 1, opcode: 1, data: JSON.stringify({ auth_token: secret(8) }) }] } },
    );
    for (const mode of ["mask", "remove"] as const) {
      const { result, har: next } = clean(text, { mode });
      for (const n of [1, 2, 3, 4, 5, 6, 8]) expect(opened(result.text), `${mode} ${n}`).not.toContain(secret(n));
      expect(result.text).not.toContain("493817");
      expect(result.left).toBe(0);
      const deep = JSON.parse(harDetails(next.entries[3]!, 3).sent.text!) as { deep: string };
      expect(JSON.parse(deep.deep)).toEqual({ password: expect.stringMatching(/^HIDDEN_\d+$/) });
    }
    expect(clean(text).har.entries.map((e, i) => harDetails(e, i).row.url)[1]).toMatch(/^https:\/\/ann:HIDDEN_\d+@example\.com\/b$/);
    expect(clean(text, { mode: "remove" }).har.entries.map((e, i) => harDetails(e, i).row.url)[1]).toBe("https://example.com/b");
  });

  it("does not take everyday values out of the rest of the file", () => {
    const text = har({ url: "https://www.example.com/start?lang=english", cookies: { landing: "https://www.example.com/start", host: "www.example.com", zone: "Europe/Amsterdam", theme: "light" }, content: { text: '{"zone":"Europe/Amsterdam","theme":"light","token_type":"bearer","tokenCount":12345}' } });
    const { har: next } = clean(text);
    const details = harDetails(next.entries[0]!, 0);
    expect(details.row.url).toBe("https://www.example.com/start?lang=english");
    expect(details.received.text).toBe('{"zone":"Europe/Amsterdam","theme":"light","token_type":"bearer","tokenCount":12345}');
  });

  it("changes nothing in a file without secrets, and keeps odd names", () => {
    const plain = `{"log":{"version":"1.2","creator":{"name":"T","version":"1"},"entries":[],"__proto__":{"a":1},"_x":null}}`;
    const { result, found } = clean(plain);
    expect(found).toEqual([]);
    expect(result).toMatchObject({ changes: 0, checked: 0, left: 0 });
    expect(result.text).toBe(plain);
  });

  it("writes the file the way it came, so that it does not grow", () => {
    const har = { log: { version: "1.2", creator: {}, entries: [{ request: { url: "https://a.example/?token=abcdefgh1234" }, response: {} }] } };
    for (const indent of ["", "  ", "\t"]) expect(clean(JSON.stringify(har, null, indent)).result.text).toBe(JSON.stringify(har, null, indent).replace("abcdefgh1234", "HIDDEN_1"));
  });

  it("copes with half of a letter pair in a value", () => {
    const secret = "abcdefgh\ud83dijkl";
    const har = { log: { version: "1.2", creator: {}, entries: [{ request: { method: "GET", url: "https://a.example/", headers: [{ name: "x-api-key", value: secret }] }, response: { status: 200, headers: [], content: {} } }] } };
    const { found, result } = clean(JSON.stringify(har));
    expect(found).toHaveLength(1);
    expect(result.text).not.toContain("abcdefgh");
  });

  it("stays quick with many requests and with hostile bodies", () => {
    const many = har(...Array.from({ length: 2000 }, (_, i) => ({ url: `https://example.com/${i}?token=${mixed(20, i % 50)}${i}`, ask: { cookie: `sid=${SESSION}; n=${mixed(12, i % 40)}${i}` }, content: { text: JSON.stringify({ id: i, access_token: `${mixed(30, i % 60)}${i}`, text: "word ".repeat(60) }) } })));
    const hostile = har(...["\\", '"', '\\"', '"a":"', "<input ", "name=", "https://", '\\"token\\":\\"', "&token=", "<a>", 'name="token"\r\n'].map((part) => ({ url: "https://example.com/", content: { text: part.repeat(200_000 / part.length) } })));
    for (const text of [many, hostile]) {
      const start = performance.now();
      expect(clean(text).result.left).toBe(0);
      expect(performance.now() - start).toBeLessThan(8000);
    }
  });
});
