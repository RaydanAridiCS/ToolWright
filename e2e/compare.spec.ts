/* eslint-disable @typescript-eslint/no-explicit-any -- the tests read arbitrary parsed JSON-LD */
import { expect, test, type APIRequestContext } from "@playwright/test";
import { trackRequests } from "./helpers";

const ORIGIN = "https://toolwright.com";
const COMPETITORS = [
  { id: "ilovepdf", name: "iLovePDF", kind: "pdf" },
  { id: "smallpdf", name: "Smallpdf", kind: "pdf" },
  { id: "adobe-acrobat", name: "Adobe Acrobat online", kind: "pdf" },
  { id: "pdf24", name: "PDF24", kind: "pdf" },
  { id: "tinypng", name: "TinyPNG", kind: "image" },
] as const;

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

async function html(request: APIRequestContext, path: string) {
  const res = await request.get(path);
  expect(res.status(), path).toBe(200);
  return res.text();
}

function jsonLd(page: string): Record<string, any>[] {
  return [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) =>
    [JSON.parse(m[1]!.replace(/\\u003c/g, "<"))].flat(),
  );
}

test.describe("competitor comparison pages", () => {
  for (const comp of COMPETITORS) {
    test(`/compare/${comp.id} renders complete SEO markup, color-coded table, sources, tools and OG card`, async ({ request }) => {
      const page = await html(request, `/compare/${comp.id}`);
      const title = decode(/<title>([^<]*)<\/title>/.exec(page)?.[1] ?? "");
      const canonical = /<link rel="canonical" href="([^"]*)"/.exec(page)?.[1] ?? "";
      const h1s = [...page.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => strip(m[1]!));

      expect(title.endsWith(" | Toolwright"), title).toBe(true);
      expect(title.length, title).toBeLessThanOrEqual(60);
      expect(title).toMatch(/alternative/i);
      expect(title).toMatch(/\bvs\b/i);
      expect(canonical).toBe(`${ORIGIN}/compare/${comp.id}`);
      expect(h1s).toHaveLength(1);
      expect(h1s[0]).toContain(comp.name);

      const text = strip(page);
      expect(text).toContain(`Where ${comp.name} is the better choice`);
      expect(text).toContain("The same jobs on Toolwright");
      expect(text).toContain("How we checked");
      expect(text).toContain("Local / no cap / open");

      const ld = jsonLd(page);
      const webPage = ld.find((x) => x["@type"] === "WebPage");
      expect(webPage).toMatchObject({ name: h1s[0], url: `${ORIGIN}/compare/${comp.id}` });

      const crumbs = ld.find((x) => x["@type"] === "BreadcrumbList");
      expect(crumbs?.itemListElement.map((i: any) => i.item)).toEqual([
        `${ORIGIN}/`,
        `${ORIGIN}/compare`,
        `${ORIGIN}/compare/${comp.id}`,
      ]);

      const faq = ld.find((x) => x["@type"] === "FAQPage");
      expect(faq?.mainEntity?.length).toBeGreaterThanOrEqual(2);
      for (const q of faq!.mainEntity as { name: string }[]) {
        expect(text).toContain(q.name);
      }

      const og = await request.get(`/compare/${comp.id}/opengraph-image`);
      expect(og.status()).toBe(200);
      expect(og.headers()["content-type"]).toBe("image/png");
      expect(og.headers()["cross-origin-resource-policy"]).toBe("cross-origin");
    });
  }

  test("unknown competitor slug returns 404", async ({ request }) => {
    const res = await request.get("/compare/does-not-exist");
    expect(res.status()).toBe(404);
  });

  test("compare hub and category pages link to matching competitor pages", async ({ request }) => {
    const hub = await html(request, "/compare");
    for (const comp of COMPETITORS) {
      expect(hub).toContain(`href="/compare/${comp.id}"`);
    }

    const pdfCat = await html(request, "/category/pdf");
    expect(strip(pdfCat)).toContain("Compare PDF tools");
    for (const comp of COMPETITORS.filter((c) => c.kind === "pdf")) {
      expect(pdfCat).toContain(`href="/compare/${comp.id}"`);
    }
    expect(pdfCat).not.toContain(`href="/compare/tinypng"`);

    const imgCat = await html(request, "/category/image");
    expect(strip(imgCat)).toContain("Compare image tools");
    expect(imgCat).toContain(`href="/compare/tinypng"`);
    expect(imgCat).not.toContain(`href="/compare/ilovepdf"`);
  });

  test("competitor pages make zero outside network requests", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto("/compare/ilovepdf");
    await page.waitForLoadState("networkidle");
    expect(tracker.external(baseURL!)).toEqual([]);
  });
});

test.describe("compact comparison block on PDF and image tool pages", () => {
  test("renders on PDF tool pages with one H1, constant H2 and links to PDF comparisons", async ({ request }) => {
    for (const slug of ["merge-pdf", "compress-pdf"]) {
      const page = await html(request, `/tools/${slug}`);
      const h1s = [...page.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)];
      expect(h1s).toHaveLength(1);
      expect(strip(page)).toContain("How this compares");
      expect(page).toContain('href="/compare/ilovepdf"');
      expect(page).toContain('href="/compare/smallpdf"');
      expect(page).not.toContain('href="/compare/tinypng"');
    }
  });

  test("renders on image tool pages with one H1, constant H2 and link to TinyPNG comparison", async ({ request }) => {
    for (const slug of ["image-compressor", "image-resizer"]) {
      const page = await html(request, `/tools/${slug}`);
      const h1s = [...page.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)];
      expect(h1s).toHaveLength(1);
      expect(strip(page)).toContain("How this compares");
      expect(page).toContain('href="/compare/tinypng"');
      expect(page).not.toContain('href="/compare/ilovepdf"');
    }
  });

  test("does not render on developer or text tool pages", async ({ request }) => {
    for (const slug of ["json-formatter", "word-counter", "password-generator"]) {
      const page = await html(request, `/tools/${slug}`);
      expect(strip(page)).not.toContain("How this compares");
    }
  });
});
