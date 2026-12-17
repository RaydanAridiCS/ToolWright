/* Toolwright service worker: makes tools you have opened work offline.
 *  - Build assets and the files some tools load on first use (PDF.js, OCR engine and languages, HEIC decoder, fonts):
 *    cache-first. /_next/static is content-hashed; the other folders are not, so bump CACHE_VERSION when one changes.
 *  - Page navigations: network-first, falling back to the saved page, then to /offline.html.
 *  - A page also asks to be saved once it has loaded ("save-page", sent by components/service-worker.tsx). That covers
 *    pages reached by a link inside the site, and the first visit, when this worker was not in control yet.
 *  - API calls, other sites and non-GET requests are never cached. Page addresses are saved without "?" and "#" parts.
 * Bump CACHE_VERSION to invalidate everything: "activate" deletes the caches of every other version.
 */
const CACHE_VERSION = "v2";
const STATIC_CACHE = `toolwright-static-${CACHE_VERSION}`;
const PAGE_CACHE = `toolwright-pages-${CACHE_VERSION}`;
/** For each saved page, the list of files it used, so that trimming never takes a file away from a saved page. */
const LIST_CACHE = `toolwright-lists-${CACHE_VERSION}`;
const CACHES = [STATIC_CACHE, PAGE_CACHE, LIST_CACHE];
const OFFLINE_URL = "/offline.html";

const MAX_PAGES = 40;
const MAX_FILES = 400;
/** A page saved this recently is not downloaded again when it is opened by a link. */
const FRESH_MS = 60 * 60 * 1000;

const ON_DEMAND = /^\/(?:pdfjs|ocr|heic|fonts)\//;
/** The OCR engine keeps its language files in the browser's database itself, so they are not stored twice. */
const KEPT_ELSEWHERE = "/ocr/lang/";
const isAsset = (path) => path.startsWith("/_next/static/") || (ON_DEMAND.test(path) && !path.startsWith(KEPT_ELSEWHERE)) || /\.(?:js|css|woff2?|png|svg|ico|webmanifest|wasm)$/.test(path);
const isPage = (path) => path.startsWith("/") && !path.startsWith("/api/") && !path.startsWith("/_next/") && !ON_DEMAND.test(path) && !isAsset(path);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGE_CACHE).then((cache) => cache.add(OFFLINE_URL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("toolwright-") && !CACHES.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!url.search && isPage(url.pathname) && isHtml(response)) save(event, putPage(url.pathname, response.clone()));
          return response;
        })
        .catch(async () => (await caches.match(url.pathname, { cacheName: PAGE_CACHE })) || (await caches.match(OFFLINE_URL)) || Response.error()),
    );
    return;
  }

  if (isAsset(url.pathname)) {
    event.respondWith(
      caches.match(url.pathname, { cacheName: STATIC_CACHE, ignoreVary: true }).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.status === 200) {
              const copy = plain(response.clone());
              save(event, caches.open(STATIC_CACHE).then((cache) => cache.put(url.pathname, copy)));
            }
            return response;
          }),
      ),
    );
  }
});

/** Saving is a bonus: a full disk or a lost connection must not break the page. */
const ignore = () => undefined;

/** What is being saved right now. /your-data waits for it before it deletes, so nothing comes back afterwards. */
const saving = new Set();
function save(event, work) {
  const done = work.catch(ignore).finally(() => saving.delete(done));
  saving.add(done);
  event.waitUntil(done);
}

const isHtml = (response) => response.ok && !response.redirected && (response.headers.get("content-type") || "").includes("text/html");

/**
 * A copy without the address it came from. A browser keeps the part after "#" with a response it saves, and that part is
 * the visitor's own input on a tool page. It also starts every tool's worker from one shared file with the worker's name
 * after the "#", so a saved response with its address attached would start the wrong worker.
 */
const plain = (response) => new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers });

function putPage(path, response) {
  return caches.open(PAGE_CACHE).then((cache) => cache.put(path, plain(response)));
}

// One save at a time, so two tabs cannot overwrite each other's lists.
let queue = Promise.resolve();

self.addEventListener("message", (event) => {
  const message = event.data;
  if (message && message.type === "when-saved") {
    event.waitUntil(Promise.all(saving).then(() => event.ports[0]?.postMessage("saved")));
    return;
  }
  if (!message || message.type !== "save-page" || typeof message.path !== "string" || !Array.isArray(message.files) || !isPage(message.path)) return;
  queue = queue.then(() => savePage(message.path, message.files)).catch(ignore);
  save(event, queue);
});

async function savePage(path, files) {
  const [pages, lists, statics] = await Promise.all([caches.open(PAGE_CACHE), caches.open(LIST_CACHE), caches.open(STATIC_CACHE)]);
  let page = await pages.match(path);
  const savedAt = page ? Date.parse(page.headers.get("date") || "") : NaN;
  if (!(Date.now() - savedAt < FRESH_MS)) {
    const response = await fetch(path, { headers: { accept: "text/html" } });
    if (isHtml(response)) {
      page = response.clone();
      await pages.put(path, plain(response));
    }
  }
  if (!page) return;

  // The files the open page has used, and the ones the saved HTML asks for, which can belong to a newer version.
  const inHtml = (await page.clone().text()).match(/\/_next\/static\/[\w./~-]+?\.(?:js|css|woff2)/g) || [];
  const known = await lists.match(path);
  const earlier = known ? await known.json() : [];
  const used = files.filter((file) => typeof file === "string" && isAsset(file));
  const list = [...new Set([...inHtml, ...used, ...earlier])];
  await Promise.all(
    list.map(async (file) => {
      if (await statics.match(file)) return;
      const response = await fetch(file);
      if (response.status === 200) await statics.put(file, plain(response));
    }).map((saved) => saved.catch(ignore)),
  );
  await lists.put(path, new Response(JSON.stringify(list), { headers: { "content-type": "application/json" } }));
  await trim(pages, lists, statics);
}

/** Keeps the newest pages. Files go only when there are many, and only if no saved page uses them. */
async function trim(pages, lists, statics) {
  const saved = (await pages.keys()).map((request) => new URL(request.url).pathname).filter((path) => path !== OFFLINE_URL);
  for (const path of saved.slice(0, Math.max(0, saved.length - MAX_PAGES))) await Promise.all([pages.delete(path), lists.delete(path)]);

  const stored = await statics.keys();
  if (stored.length <= MAX_FILES) return;
  const keep = new Set();
  for (const request of await lists.keys()) for (const file of await (await lists.match(request)).json()) keep.add(file);
  for (const request of stored) {
    const path = new URL(request.url).pathname;
    if (!keep.has(path) && !ON_DEMAND.test(path)) await statics.delete(request);
  }
}
