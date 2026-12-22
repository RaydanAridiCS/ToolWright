import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { encodeWav, parseWavHeader } from "../packages/core/src/audio-trimmer";
import { appAlert, trackRequests } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

function makeSampleWav(seconds = 2, sampleRate = 16000): Buffer {
  const frames = Math.round(seconds * sampleRate);
  const pcm = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const freq = i < frames / 2 ? 440 : 880;
    pcm[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate) * 0.4;
  }
  return Buffer.from(encodeWav([pcm], sampleRate, 16));
}

test.describe("Audio Trimmer & WAV Converter", () => {
  test("decodes an audio file, trims and converts to WAV without uploads, and passes WCAG checks", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    const problems: string[] = [];
    page.on("console", (m) => (m.type() === "error" || /Content Security Policy|Refused to/i.test(m.text())) && problems.push(m.text()));
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

    await page.goto("/tools/audio-trimmer");
    await expect(page.getByText(/Saves uncompressed PCM WAV only/)).toBeVisible();

    await page.locator('input[type="file"]').setInputFiles({
      name: "sample.wav",
      mimeType: "audio/wav",
      buffer: makeSampleWav(2, 16000),
    });

    await expect(page.getByTestId("audio-waveform")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("audio-selection-summary")).toContainText("0:02.00 (2.00 s)");
    // The file's own rate, read from its header, not the rate this device plays at.
    await expect(page.getByText("0:02.00 · 16,000 Hz · Mono")).toBeVisible();
    await expect(page.getByLabel("Sample rate").locator("option").first()).toHaveText("Keep original (16,000 Hz)");

    await page.getByLabel("Start time", { exact: true }).fill("0.5");
    await page.getByLabel("End time", { exact: true }).fill("1.5");
    await page.getByLabel("Fade in", { exact: true }).fill("0.1");
    await page.getByLabel("Sample rate").selectOption("22050");
    await page.getByRole("radiogroup", { name: "Channels" }).getByText("Stereo", { exact: true }).click();
    await expect(page.getByTestId("audio-selection-summary")).toContainText("0:01.00 (1.00 s)");

    await page.getByRole("button", { name: "Export WAV" }).click();
    await expect(page.getByTestId("audio-wav-size")).toBeVisible();
    await expect(page.getByText(/1\.00 s · 22,050 Hz · 2 channels · 16-bit PCM WAV/)).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download WAV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("sample-trimmed.wav");

    const wavBytes = new Uint8Array(await readFile((await download.path())!));
    const header = parseWavHeader(wavBytes);
    expect(header.audioFormat).toBe(1);
    expect(header.sampleRate).toBe(22050);
    expect(header.channels).toBe(2);
    expect(header.bitsPerSample).toBe(16);
    expect(header.durationSeconds).toBeCloseTo(1.0, 2);

    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET" && !r.url().includes("/_next/"))).toEqual([]);
    expect(problems).toEqual([]);

    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Light theme\. Switch/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    // The waveform follows the theme: its selected bars take the dark theme's primary colour.
    const colours = await page.getByTestId("audio-waveform").evaluate((svg) => {
      const probe = document.createElement("span");
      probe.className = "text-primary";
      svg.parentElement!.append(probe);
      const primary = getComputedStyle(probe).color;
      probe.remove();
      return { primary, bars: Array.from(svg.querySelectorAll("rect"), (r) => getComputedStyle(r).color) };
    });
    expect(colours.bars.length).toBeGreaterThan(100);
    expect(colours.bars).toContain(colours.primary);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("keeps the file's own sample rate, so converting without trimming does not change the size", async ({ page }) => {
    await page.goto("/tools/audio-trimmer");
    const source = makeSampleWav(2, 22050);
    await page.locator('input[type="file"]').setInputFiles({ name: "voice.wav", mimeType: "audio/wav", buffer: source });
    await expect(page.getByText("0:02.00 · 22,050 Hz · Mono")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Export WAV" }).click();
    await expect(page.getByText(/2\.00 s · 22,050 Hz · Mono · 16-bit PCM WAV/)).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download WAV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("voice.wav");
    const wavBytes = new Uint8Array(await readFile((await download.path())!));
    expect(parseWavHeader(wavBytes).sampleRate).toBe(22050);
    expect(wavBytes.length).toBe(source.length);
  });

  test("refuses audio that is too long before decoding it, and says how long it may be", async ({ page }) => {
    await page.goto("/tools/audio-trimmer");
    // A FLAC header that states 30 minutes of 44,100 Hz stereo. The length is read from the header, so the file is
    // refused before the browser is asked to decode anything.
    const frames = 44100 * 60 * 30;
    const long = Buffer.alloc(42);
    long.write("fLaC", 0, "latin1");
    long[4] = 0x80; // the last metadata block, type 0 (stream information)
    long[7] = 34;
    long.set([0x0a, 0xc4, 0x42, 0xf0], 18); // 44,100 Hz, 2 channels, 16 bits
    long.writeUInt32BE(frames, 22);
    await page.locator('input[type="file"]').setInputFiles({ name: "long.flac", mimeType: "audio/flac", buffer: long });
    await expect(appAlert(page)).toContainText("This audio is 30:00.00 long. The tool opens up to about 25 minutes of stereo sound at 44,100 Hz", { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Export WAV" })).toHaveCount(0);
  });

  test("explains unreadable audio files cleanly", async ({ page }) => {
    await page.goto("/tools/audio-trimmer");
    await page.locator('input[type="file"]').setInputFiles({
      name: "not-audio.mp3",
      mimeType: "audio/mpeg",
      buffer: Buffer.from("this is text, not audio"),
    });
    await expect(appAlert(page)).toContainText("This browser could not decode “not-audio.mp3”. Try WAV, MP3, OGG, M4A or FLAC.", { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Export WAV" })).toHaveCount(0);
  });
});
