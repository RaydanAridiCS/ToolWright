#!/usr/bin/env node
/**
 * A local forwarder for testing the production build in Playwright's WebKit.
 *
 * The site sends `upgrade-insecure-requests` in its content security policy and a Strict-Transport-Security header. Chrome
 * and Firefox let `http://localhost` through; WebKit upgrades every script and stylesheet request to https, finds nothing
 * there and loads no scripts at all, so every test fails before it starts. This forwarder sits in front of the running
 * site, drops those two things from the response headers, and changes nothing else. It is for tests only: never put it in
 * front of a public host.
 *
 *   node scripts/e2e-forwarder.mjs [listenPort] [targetPort]      defaults: 3219 -> 3218
 *
 * Then point the tests at the listening port: `E2E_BASE_URL=http://localhost:3219` (see docs/testing.md).
 */
import http from "node:http";

const listenPort = Number(process.argv[2] ?? 3219);
const targetPort = Number(process.argv[3] ?? 3218);
if (!Number.isInteger(listenPort) || !Number.isInteger(targetPort)) {
  console.error("Usage: node scripts/e2e-forwarder.mjs [listenPort] [targetPort]");
  process.exit(1);
}

/** Removes the `upgrade-insecure-requests` directive from a policy, keeping every other directive. */
function stripUpgrade(policy) {
  return policy
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "" && part.toLowerCase() !== "upgrade-insecure-requests")
    .join("; ");
}

const server = http.createServer((req, res) => {
  const upstream = http.request(
    { host: "127.0.0.1", port: targetPort, method: req.method, path: req.url, headers: req.headers },
    (up) => {
      const headers = { ...up.headers };
      delete headers["strict-transport-security"];
      for (const name of ["content-security-policy", "content-security-policy-report-only"]) {
        const value = headers[name];
        if (typeof value === "string") headers[name] = stripUpgrade(value);
      }
      res.writeHead(up.statusCode ?? 502, up.statusMessage, headers);
      up.pipe(res);
    },
  );
  upstream.on("error", (err) => {
    res.writeHead(502, { "content-type": "text/plain" });
    res.end(`The forwarder could not reach the site on port ${targetPort}: ${err.message}`);
  });
  req.pipe(upstream);
});

server.listen(listenPort, "127.0.0.1", () => {
  console.log(`Forwarding http://localhost:${listenPort} to http://localhost:${targetPort} without upgrade-insecure-requests and Strict-Transport-Security.`);
});
