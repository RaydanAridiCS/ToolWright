#!/usr/bin/env node
/**
 * Measures whether online PDF and image tools send the visitor's file to a server (task 002, guide
 * /guides/which-online-tools-upload-your-files). Writes one `<site>-<job>.png` and `<site>-<job>.json` per row, plus
 * `results.json`, into docs/research/upload-test/. The PNG shows the network counts and the page's visible text, not
 * the page itself; a plain screenshot of each page goes to the git-ignored test-results/upload-test-pages/.
 *
 *   node scripts/upload-test.mjs                      # every site and job
 *   node scripts/upload-test.mjs --only smallpdf,pdf24 --job compress-pdf --headed
 *
 * How it measures: every browser connection goes through a small local proxy that counts the bytes the browser sends
 * to each host. The proxy never decrypts anything; it only counts what passes through each tunnel. A row counts as an
 * upload when one host received at least the size of one test file after the file was chosen. Each row runs in a new
 * browser profile, declines cookies where a button for it is found, and creates no account.
 *
 * The test files are generated (no personal data) and kept in docs/research/upload-test/fixtures/ so anyone can repeat
 * the test by hand with the same files.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "docs", "research", "upload-test");
const fixtures = join(out, "fixtures");
mkdirSync(fixtures, { recursive: true });

const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const only = argValue("--only")?.split(",");
const onlyJob = argValue("--job");
const headed = args.includes("--headed");
// Screenshots of the tested pages, for the person running the test. test-results/ is git-ignored.
const privateShots = argValue("--shots") ?? join(root, "test-results", "upload-test-pages");
const today = new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------------------------------------------------------
// Test files

/** Deterministic pseudo-random numbers, so the test files are reproducible. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

async function makeFixtures() {
  // sharp comes in through Next.js and pdf-lib through packages/core; neither resolves from the repo root under pnpm.
  const fromWeb = createRequire(join(root, "apps", "web", "package.json"));
  const sharp = createRequire(fromWeb.resolve("next/package.json"))("sharp");
  const { PDFDocument, StandardFonts } = createRequire(join(root, "packages", "core", "package.json"))("pdf-lib");

  /** A photo-like picture: smooth colour fields plus grain, so compressors have real work to do. */
  const photo = async (width, height, seed, quality) => {
    const random = rng(seed);
    const cell = 16;
    const gw = Math.ceil(width / cell) + 1;
    const gh = Math.ceil(height / cell) + 1;
    const coarse = Buffer.alloc(gw * gh * 3);
    for (let i = 0; i < coarse.length; i++) coarse[i] = Math.floor(random() * 256);
    const smooth = await sharp(coarse, { raw: { width: gw, height: gh, channels: 3 } }).resize(width, height, { kernel: "cubic" }).raw().toBuffer();
    for (let i = 0; i < smooth.length; i++) smooth[i] = Math.max(0, Math.min(255, smooth[i] + Math.floor((random() - 0.5) * 24)));
    return sharp(smooth, { raw: { width, height, channels: 3 } }).jpeg({ quality }).toBuffer();
  };

  const pdf = async (name, seed) => {
    const doc = await PDFDocument.create();
    doc.setTitle(`Toolwright upload test ${name}`);
    doc.setAuthor("Toolwright");
    doc.setCreationDate(new Date("2026-12-14T00:00:00Z"));
    doc.setModificationDate(new Date("2026-12-14T00:00:00Z"));
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let p = 1; p <= 2; p++) {
      const page = doc.addPage([595, 842]);
      page.drawText(`Toolwright upload test, file ${name}, page ${p} of 2`, { x: 50, y: 790, size: 16, font });
      page.drawText("A generated test file. It contains no personal data.", { x: 50, y: 766, size: 11, font });
      const image = await doc.embedJpg(await photo(1200, 900, seed * 10 + p, 90));
      page.drawImage(image, { x: 50, y: 300, width: 495, height: 371 });
    }
    return Buffer.from(await doc.save({ useObjectStreams: false }));
  };

  const files = {
    "upload-test-a.pdf": () => pdf("A", 1),
    "upload-test-b.pdf": () => pdf("B", 2),
    "upload-test.jpg": () => photo(1600, 1200, 3, 90),
  };
  for (const [name, make] of Object.entries(files)) {
    const path = join(fixtures, name);
    if (!existsSync(path)) writeFileSync(path, await make());
  }
}

await makeFixtures();
const fixture = (name) => join(fixtures, name);
const FILES = {
  "compress-pdf": [fixture("upload-test-a.pdf")],
  "merge-pdf": [fixture("upload-test-a.pdf"), fixture("upload-test-b.pdf")],
  "compress-jpg": [fixture("upload-test.jpg")],
};

// ---------------------------------------------------------------------------------------------------------------
// Sites. `action` is the button pressed after the files are chosen, when the page has one.

const SITES = [
  { id: "toolwright", name: "Toolwright", jobs: {
    "compress-pdf": { url: "https://toolwright.com/tools/compress-pdf", action: /^compress/i },
    "merge-pdf": { url: "https://toolwright.com/tools/merge-pdf", action: /^merge/i },
    "compress-jpg": { url: "https://toolwright.com/tools/image-compressor" },
  } },
  { id: "adobe", name: "Adobe Acrobat online", jobs: {
    "compress-pdf": { url: "https://www.adobe.com/acrobat/online/compress-pdf.html", action: /^compress/i },
    "merge-pdf": { url: "https://www.adobe.com/acrobat/online/merge-pdf.html", action: /^(merge|combine)/i },
  } },
  { id: "smallpdf", name: "Smallpdf", jobs: {
    "compress-pdf": { url: "https://smallpdf.com/compress-pdf", action: /^compress/i },
    "merge-pdf": { url: "https://smallpdf.com/merge-pdf", action: /^(merge|finish)/i },
  } },
  { id: "ilovepdf", name: "iLovePDF", jobs: {
    "compress-pdf": { url: "https://www.ilovepdf.com/compress_pdf", action: /^compress pdf/i },
    "merge-pdf": { url: "https://www.ilovepdf.com/merge_pdf", action: /^merge pdf/i },
  } },
  { id: "iloveimg", name: "iLoveIMG", jobs: {
    "compress-jpg": { url: "https://www.iloveimg.com/compress-image", action: /^compress image/i },
  } },
  { id: "pdf24", name: "PDF24 Tools", jobs: {
    "compress-pdf": { url: "https://tools.pdf24.org/en/compress-pdf", action: /^compress/i },
    "merge-pdf": { url: "https://tools.pdf24.org/en/merge-pdf", action: /^merge/i },
    "compress-jpg": { url: "https://tools.pdf24.org/en/compress-images", action: /^compress/i },
  } },
  { id: "sejda", name: "Sejda", jobs: {
    "compress-pdf": { url: "https://www.sejda.com/compress-pdf", action: /^compress/i },
    "merge-pdf": { url: "https://www.sejda.com/merge-pdf", action: /^merge/i },
  } },
  { id: "pdfgear", name: "PDFgear online", jobs: {
    "compress-pdf": { url: "https://www.pdfgear.com/compress-pdf/", action: /^\s*compress\s*$/i },
    "merge-pdf": { url: "https://www.pdfgear.com/merge-pdf/", action: /^\s*export\s*$/i },
  } },
  { id: "pdf2go", name: "PDF2Go", jobs: {
    "compress-pdf": { url: "https://www.pdf2go.com/compress-pdf", action: /^start/i },
    "merge-pdf": { url: "https://www.pdf2go.com/merge-pdf", action: /^start/i },
  } },
  { id: "sodapdf", name: "Soda PDF online", jobs: {
    "compress-pdf": { url: "https://www.sodapdf.com/compress-pdf/", action: /^compress/i },
    "merge-pdf": { url: "https://www.sodapdf.com/pdf-merge/", action: /^merge/i },
  } },
  { id: "freeconvert", name: "FreeConvert", jobs: {
    "compress-pdf": { url: "https://www.freeconvert.com/compress-pdf", action: /^compress (now|pdf)/i },
    "compress-jpg": { url: "https://www.freeconvert.com/compress-jpeg", action: /^compress (now|jpeg)/i },
  } },
  { id: "tinypng", name: "TinyPNG", jobs: {
    "compress-jpg": { url: "https://tinypng.com/" },
  } },
  { id: "compressjpeg", name: "CompressJPEG", jobs: {
    "compress-jpg": { url: "https://compressjpeg.com/", action: /^\s*compress\s*$/i },
  } },
  { id: "imagecompressor", name: "Optimizilla (imagecompressor.com)", jobs: {
    "compress-jpg": { url: "https://imagecompressor.com/", action: /^\s*compress\s*$/i },
  } },
  { id: "compressorio", name: "Compressor.io", jobs: {
    "compress-jpg": { url: "https://compressor.io/" },
  } },
  { id: "squoosh", name: "Squoosh", jobs: {
    "compress-jpg": { url: "https://squoosh.app/" },
  } },
];

// ---------------------------------------------------------------------------------------------------------------
// Byte-counting proxy (HTTP CONNECT only). Counts bytes from the browser to each host; never decrypts.

const sent = new Map();
const proxy = net.createServer((client) => {
  client.once("data", (head) => {
    const line = head.toString("latin1").split("\r\n")[0];
    const match = /^CONNECT ([^\s:]+):(\d+) HTTP/.exec(line);
    if (!match) {
      client.end("HTTP/1.1 501 Not Implemented\r\n\r\n");
      return;
    }
    const [, host, port] = match;
    const upstream = net.connect(Number(port), host, () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      client.on("data", (chunk) => sent.set(host, (sent.get(host) ?? 0) + chunk.length));
      client.pipe(upstream);
      upstream.pipe(client);
    });
    const close = () => {
      client.destroy();
      upstream.destroy();
    };
    upstream.on("error", close);
    client.on("error", close);
  });
});
await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
const proxyPort = proxy.address().port;

// ---------------------------------------------------------------------------------------------------------------
// One row

const DECLINE = /^(reject all|reject|decline|deny|deny all|refuse|refuse all|only necessary|necessary only|use necessary cookies only|reject non-essential|continue without accepting|disagree)\b/i;

async function declineCookies(page) {
  for (const frame of page.frames()) {
    const button = frame.getByRole("button", { name: DECLINE }).first();
    if (await button.isVisible().catch(() => false)) {
      await button.click({ timeout: 3000 }).catch(() => {});
      return true;
    }
  }
  return false;
}

async function chooseFiles(page, files, notes, config) {
  for (const frame of page.frames()) {
    const inputs = frame.locator(config.input ?? "input[type=file]");
    const count = await inputs.count().catch(() => 0);
    for (let i = 0; i < count; i++) {
      const input = inputs.nth(i);
      const multiple = await input.evaluate((el) => el.multiple).catch(() => false);
      try {
        await input.setInputFiles(multiple ? files : files.slice(0, 1));
        if (!multiple && files.length > 1) notes.push("the file input takes one file, so only the first file was chosen");
        return true;
      } catch {
        // try the next input
      }
    }
  }
  for (const frame of page.frames()) {
    const opener = frame.getByRole("button", { name: config.opener ?? /select|choose|upload|add file|browse/i }).first();
    if (await opener.isVisible().catch(() => false)) {
      const chooser = page.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null);
      await opener.click().catch(() => {});
      const fc = await chooser;
      if (fc) {
        await fc.setFiles(fc.isMultiple() ? files : files.slice(0, 1));
        if (!fc.isMultiple() && files.length > 1) notes.push("the file picker takes one file, so only the first file was chosen");
        return true;
      }
    }
  }
  return false;
}

const snapshot = () => new Map(sent);
function delta(before) {
  const result = {};
  for (const [host, bytes] of sent) {
    const d = bytes - (before.get(host) ?? 0);
    if (d > 0) result[host] = d;
  }
  return Object.fromEntries(Object.entries(result).sort((a, b) => b[1] - a[1]));
}

async function runRow(browser, site, job, config) {
  const files = FILES[job];
  const smallest = Math.min(...files.map((f) => statSync(f).size));
  const notes = [];
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    locale: "en-US",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  });
  const requests = [];
  let fileChosenAt = Infinity;
  context.on("request", (req) => {
    if (!["POST", "PUT", "PATCH"].includes(req.method())) return;
    const url = new URL(req.url());
    requests.push({ t: Date.now(), afterFileChosen: Date.now() >= fileChosenAt, method: req.method(), host: url.host, path: url.pathname.slice(0, 80), type: req.resourceType() });
  });
  const page = await context.newPage();
  let loaded = true;
  try {
    await page.goto(config.url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  } catch (error) {
    loaded = false;
    notes.push(`page did not load: ${String(error.message).split("\n")[0]}`);
  }
  if (loaded && (await declineCookies(page))) notes.push("declined cookies");
  await page.waitForTimeout(1500);
  if (loaded && (await declineCookies(page))) notes.push("declined cookies (second banner)");

  const before = snapshot();
  fileChosenAt = Date.now();
  const chosen = loaded && (await chooseFiles(page, files, notes, config));
  if (loaded && !chosen) notes.push("no file input found");
  let pressed = false;
  if (chosen) {
    await page.waitForTimeout(8000);
    if (await declineCookies(page)) notes.push("declined cookies (after choosing the file)");
    if (config.action) {
      const candidates = [page.getByRole("button", { name: config.action }), page.getByRole("link", { name: config.action }), page.getByText(config.action)];
      for (const candidate of candidates) {
        const target = candidate.first();
        if (await target.isVisible().catch(() => false)) {
          pressed = await target.click({ timeout: 5000 }).then(() => true).catch(() => false);
          if (pressed) break;
        }
      }
      if (!pressed) notes.push("action button not found or not clickable");
    }
    // Wait until the bytes stop moving, at most 60 seconds.
    let last = -1;
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(5000);
      const total = Object.values(delta(before)).reduce((a, b) => a + b, 0);
      if (total === last) break;
      last = total;
    }
  }
  const afterChoice = delta(before);
  const hostsOverFileSize = Object.entries(afterChoice).filter(([, bytes]) => bytes >= smallest).map(([host]) => host);
  const uploaded = chosen ? hostsOverFileSize.length > 0 : null;
  // The visible words at the end show whether a sign-in wall, limit or watermark notice appeared. A screenshot of the
  // page goes to a private folder only: tracked evidence holds no other company's logos or screenshots.
  const visibleText = loaded ? await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 3000)).catch(() => "") : "";
  mkdirSync(privateShots, { recursive: true });
  await page.screenshot({ path: join(privateShots, `${site.id}-${job}.png`), timeout: 15000 }).catch(() => {});
  await context.close();

  const row = {
    site: site.id,
    name: site.name,
    job,
    url: config.url,
    date: today,
    filesChosen: chosen ? files.map((f) => `${f.split(/[\\/]/).pop()} (${statSync(f).size} bytes)`) : [],
    actionPressed: pressed,
    browser: headed ? "Chromium, visible window" : "Chromium, headless",
    uploaded,
    hostsOverFileSize,
    bytesSentAfterFileChosen: afterChoice,
    smallestFileBytes: smallest,
    writeRequestsAfterFileChosen: requests.filter((r) => r.afterFileChosen).map(({ t: _t, afterFileChosen: _a, ...r }) => r),
    notes,
    visibleTextAtEnd: visibleText,
  };
  writeFileSync(join(out, `${site.id}-${job}.json`), `${JSON.stringify(row, null, 2)}\n`);
  await renderEvidence(browser, row);
  return row;
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function renderEvidence(browser, row) {
  const hosts = Object.entries(row.bytesSentAfterFileChosen).slice(0, 12)
    .map(([h, b]) => `<tr><td>${escapeHtml(h)}</td><td class="n">${b.toLocaleString("en-US")}</td></tr>`).join("");
  // Requests to the hosts that received a file's worth of bytes come first, so the upload request is on the image.
  const overHost = (r) => row.hostsOverFileSize.includes(r.host);
  const writes = [...row.writeRequestsAfterFileChosen.filter(overHost), ...row.writeRequestsAfterFileChosen.filter((r) => !overHost(r))].slice(0, 25)
    .map((r) => `<tr><td>${r.method}</td><td>${escapeHtml(r.host)}</td><td>${escapeHtml(r.path)}</td><td>${r.type}</td></tr>`).join("");
  const verdict = row.uploaded === null
    ? "not tested (see notes)"
    : row.uploaded
      ? `at least one test file's worth of bytes went to ${row.hostsOverFileSize.join(", ")}`
      : "no host received as many bytes as the smallest test file";
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{font:14px/1.4 system-ui,sans-serif;margin:16px;color:#111;background:#fff;width:1366px}
    h1{font-size:18px;margin:0 0 4px} p{margin:2px 0} table{border-collapse:collapse;margin:8px 0}
    td,th{border:1px solid #999;padding:2px 6px;text-align:left} .n{text-align:right} .t{max-width:1000px;font-size:12px;color:#333}
  </style>
  <h1>${escapeHtml(row.name)}: ${row.job} (${row.date})</h1>
  <p>${escapeHtml(row.url)}</p>
  <p><b>Result:</b> ${escapeHtml(verdict)}. Smallest test file: ${row.smallestFileBytes.toLocaleString("en-US")} bytes.</p>
  <p>Files chosen: ${escapeHtml(row.filesChosen.join(", ") || "none")}. Action button pressed: ${row.actionPressed ? "yes" : "no"}. Browser: ${row.browser}.</p>
  <p>Notes: ${escapeHtml(row.notes.join("; ") || "none")}</p>
  <p><b>Bytes the browser sent to each host after the file was chosen</b> (counted by a local proxy, includes TLS overhead)</p>
  <table><tr><th>Host</th><th>Bytes sent</th></tr>${hosts || "<tr><td colspan=2>none</td></tr>"}</table>
  <p><b>POST, PUT and PATCH requests after the file was chosen</b> (first 25, those to the hosts above the file size first, query strings removed)</p>
  <table><tr><th>Method</th><th>Host</th><th>Path</th><th>Type</th></tr>${writes || "<tr><td colspan=4>none</td></tr>"}</table>
  <p><b>Text visible on the page at the end of the run</b> (first 1,200 characters; the full text is in the JSON file)</p>
  <p class="t">${escapeHtml(row.visibleTextAtEnd.slice(0, 1200) || "none")}</p>`;
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, offline: true });
  const page = await context.newPage();
  await page.setContent(html);
  await page.screenshot({ path: join(out, `${row.site}-${row.job}.png`), fullPage: true });
  await context.close();
}

// ---------------------------------------------------------------------------------------------------------------

const resultsPath = join(out, "results.json");
const results = existsSync(resultsPath) ? JSON.parse(readFileSync(resultsPath, "utf8")) : [];
const browser = await chromium.launch({ headless: !headed, proxy: { server: `http://127.0.0.1:${proxyPort}` }, args: ["--disable-quic"] });
try {
  for (const site of SITES) {
    if (only && !only.includes(site.id)) continue;
    for (const [job, config] of Object.entries(site.jobs)) {
      if (onlyJob && job !== onlyJob) continue;
      process.stdout.write(`${site.id} ${job}: `);
      const row = await runRow(browser, site, job, config).catch((error) => {
        console.log(`failed: ${error.message}`);
        return null;
      });
      if (!row) continue;
      console.log(`${row.uploaded === null ? "not tested" : row.uploaded ? `bytes over file size to ${row.hostsOverFileSize.join(", ")}` : "not uploaded"}${row.notes.length ? ` (${row.notes.join("; ")})` : ""}`);
      const summary = { site: row.site, name: row.name, job: row.job, date: row.date, browser: row.browser, uploaded: row.uploaded, hostsOverFileSize: row.hostsOverFileSize, notes: row.notes };
      const i = results.findIndex((r) => r.site === row.site && r.job === row.job);
      if (i === -1) results.push(summary);
      else results[i] = summary;
    }
  }
} finally {
  await browser.close();
  proxy.close();
  writeFileSync(resultsPath, `${JSON.stringify(results, null, 2)}\n`);
}
