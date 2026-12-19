import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { trackRequests } from "./helpers";

const SIZES = { a3: [841.89, 1190.55], a4: [595.28, 841.89], a5: [419.53, 595.28], letter: [612, 792] } as const;
type Paper = keyof typeof SIZES;

const PAGES: readonly { slug: string; title: string; from: Paper; to: Paper }[] = [
  // An A4 file too: the general tool would switch to Letter for it, and these pages must not.
  { slug: "pdf-to-a4", title: "PDF to A4 Converter", from: "a4", to: "a4" },
  { slug: "a3-to-a4-pdf", title: "A3 to A4 PDF Converter", from: "a3", to: "a4" },
  { slug: "a4-to-a5-pdf", title: "A4 to A5 PDF Converter", from: "a4", to: "a5" },
  { slug: "letter-to-a4-pdf", title: "Letter to A4 PDF Converter", from: "letter", to: "a4" },
  { slug: "a4-to-letter-pdf", title: "A4 to Letter PDF Converter", from: "a4", to: "letter" },
];

async function file(paper: Paper, landscapePage = false) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [w, h] = SIZES[paper];
  doc.addPage([w, h]).drawText("First page", { x: 60, y: h - 120, size: 36, font });
  if (landscapePage) doc.addPage([h, w]).drawText("Second page", { x: 60, y: w - 120, size: 36, font });
  return { name: "sample.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

const rounded = (n: readonly number[]) => n.map((v) => Math.round(v));

test.describe("PDF paper-size pages", () => {
  for (const p of PAGES) {
    test(`/convert/${p.slug} keeps ${p.to} chosen and saves pages of that size`, async ({ page, baseURL }) => {
      const tracker = trackRequests(page);
      await page.goto(`/convert/${p.slug}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.title);
      expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toMatch(new RegExp(`/convert/${p.slug}$`));
      const types = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) =>
        scripts.flatMap((s) => {
          const parsed = JSON.parse(s.textContent || "{}") as Record<string, unknown> | Record<string, unknown>[];
          return (Array.isArray(parsed) ? parsed : [parsed]).map((item) => String(item["@type"]));
        }),
      );
      expect(types).toEqual(expect.arrayContaining(["WebApplication", "BreadcrumbList", "FAQPage", "HowTo"]));

      await page.locator('input[type="file"]').setInputFiles(await file(p.from, true));
      await expect(page.getByText(/^New size:/)).toBeVisible();
      await expect(page.getByLabel("New page size")).toHaveValue(p.to);
      await expect(page.getByRole("radio", { name: "Fit", exact: true })).toBeChecked();
      await page.getByRole("button", { name: "Resize PDF" }).click();
      const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
      expect(saved.suggestedFilename()).toBe(`sample-${p.to}.pdf`);
      const out = await PDFDocument.load(await readFile((await saved.path())!));
      const [w, h] = SIZES[p.to];
      expect(out.getPages().map((x) => rounded([x.getWidth(), x.getHeight()]))).toEqual([rounded([w, h]), rounded([h, w])]);
      expect(tracker.external(baseURL!)).toEqual([]);
    });
  }

  test("Resize PDF and the PDF category link to all of them, and they link to each other", async ({ page }) => {
    for (const path of ["/tools/resize-pdf", "/category/pdf"]) {
      await page.goto(path);
      for (const p of PAGES) await expect(page.locator(`a[href="/convert/${p.slug}"]`).first()).toBeVisible();
    }
    await page.goto("/convert/pdf-to-a4");
    for (const p of PAGES.slice(1)) await expect(page.locator(`a[href="/convert/${p.slug}"]`).first()).toBeVisible();
    await expect(page.locator('main a[href="/tools/resize-pdf"]').first()).toBeVisible();
  });

  test("the tables do not push a phone screen sideways", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    for (const p of PAGES) {
      await page.goto(`/convert/${p.slug}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), p.slug).toBeLessThanOrEqual(0);
    }
  });
});
