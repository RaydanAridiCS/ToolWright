#!/usr/bin/env node
/**
 * Maintainer script: checks each external claim in apps/web/src/content/comparisons.ts against its cited
 * sourceUrl and reports claims whose key phrases are no longer present on the fetched page.
 *
 * Run by hand only; never import from the site or run in CI.
 *
 *   node scripts/check-comparison-sources.mjs
 *   node scripts/check-comparison-sources.mjs --competitor ilovepdf
 *   node scripts/check-comparison-sources.mjs --json
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_COMPARISONS_PATH = join(root, "apps/web/src/content/comparisons.ts");
const DEFAULT_SITE_REPO = "https://github.com/RaydanAridiCS/toolwright";
const TIMEOUT_MS = 20_000;
const USER_AGENT = "ToolwrightSourceCheck/1.0 (+https://toolwright.com)";

const ENTITY_MAP = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
};

const STOP_CAPS = new Set([
  "The",
  "Some",
  "FAQ",
  "Online",
  "Web",
  "Not",
  "Lists",
  "Terms",
  "Home",
  "Paid",
  "Both",
  "Merge",
  "PDF",
  "Reader",
  "Maker",
  "Service",
  "Toolwright",
]);

const DOMAIN_TERMS = [
  "ad-free",
  "watermark",
  "watermarks",
  "daily download",
  "strong compression",
  "background removal",
  "background removals",
  "deleted",
  "encrypted",
  "encryption",
  "unlimited",
  "offline",
  "sign in",
];

const NUMBER_WORD_DIGITS = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
};

/** Evaluates static TypeScript literals from `RAW_COMPARISON_DATA` without executing imports. */
function evalStaticNode(node, env) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isIdentifier(node)) return env[node.text];
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
    const obj = env[node.expression.text];
    if (obj && typeof obj === "object") return obj[node.name.text];
  }
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    return evalStaticNode(node.expression, env);
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((el) => evalStaticNode(el, env));
  if (ts.isObjectLiteralExpression(node)) {
    const out = {};
    for (const prop of node.properties) {
      if (ts.isPropertyAssignment(prop)) {
        const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : undefined;
        if (key) out[key] = evalStaticNode(prop.initializer, env);
      }
    }
    return out;
  }
  return undefined;
}

/** Reads `RAW_COMPARISON_DATA.claims` from `apps/web/src/content/comparisons.ts`. */
export function loadComparisonClaims(filePath = DEFAULT_COMPARISONS_PATH) {
  const source = readFileSync(filePath, "utf8");
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true);
  const env = { TOOLWRIGHT_COLUMN_ID: "toolwright", SITE: { repo: DEFAULT_SITE_REPO } };
  let rawData;

  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (node.name.text === "TOOLWRIGHT_COLUMN_ID") {
        const val = evalStaticNode(node.initializer, env);
        if (typeof val === "string") env.TOOLWRIGHT_COLUMN_ID = val;
      } else if (node.name.text === "RAW_COMPARISON_DATA") {
        rawData = evalStaticNode(node.initializer, env);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  if (!rawData || !Array.isArray(rawData.claims)) {
    throw new Error(`Could not read RAW_COMPARISON_DATA.claims from ${filePath}`);
  }
  return rawData.claims;
}

/** Converts HTML into normalized plain text suitable for phrase matching. */
export function htmlToText(html) {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(?:p|div|section|article|header|footer|nav|aside|li|ul|ol|tr|td|th|br|hr|h[1-6])\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  const decoded = stripped.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (full, entity) => {
    const lower = entity.toLowerCase();
    if (ENTITY_MAP[lower]) return ENTITY_MAP[lower];
    if (lower.startsWith("#x")) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (lower.startsWith("#")) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return full;
  });

  return decoded.replace(/\s+/g, " ").trim();
}

function normalizeForMatch(text) {
  return text
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212-]/g, " ")
    .replace(/['"\u2018\u2019\u201c\u201d]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extracts distinctive key phrases (quotes, numbers/units, product/tier names, domain terms) from claim text. */
export function extractKeyPhrases(text) {
  const phrases = [];
  const seen = new Set();
  const add = (raw) => {
    const cleaned = raw.trim().replace(/[.,;:!?()]+$/g, "").replace(/^[(]+/, "").trim();
    if (cleaned.length < 2) return;
    const key = normalizeForMatch(cleaned);
    if (!key || seen.has(key)) return;
    seen.add(key);
    phrases.push(cleaned);
  };

  for (const m of text.matchAll(/"([^"]{3,})"/g)) add(m[1]);

  for (const m of text.matchAll(/\b(?:\d+(?:\.\d+)?\+?|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:hours?|days?|months?|years?|mb|gb|kb|files?|images?|compressions?|conversions?|documents?|background removals?|bit)\b|\b\d+(?:\.\d+)?-bit\b|\b\d+\+\b|\$\d+/gi)) {
    add(m[0]);
  }

  for (const m of text.matchAll(/\b(?:Web Free|Web Pro|Basic Free|PDF24 Creator|Compare PDF|Merge PDF|Split PDF|Compress PDF|Sign\.com|Acrobat)\b|\b[A-Z][A-Za-z0-9]*(?:\.[a-z]+)?\b/g)) {
    if (!STOP_CAPS.has(m[0])) add(m[0]);
  }

  const lower = text.toLowerCase();
  for (const term of DOMAIN_TERMS) {
    if (lower.includes(term)) add(term);
  }

  return phrases;
}

/** Checks whether `phrase` appears in `pageText`, tolerating whitespace, punctuation and `one`/`1` differences. */
export function phraseMatches(pageText, phrase) {
  const hay = normalizeForMatch(pageText);
  const needle = normalizeForMatch(phrase);
  if (!needle) return false;
  if (hay.includes(needle)) return true;

  const swapped = needle.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (w) => NUMBER_WORD_DIGITS[w] ?? w);
  if (swapped !== needle && hay.includes(swapped)) return true;

  return false;
}

async function defaultFetchPage(url) {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
        "accept-language": "en-US,en;q=0.9",
      },
    });
    const body = await res.text();
    return { ok: res.ok, status: res.status, finalUrl: res.url, body };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Checks each claim against its fetched source page, deduplicating fetches per `sourceUrl`. */
export async function checkComparisonClaims(claims, options = {}) {
  const fetchPage = options.fetchPage ?? defaultFetchPage;
  const onlyCompetitor = options.competitor;
  const pageCache = new Map();
  const results = [];

  const getPage = (url) => {
    if (!pageCache.has(url)) pageCache.set(url, fetchPage(url));
    return pageCache.get(url);
  };

  for (const claim of claims) {
    if (onlyCompetitor && claim.competitorId !== onlyCompetitor) continue;
    const id = `${claim.competitorId}/${claim.rowId}`;

    if (claim.competitorId === "toolwright" || !claim.sourceUrl.startsWith("https://")) {
      results.push({ id, sourceUrl: claim.sourceUrl, checked: claim.checked, status: "skip", reason: "internal or Toolwright claim" });
      continue;
    }
    if (/^Not stated on their site/i.test(claim.text)) {
      results.push({ id, sourceUrl: claim.sourceUrl, checked: claim.checked, status: "skip", reason: "not stated on source" });
      continue;
    }

    const phrases = extractKeyPhrases(claim.text);
    if (phrases.length === 0) {
      results.push({ id, sourceUrl: claim.sourceUrl, checked: claim.checked, status: "skip", reason: "no key phrases extracted" });
      continue;
    }

    const page = await getPage(claim.sourceUrl);
    if (!page.ok) {
      results.push({
        id,
        sourceUrl: claim.sourceUrl,
        checked: claim.checked,
        status: "error",
        reason: page.error ? page.error : `HTTP ${page.status}`,
      });
      continue;
    }

    const plain = htmlToText(page.body ?? "");
    const matched = phrases.filter((p) => phraseMatches(plain, p));
    const missing = phrases.filter((p) => !phraseMatches(plain, p));

    results.push({
      id,
      sourceUrl: claim.sourceUrl,
      checked: claim.checked,
      status: missing.length === 0 ? "ok" : "missing",
      matched,
      missing,
    });
  }

  return results;
}

function parseCliArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) return { help: true };
  let competitor;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") json = true;
    else if (arg === "--competitor") competitor = argv[++i];
    else if (arg.startsWith("--competitor=")) competitor = arg.slice("--competitor=".length);
    else {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    }
  }
  return { help: false, competitor, json };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node scripts/check-comparison-sources.mjs [--competitor <id>] [--json]");
    return;
  }

  const claims = loadComparisonClaims();
  const results = await checkComparisonClaims(claims, { competitor: args.competitor });

  if (args.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      if (r.status === "ok") {
        console.log(`OK       ${r.id} (${r.checked}) -> ${r.sourceUrl}`);
      } else if (r.status === "skip") {
        console.log(`SKIP     ${r.id}: ${r.reason}`);
      } else if (r.status === "error") {
        console.log(`ERROR    ${r.id} (${r.checked}) -> ${r.sourceUrl}: ${r.reason}`);
      } else {
        console.log(`MISSING  ${r.id} (${r.checked}) -> ${r.sourceUrl}`);
        console.log(`           missing: ${r.missing.join(", ")}`);
        if (r.matched.length > 0) console.log(`           matched: ${r.matched.join(", ")}`);
      }
    }
    const counts = results.reduce((acc, r) => ((acc[r.status] = (acc[r.status] ?? 0) + 1), acc), {});
    console.log(`\nSummary: ${counts.ok ?? 0} ok, ${counts.missing ?? 0} missing, ${counts.error ?? 0} errors, ${counts.skip ?? 0} skipped`);
  }

  const hasIssues = results.some((r) => r.status === "missing" || r.status === "error");
  process.exit(hasIssues ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
