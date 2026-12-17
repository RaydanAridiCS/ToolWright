// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATEGORIES, tools } from "@toolwright/tools";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadHeaders(env: "production" | "development") {
  vi.stubEnv("NODE_ENV", env);
  vi.resetModules();
  const config = (await import("../next.config")).default;
  const rules = await config.headers!();
  const all = rules.find((r) => r.source === "/:path*")!.headers;
  const get = (key: string) => all.find((h) => h.key === key)?.value ?? "";
  return { rules, all, get, csp: get("Content-Security-Policy") };
}

const directive = (csp: string, name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `) || d === name);

describe("security headers", () => {
  it("production CSP only allows the site's own origin for connections, scripts, fonts and frames", async () => {
    const { csp } = await loadHeaders("production");
    expect(directive(csp, "default-src")).toBe("default-src 'self'");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self'");
    expect(directive(csp, "font-src")).toBe("font-src 'self' data:");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "base-uri")).toBe("base-uri 'self'");
    expect(directive(csp, "form-action")).toBe("form-action 'self'");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("never allows third-party hosts or eval in production", async () => {
    const { csp } = await loadHeaders("production");
    expect(csp).not.toMatch(/https?:\/\//);
    expect(csp).not.toContain("*");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/\bws:|wss:/);
  });

  it("only relaxes the policy for local development (eval + websocket for hot reload)", async () => {
    const { csp } = await loadHeaders("development");
    expect(directive(csp, "script-src")).toContain("'unsafe-eval'");
    expect(directive(csp, "connect-src")).toContain("ws:");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(csp).not.toMatch(/https?:\/\//);
  });

  it("sets the other protective headers", async () => {
    const { get } = await loadHeaders("production");
    expect(get("Strict-Transport-Security")).toBe("max-age=31536000");
    expect(get("Strict-Transport-Security")).not.toMatch(/includeSubDomains|preload/i);
    expect(get("X-Content-Type-Options")).toBe("nosniff");
    expect(get("X-Frame-Options")).toBe("DENY");
    expect(get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    for (const feature of ["camera", "microphone", "geolocation", "payment"]) expect(get("Permissions-Policy")).toContain(`${feature}=()`);

    const dev = await loadHeaders("development");
    expect(dev.get("Strict-Transport-Security")).toBe("");
    expect(dev.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
  });

  it("serves /.well-known/security.txt with RFC 9116 fields and a future expiry", async () => {
    const { buildSecurityTxt } = await import("../src/lib/security-txt");
    const { GET } = await import("../src/app/.well-known/security.txt/route");
    const fixed = buildSecurityTxt(new Date("2026-12-11T00:00:00Z"));
    expect(fixed).toContain("Contact: https://github.com/RaydanAridiCS/toolwright/security/advisories/new");
    expect(fixed).toContain("Expires: 2027-12-11T00:00:00Z");
    expect(fixed).toContain("Preferred-Languages: en");
    expect(fixed).toContain("Canonical: https://toolwright.com/.well-known/security.txt");
    expect(fixed).toContain("Policy: https://github.com/RaydanAridiCS/toolwright/blob/main/SECURITY.md");

    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const text = await res.text();
    const expires = /^Expires:\s*(.+)$/m.exec(text)?.[1];
    expect(expires).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(Date.parse(expires!)).toBeGreaterThan(Date.now());
  });

  it("always revalidates the service worker", async () => {
    const { rules } = await loadHeaders("production");
    const sw = rules.find((r) => r.source === "/sw.js");
    expect(sw?.headers).toEqual(expect.arrayContaining([{ key: "Cache-Control", value: "no-cache" }]));
  });

  it("keeps social preview images out of search results and allows cross-origin loading for public assets", async () => {
    const { rules } = await loadHeaders("production");
    for (const source of ["/opengraph-image", "/:path+/opengraph-image"]) {
      expect(rules.find((r) => r.source === source)?.headers).toEqual([
        { key: "X-Robots-Tag", value: "noindex" },
        { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
      ]);
    }
    for (const source of ["/icon.svg", "/icons/:path*", "/favicon.ico", "/feed.xml"]) {
      expect(rules.find((r) => r.source === source)?.headers).toEqual([
        { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
      ]);
    }
  });

  it("does not advertise the framework", async () => {
    vi.resetModules();
    const config = (await import("../next.config")).default;
    expect(config.poweredByHeader).toBe(false);
  });
});

describe("legacy redirects", () => {
  async function loadRedirects(env: "production" | "development") {
    vi.stubEnv("NODE_ENV", env);
    vi.resetModules();
    const config = (await import("../next.config")).default;
    return config.redirects!();
  }

  it("sends every old URL to a page that exists, permanently", async () => {
    const rules = await loadRedirects("production");
    const legacy = rules.filter((r) => !r.has);
    expect(legacy.length).toBeGreaterThan(0);
    const slugs = new Set(tools.map((t) => t.slug));
    const categories = new Set(CATEGORIES.map((c) => c.id as string));
    for (const r of legacy) {
      expect(r.permanent, r.source).toBe(true);
      const [, kind, name] = r.destination.split("/");
      if (r.destination === "/") continue;
      if (kind === "tools") expect(slugs.has(name), `${r.source} -> ${r.destination}`).toBe(true);
      else if (kind === "category") expect(categories.has(name), `${r.source} -> ${r.destination}`).toBe(true);
      else throw new Error(`unexpected destination ${r.destination}`);
    }
  });

  it("covers the old URLs Search Console reports as 404", async () => {
    const sources = (await loadRedirects("production")).map((r) => r.source);
    for (const s of ["/text-tools/readability-score", "/developer-tools/uuid-generator", "/image-tools/compressor", "/text-tools/:slug*", "/text-tools", "/register", "/login"]) {
      expect(sources).toContain(s);
    }
  });

  it("matches exact old tool URLs before the category catch-all", async () => {
    const sources = (await loadRedirects("production")).map((r) => r.source);
    expect(sources.indexOf("/text-tools/word-counter")).toBeLessThan(sources.indexOf("/text-tools/:slug*"));
  });

  it("keeps the www redirect first in production and applies legacy redirects in development too", async () => {
    expect((await loadRedirects("production"))[0].has).toBeDefined();
    expect((await loadRedirects("development")).some((r) => r.source === "/register")).toBe(true);
  });
});

describe("SEO files", () => {
  it("sitemap lists every tool, category and key page exactly once", async () => {
    const sitemap = (await import("../src/app/sitemap")).default();
    const urls = sitemap.map((s) => s.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const t of tools) expect(urls).toContain(`https://toolwright.com/tools/${t.slug}`);
    for (const c of CATEGORIES) expect(urls).toContain(`https://toolwright.com/category/${c.id}`);
    for (const p of ["/", "/tools", "/requests", "/privacy", "/about", "/contribute", "/contact"]) expect(urls).toContain(p === "/" ? "https://toolwright.com/" : `https://toolwright.com${p}`);
    // priority and changefreq are ignored by search engines, so they are left out; lastmod is a real date.
    expect(sitemap.some((s) => s.priority !== undefined || s.changeFrequency !== undefined)).toBe(false);
    for (const s of sitemap.filter((x) => !x.url.endsWith("/requests"))) expect(String(s.lastModified), s.url).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("robots allows crawling but hides the API and points at the sitemap", async () => {
    const robots = (await import("../src/app/robots")).default();
    expect(robots.sitemap).toBe("https://toolwright.com/sitemap.xml");
    const rule = Array.isArray(robots.rules) ? robots.rules[0]! : robots.rules;
    expect(rule.allow).toBe("/");
    expect(rule.disallow).toContain("/api/");
  });

  it("web manifest is installable", async () => {
    const manifest = (await import("../src/app/manifest")).default();
    expect(manifest).toMatchObject({ short_name: "Toolwright", display: "standalone", start_url: "/", scope: "/" });
    const sizes = manifest.icons!.map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons!.some((i) => i.purpose === "maskable")).toBe(true);
  });

  it("site helpers build absolute URLs", async () => {
    const { absoluteUrl, SITE } = await import("../src/lib/site");
    expect(absoluteUrl("/tools")).toBe("https://toolwright.com/tools");
    expect(absoluteUrl("tools")).toBe("https://toolwright.com/tools");
    expect(SITE.url.endsWith("/")).toBe(false);
  });
});

describe("brand", () => {
  it("never uses orange in the design tokens", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    const hexes = [...css.matchAll(/--[a-z-0-9]+:\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => m[1]!);
    expect(hexes.length).toBeGreaterThan(20);
    for (const hex of hexes) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max === min) continue;
      let h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
      h = (h * 60 + 360) % 360;
      const saturation = (max - min) / max;
      const orange = h >= 15 && h <= 45 && saturation > 0.5 && max > 150;
      // Status tokens may be yellow (warning), but nothing in the palette is a saturated orange.
      expect(orange, `${hex} (hue ${Math.round(h)}°) looks orange`).toBe(false);
    }
  });
});
