import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { IPTC_SOURCE, generatedStore, jpegWith, jpegXmp, pngChunk, pngText, pngWith, webpWith, webpXmp, xmpPacket } from "../packages/core/tests/fixtures/c2pa";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/ai-image-checker";
const WARNING = "This does not mean the image is real. Labels are removed by many apps and by a screenshot.";
const file = (name: string, mimeType: string, bytes: Uint8Array) => ({ name, mimeType, buffer: Buffer.from(bytes) });

test.describe("AI Image Label Checker", () => {
  test("reads each kind of label, and a stripped copy has none", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    const input = page.locator('input[type="file"]');
    const verdict = page.getByTestId("verdict");
    const labels = page.getByRole("list", { name: "Labels found" });

    await input.setInputFiles(file("lighthouse.png", "image/png", pngWith(pngChunk("caBX", generatedStore()))));
    await expect(verdict).toHaveText("A label says this was made or edited with AI");
    await expect(labels).toContainText("The file says it was made with AI.");
    await expect(labels).toContainText("Created: Created using Generative AI (Example Image Model 3, 2026-12-01 10:00 UTC)");
    await expect(page.getByText("The signature was not checked, and a label can be faked.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Raw label values" })).toContainText("c2pa.actions.v2");
    await expectKeptPrivate(page, ["lighthouse", "Example Image Model"], title);

    await input.setInputFiles(file("harbour.webp", "image/webp", webpWith(webpXmp(xmpPacket(`<Iptc4xmpExt:DigitalSourceType>${IPTC_SOURCE}digitalCapture</Iptc4xmpExt:DigitalSourceType>`)))));
    await expect(verdict).toHaveText("Labels found, none mentions AI");
    await expect(labels).toContainText("Digital capture sampled from real life");

    await input.setInputFiles(file("fog.png", "image/png", pngWith(pngText("parameters", "a lighthouse\nSteps: 20, Sampler: Euler a, CFG scale: 7, Seed: 12345"))));
    await expect(verdict).toHaveText("A label says this was made or edited with AI");
    await expect(labels).toContainText("Text from an image generator");

    await input.setInputFiles(file("plain.jpg", "image/jpeg", jpegWith()));
    await expect(verdict).toHaveText("No label found");
    await expect(page.getByText(WARNING)).toBeVisible();
    await expect(labels).toHaveCount(0);

    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    for (const secret of ["Euler", "Example Image Model"]) expect(tracker.containing(secret)).toEqual([]);
  });

  test("the metadata remover's copy gives no label", async ({ page }) => {
    await page.goto("/tools/exif-remover");
    await page.locator('input[type="file"]').setInputFiles(file("made.png", "image/png", pngWith(pngChunk("caBX", generatedStore()))));
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download/ }).first().click()]);
    const cleaned = readFileSync(await download.path());
    await page.goto(PATH);
    await page.locator('input[type="file"]').setInputFiles(file("cleaned.png", "image/png", cleaned));
    await expect(page.getByTestId("verdict")).toHaveText("No label found");
    await expect(page.getByText(WARNING)).toBeVisible();
  });

  test("refuses other files in words, and shows text from a file as text", async ({ page }) => {
    await page.goto(PATH);
    const input = page.locator('input[type="file"]');
    await input.setInputFiles(file("fake.png", "image/png", new TextEncoder().encode("not a picture")));
    await expect(page.getByRole("alert").filter({ hasText: "JPEG, PNG and WebP" })).toBeVisible();

    const nasty = xmpPacket("<Iptc4xmpExt:AISystemUsed>&lt;img src=x onerror=&quot;document.title='x'&quot;&gt;</Iptc4xmpExt:AISystemUsed>");
    await input.setInputFiles(file("nasty.jpg", "image/jpeg", jpegWith(jpegXmp(nasty))));
    await expect(page.getByTestId("verdict")).toHaveText("A label says this was made or edited with AI");
    await expect(page.getByRole("list", { name: "Labels found" })).toContainText("<img src=x onerror=");
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
  });
});
