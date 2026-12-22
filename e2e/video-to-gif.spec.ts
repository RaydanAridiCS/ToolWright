import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { chromium, expect, test, type Page } from "@playwright/test";
import { decodeGif } from "../packages/core/src/gif-tools";
import { appAlert, trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * The test clip is made in the browser: a canvas with a bar that moves left to right, recorded with MediaRecorder.
 * No real footage. A recording made this way reports an infinite length until its end has been reached once, which is
 * the case the tool has to handle for screen recordings made in a browser.
 */
async function recordClip(page: Page, seconds: number, mimeType = "video/webm;codecs=vp8"): Promise<Buffer> {
  const base64 = await page.evaluate(async ({ length, mime }) => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext("2d")!;
    const stream = canvas.captureStream(25);
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
    const begin = performance.now();
    const draw = () => {
      const t = Math.min(1, (performance.now() - begin) / (length * 1000));
      ctx.fillStyle = "#1b1a15";
      ctx.fillRect(0, 0, 320, 180);
      ctx.fillStyle = "#d8ec4e";
      ctx.fillRect(Math.round(t * 280), 60, 40, 60);
    };
    const timer = setInterval(draw, 40);
    const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
    recorder.start(250);
    await new Promise((resolve) => setTimeout(resolve, length * 1000));
    clearInterval(timer);
    recorder.stop();
    await stopped;
    const bytes = new Uint8Array(await new Blob(chunks, { type: mime.split(";")[0] }).arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }, { length: seconds, mime: mimeType });
  return Buffer.from(base64, "base64");
}

/** Counts the object URLs the page makes and revokes, so a leak shows up as a difference. */
async function trackObjectUrls(page: Page) {
  await page.addInitScript(() => {
    const seen = { created: [] as string[], revoked: [] as string[] };
    (window as unknown as { __urls: typeof seen }).__urls = seen;
    const make = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      const url = make(obj);
      seen.created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      seen.revoked.push(url);
      revoke(url);
    };
  });
  return () => page.evaluate(() => (window as unknown as { __urls: { created: string[]; revoked: string[] } }).__urls);
}

const previewHash = (page: Page) => page.getByTestId("video-preview").evaluate((el) => (el as HTMLCanvasElement).toDataURL());

test.describe("Video to GIF", () => {
  test("makes a GIF from a recorded clip, reports its plan, uploads nothing, frees its object URLs and hands the GIF to the GIF Editor", async ({ page, baseURL, browserName }) => {
    test.setTimeout(120_000);
    const tracker = trackRequests(page);
    const urls = await trackObjectUrls(page);
    const problems: string[] = [];
    page.on("console", (m) => (m.type() === "error" || /Content Security Policy|Refused to/i.test(m.text())) && problems.push(m.text()));
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

    await page.goto("/tools/video-to-gif");
    await expect(page.getByText(/This browser can play:/)).toBeVisible();
    const clip = await recordClip(page, 2.5);
    await page.locator('input[type="file"]').setInputFiles({ name: "clip.webm", mimeType: "video/webm", buffer: clip });

    // The plan: the clip is 320 px wide, so a GIF at the default 480 px is kept at 320, and the page says so.
    await expect(page.getByTestId("gif-plan")).toContainText(/\d+ frames at 10 per second, 320 × 180/, { timeout: 30_000 });
    await expect(page.getByRole("status").filter({ hasText: "Capped to keep this tab working" })).toContainText("video's own 320 px");
    await expect(page.getByTestId("gif-estimate")).toContainText("Estimated size: about", { timeout: 30_000 });

    if (browserName !== "firefox") {
      // Seeking really moves through the video: the picture at the end differs from the one at the start.
      // (Headless Firefox's MediaRecorder/captureStream records a static frame, so seeking and bar motion cannot be checked on a clip recorded in Firefox.)
      const atStart = await previewHash(page);
      await page.getByLabel(/^Start:/).focus();
      await page.getByLabel(/^Start:/).press("End");
      await expect.poll(() => previewHash(page), { timeout: 15_000 }).not.toBe(atStart);
      await page.getByLabel(/^Start:/).press("Home");
      await expect.poll(() => previewHash(page), { timeout: 15_000 }).toBe(atStart);
    }

    await page.getByRole("button", { name: "Make GIF" }).click();
    await expect(page.getByTestId("gif-size")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(/320 × 180, \d+ frames\./)).toBeVisible();
    await expect(page.getByRole("img", { name: "The new GIF" })).toBeVisible();

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download GIF" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("clip.gif");
    const bytes = await readFile((await file.path())!);
    expect(bytes.subarray(0, 6).toString("latin1")).toMatch(/^GIF8[79]a$/);
    expect(bytes.readUInt16LE(6)).toBe(320);
    expect(bytes.readUInt16LE(8)).toBe(180);

    // The frames are real and in order: the bar in the recording sits further right in the last frame than in the first.
    const gif = decodeGif(new Uint8Array(bytes));
    expect(gif.frames.length).toBeGreaterThanOrEqual(15);
    expect(gif.loop).toBe(0);
    if (browserName !== "firefox") {
      const barAt = (frame: (typeof gif.frames)[number]) => {
        for (let x = 0; x < gif.width; x++) if ((frame.rgba[(90 * gif.width + x) * 4] as number) > 150) return x;
        return -1;
      };
      const first = barAt(gif.frames[0]!);
      const last = barAt(gif.frames.at(-1)!);
      expect(first).toBeGreaterThanOrEqual(0);
      expect(last - first).toBeGreaterThan(150);
    }

    // Privacy and the content security policy.
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET" && !r.url().includes("/_next/"))).toEqual([]);
    expect(problems).toEqual([]);

    // WCAG with a video open and a GIF made, in light and dark at 360 px.
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    // Colours fade between themes; measure contrast once the fade has finished, not halfway through it.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // Choosing another video frees every object URL the page made for this one and for the GIF.
    await page.getByRole("button", { name: "Choose another video" }).click();
    await expect(page.getByTestId("gif-plan")).toHaveCount(0);
    await expect.poll(async () => {
      const { created, revoked } = await urls();
      return created.filter((u) => !revoked.includes(u)).length;
    }).toBe(0);
    expect((await urls()).created.length).toBeGreaterThanOrEqual(2);
  });

  test("the finished GIF opens in the GIF Editor with its frames", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/tools/video-to-gif");
    const clip = await recordClip(page, 2);
    await page.locator('input[type="file"]').setInputFiles({ name: "demo.webm", mimeType: "video/webm", buffer: clip });
    await expect(page.getByTestId("gif-plan")).toContainText("frames at 10 per second", { timeout: 30_000 });
    await page.getByRole("button", { name: "Make GIF" }).click();
    await expect(page.getByTestId("gif-size")).toBeVisible({ timeout: 90_000 });

    await page.getByRole("button", { name: "Edit GIF", exact: true }).click();
    await expect(page).toHaveURL(/\/tools\/gif-editor$/);
    await expect(page.getByText(/Loaded demo\.gif from Video to GIF/)).toBeVisible();
    await expect(page.getByText("Frames", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(appAlert(page)).toHaveCount(0);
  });

  test("cancels a run cleanly when Choose another video is pressed", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/tools/video-to-gif");
    const slow = await recordClip(page, 10);
    await page.locator('input[type="file"]').setInputFiles({ name: "slow.webm", mimeType: "video/webm", buffer: slow });
    await expect(page.getByTestId("gif-plan")).toContainText("frames at 10 per second", { timeout: 30_000 });
    await page.getByLabel("Frame rate").fill("30");
    await page.getByRole("button", { name: "Make GIF" }).click();
    await expect(page.getByText("Reading frames from the video")).toBeVisible();

    await page.getByRole("button", { name: "Choose another video" }).click();
    await expect(page.getByTestId("gif-plan")).toHaveCount(0);

    // The released video can no longer produce frames. Before the fix the run waited 15 s for one and then showed a
    // false "stopped producing frames" error, so wait past that time (the watchdog in video-frames.ts) before looking.
    await page.waitForTimeout(17_000);
    await expect(appAlert(page)).toHaveCount(0);

    // The tool is ready for the next video straight away.
    const next = await recordClip(page, 1.5);
    await page.locator('input[type="file"]').setInputFiles({ name: "next.webm", mimeType: "video/webm", buffer: next });
    await expect(page.getByTestId("gif-plan")).toContainText(" frames at ", { timeout: 30_000 });
    await page.getByRole("button", { name: "Make GIF" }).click();
    await expect(page.getByTestId("gif-size")).toBeVisible({ timeout: 10_000 });
    await expect(appAlert(page)).toHaveCount(0);
  });

  test("cancels a run cleanly when a new file is dropped in the middle of it, and the new file is not held up", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/tools/video-to-gif");
    const slow = await recordClip(page, 10);
    await page.locator('input[type="file"]').setInputFiles({ name: "slow.webm", mimeType: "video/webm", buffer: slow });
    await expect(page.getByTestId("gif-plan")).toContainText("frames at 10 per second", { timeout: 30_000 });
    await page.getByLabel("Frame rate").fill("30");
    await page.getByRole("button", { name: "Make GIF" }).click();
    await expect(page.getByText("Reading frames from the video")).toBeVisible();

    const next = await recordClip(page, 1.5);
    await page.locator('input[type="file"]').setInputFiles({ name: "next.webm", mimeType: "video/webm", buffer: next });
    await expect(page.getByRole("heading", { name: "next.webm" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("gif-plan")).toContainText(" frames at ", { timeout: 30_000 });
    // The old run must be over, not busy for another 15 s, and the new video's frames must not wait behind it.
    await expect(page.getByRole("button", { name: "Make GIF" })).toBeEnabled({ timeout: 5_000 });
    await page.getByRole("button", { name: "Make GIF" }).click();
    await expect(page.getByTestId("gif-size")).toBeVisible({ timeout: 10_000 });
    await expect(appAlert(page)).toHaveCount(0);
  });

  test("makes a GIF from an MP4 (H.264) recorded in the browser", async ({ page }) => {
    test.setTimeout(120_000);
    const mime = "video/mp4;codecs=avc1";
    await page.goto("/tools/video-to-gif");
    const supported = await page.evaluate((type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type), mime);
    test.skip(!supported, "This browser cannot record H.264 MP4. Run it in installed Chrome or Edge.");
    const clip = await recordClip(page, 2.5, mime);
    // Some browsers say they can record H.264 and then return nothing (headless Chrome has no encoder), so check the file.
    test.skip(clip.subarray(4, 8).toString("latin1") !== "ftyp" || !clip.includes("avc1"), "This browser did not produce an H.264 MP4 recording.");
    await page.locator('input[type="file"]').setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: clip });
    await expect(page.getByTestId("gif-plan")).toContainText(/[0-9]+ frames at 10 per second, 320 × 180/, { timeout: 30_000 });
    await page.getByRole("button", { name: "Make GIF" }).click();
    await expect(page.getByTestId("gif-size")).toBeVisible({ timeout: 90_000 });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download GIF" }).click();
    const bytes = await readFile((await (await download).path())!);
    const gif = decodeGif(new Uint8Array(bytes));
    expect(gif.frames.length).toBeGreaterThanOrEqual(15);
    const barAt = (frame: (typeof gif.frames)[number]) => {
      for (let x = 0; x < gif.width; x++) if ((frame.rgba[(90 * gif.width + x) * 4] as number) > 150) return x;
      return -1;
    };
    expect(barAt(gif.frames.at(-1)!) - barAt(gif.frames[0]!)).toBeGreaterThan(150);
    await expect(appAlert(page)).toHaveCount(0);
  });

  test("reads the real length of an MP4 whose header reports a fraction of it (Chrome's recorder, opened in Firefox)", async ({ page }) => {
    test.setTimeout(120_000);
    // Firefox reports duration 0.098 and buffered ending at 2.945 for a 3 second MP4 recorded by Chrome. The bundled Chromium
    // cannot record or play H.264, so the clip is recorded in an installed Chrome and the page under test only has to play it.
    const chrome = await chromium.launch({ channel: "chrome" }).catch(() => null);
    test.skip(!chrome, "This needs an installed Chrome to record the H.264 MP4.");
    let clip: Buffer;
    try {
      const recorder = await chrome!.newPage();
      await recorder.goto("about:blank");
      clip = await recordClip(recorder, 3, "video/mp4;codecs=avc1");
    } finally {
      await chrome!.close();
    }
    test.skip(clip.subarray(4, 8).toString("latin1") !== "ftyp", "Chrome did not produce an H.264 MP4 recording.");
    await page.goto("/tools/video-to-gif");
    const canPlay = await page.evaluate(() => document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E"') !== "");
    test.skip(!canPlay, "This browser cannot play H.264 MP4.");
    await page.locator('input[type="file"]').setInputFiles({ name: "recorded.mp4", mimeType: "video/mp4", buffer: clip });
    // The whole clip, not the 0.1 s the header claims: a 3 second clip is 0:02.9x to 0:03.1x long.
    await expect(page.getByText(/0:0[23]\.\d\d long/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("gif-plan")).toContainText(/\d+ frames at 10 per second, 320 × 180/);
    const planned = Number(/^(\d+) frames/.exec(await page.getByTestId("gif-plan").innerText())![1]);
    expect(planned).toBeGreaterThanOrEqual(25);
    await page.getByRole("button", { name: "Make GIF" }).click();
    await expect(page.getByTestId("gif-size")).toBeVisible({ timeout: 90_000 });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download GIF" }).click();
    const gif = decodeGif(new Uint8Array(await readFile((await (await download).path())!)));
    expect(gif.frames.length).toBeGreaterThanOrEqual(25);
    const barAt = (frame: (typeof gif.frames)[number]) => {
      for (let x = 0; x < gif.width; x++) if ((frame.rgba[(90 * gif.width + x) * 4] as number) > 150) return x;
      return -1;
    };
    expect(barAt(gif.frames.at(-1)!) - barAt(gif.frames[0]!)).toBeGreaterThan(150);
    await expect(appAlert(page)).toHaveCount(0);
  });

  test("says which formats this browser can play when a file is not a video it can read", async ({ page }) => {
    await page.goto("/tools/video-to-gif");
    await page.locator('input[type="file"]').setInputFiles({ name: "notes.mp4", mimeType: "video/mp4", buffer: Buffer.from("this is text, not a video") });
    await expect(appAlert(page)).toContainText("could not read “notes.mp4” as a video", { timeout: 30_000 });
    await expect(appAlert(page)).toContainText("This browser can play:");
    await expect(page.getByRole("button", { name: "Make GIF" })).toHaveCount(0);
  });

  test("caps a long, fast clip, lowers the frame rate and says so", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/tools/video-to-gif");
    const clip = await recordClip(page, 21);
    await page.locator('input[type="file"]').setInputFiles({ name: "long.webm", mimeType: "video/webm", buffer: clip });
    await expect(page.getByTestId("gif-plan")).toContainText("frames at 10 per second", { timeout: 30_000 });
    // The first 10 seconds are chosen at the start. All 21 at 30 per second are 630 frames; the limit is 600.
    await page.getByRole("slider", { name: /End/ }).press("End");
    await page.getByLabel("Frame rate").fill("30");
    await expect(page.getByRole("status").filter({ hasText: "Capped to keep this tab working" }).filter({ hasText: /frame rate was lowered from 30 to/ })).toBeVisible();
    const text = await page.getByTestId("gif-plan").innerText();
    expect(Number(/^(\d+) frames/.exec(text)![1])).toBeLessThanOrEqual(600);
  });
});
