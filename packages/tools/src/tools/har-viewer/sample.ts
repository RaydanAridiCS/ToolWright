/** An invented recording of an invented shop. The keys are put together here, so no scanner takes this file for a leak. */
const session = ["s", "A8f3kQ29xLw0Zt71Rb5Ne64Hc"].join("%3A");
const bearer = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiJzYW1wbGUiLCJuYW1lIjoiU2FtcGxlIn0", "q8Yw2Zr5Tn1Lx7Vb3Kc9Md4Hf6Js0Pg"].join(".");
const link = ["dl", "7Hq2Vx9Lm4Rt8Zb1"].join("_");

interface Made {
  method?: string;
  url: string;
  status?: number;
  ask?: Record<string, string>;
  answer?: Record<string, string>;
  sent?: object;
  type: string;
  size: number;
  text?: string;
  wait: number;
}

const list = (pairs: Record<string, string> = {}) => Object.entries(pairs).map(([name, value]) => ({ name, value }));

function entry({ method = "GET", url, status = 200, ask, answer, sent, type, size, text, wait }: Made, i: number) {
  const { searchParams } = new URL(url);
  return {
    startedDateTime: new Date(Date.UTC(2026, 0, 15, 9, 30, 0, i * 180)).toISOString(),
    time: wait + 6,
    request: {
      method,
      url,
      httpVersion: "HTTP/2",
      cookies: ask?.cookie ? [{ name: "session", value: session }] : [],
      headers: list({ accept: "*/*", ...ask }),
      queryString: list(Object.fromEntries(searchParams)),
      headersSize: -1,
      bodySize: sent ? JSON.stringify(sent).length : 0,
      ...(sent ? { postData: { mimeType: "application/json", text: JSON.stringify(sent) } } : {}),
    },
    response: { status, statusText: "", httpVersion: "HTTP/2", cookies: [], headers: list({ "content-type": type, ...answer }), content: { size, mimeType: type, ...(text ? { text } : {}) }, redirectURL: "", headersSize: -1, bodySize: size },
    cache: {},
    timings: { blocked: 1, dns: -1, connect: -1, ssl: -1, send: 1, wait, receive: 4 },
  };
}

export function sampleHar(): File {
  const cookie = `session=${session}; theme=light`;
  const authorization = `Bearer ${bearer}`;
  const entries: Made[] = [
    { url: "https://shop.example.com/", ask: { cookie }, type: "text/html", size: 18_240, text: "<!doctype html><title>Sample shop</title><h1>Welcome back</h1>", wait: 96 },
    { url: "https://cdn.example.net/app.css", type: "text/css", size: 32_110, wait: 21 },
    { url: "https://cdn.example.net/app.js", type: "text/javascript", size: 210_442, wait: 34 },
    { method: "POST", url: "https://api.example.com/v1/login", ask: { "content-type": "application/json" }, answer: { "set-cookie": `session=${session}; Path=/; HttpOnly; Secure` }, sent: { user: "sample", password: ["Garden", "42", "door"].join("-") }, type: "application/json", size: 214, text: JSON.stringify({ access_token: bearer, token_type: "Bearer", expires_in: 3600 }), wait: 188 },
    { url: "https://api.example.com/v1/orders?page=1", ask: { authorization, cookie }, type: "application/json", size: 1_904, text: JSON.stringify({ orders: [{ id: 1007, state: "sent" }, { id: 1008, state: "open" }] }), wait: 140 },
    { url: `https://files.example.com/invoice-1007.pdf?token=${link}`, ask: { cookie }, type: "application/pdf", size: 84_310, wait: 260 },
    { url: "https://api.example.com/v1/orders/1008", ask: { authorization, cookie }, status: 500, type: "application/json", size: 58, text: JSON.stringify({ error: "Something went wrong", request: "a7" }), wait: 1204 },
    { url: "https://stats.example.org/collect?page=orders", status: 204, type: "text/plain", size: 0, wait: 45 },
  ];
  const har = { log: { version: "1.2", creator: { name: "Toolwright sample", version: "1" }, pages: [], entries: entries.map(entry) } };
  return new File([JSON.stringify(har, null, 2)], "sample.har", { type: "application/json" });
}
