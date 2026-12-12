import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { appAlert, trackRequests } from "./helpers";

test.describe("Encrypt & Decrypt File or Text", () => {
  test("encrypts a binary file, decrypts it back byte-for-byte, refuses wrong passwords, and leaks nothing", async ({ page }) => {
    const tracker = trackRequests(page);
    await page.goto("/tools/encrypt-file");
    await expect(page.getByRole("heading", { name: "Encrypt & Decrypt File or Text", exact: true })).toBeVisible();

    // Generate a deterministic binary fixture (20 KB).
    const original = Buffer.alloc(20_480);
    for (let i = 0; i < original.length; i++) original[i] = (i * 41 + 7) & 0xff;
    const password = "canary-passphrase-never-leaves-tab-99";

    await page.locator('input[type="file"]').setInputFiles({
      name: "secret-report.bin",
      mimeType: "application/octet-stream",
      buffer: original,
    });
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Encrypt file", exact: true }).click();

    await expect(page.getByText("Encrypted file ready")).toBeVisible({ timeout: 20_000 });
    const encDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Download secret-report\.bin\.twenc/i }).click();
    const encDownload = await encDownloadPromise;
    const encPath = await encDownload.path();
    const encryptedBytes = await readFile(encPath!);
    expect(encryptedBytes.subarray(0, 5).toString("ascii")).toBe("TWENC");
    expect(encryptedBytes.equals(original)).toBe(false);

    // URL must stay completely clean (nothing written to hash or query).
    const currentUrl = new URL(page.url());
    expect(currentUrl.hash).toBe("");
    expect(currentUrl.search).toBe("");

    // Switch to Decrypt mode and test wrong password first.
    await page.getByRole("radiogroup", { name: "Action" }).getByText("Decrypt").click();
    await page.locator('input[type="file"]').setInputFiles({
      name: "secret-report.bin.twenc",
      mimeType: "application/octet-stream",
      buffer: encryptedBytes,
    });
    await page.getByLabel("Password", { exact: true }).fill("wrong-password-12345");
    await page.getByRole("button", { name: "Decrypt file", exact: true }).click();
    await expect(appAlert(page)).toContainText("Wrong password or damaged file.");

    // Now decrypt with the real password and verify exact byte equality.
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Decrypt file", exact: true }).click();
    await expect(page.getByText("Decrypted file ready")).toBeVisible({ timeout: 20_000 });

    const decDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Download secret-report\.bin/i }).click();
    const decDownload = await decDownloadPromise;
    const decPath = await decDownload.path();
    const decryptedBytes = await readFile(decPath!);
    expect(decryptedBytes.equals(original)).toBe(true);

    // Verify zero outside requests and zero requests containing the password.
    const origin = new URL(page.url()).origin;
    expect(tracker.external(origin)).toEqual([]);
    expect(tracker.containing(password)).toEqual([]);
  });

  test("round-trips armored text encryption and confirms HTTP 200 on all internal links", async ({ page, request }) => {
    const res = await page.goto("/tools/encrypt-file");
    expect(res?.status()).toBe(200);

    await page.getByRole("radiogroup", { name: "Input type" }).getByText("Text").click();
    const secret = "Top secret project coordinates — 42°N, 12°E";
    const password = "long-text-passphrase-2026";
    await page.getByRole("textbox", { name: "Plaintext", exact: true }).fill(secret);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Encrypt text", exact: true }).click();

    const resultBox = page.getByRole("textbox", { name: "Result", exact: true });
    await expect(resultBox).toHaveValue(/BEGIN TOOLWRIGHT ENCRYPTED MESSAGE/, { timeout: 20_000 });
    const armored = await resultBox.inputValue();

    await page.getByRole("radiogroup", { name: "Action" }).getByText("Decrypt").click();
    await page.getByRole("textbox", { name: "Encrypted message", exact: true }).fill(armored);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Decrypt text", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Result", exact: true })).toHaveValue(secret, { timeout: 20_000 });

    // Confirm every internal link returns 200.
    const hrefs = await page.$$eval('a[href^="/"]', (els) =>
      Array.from(new Set(els.map((el) => el.getAttribute("href")!).filter((h) => h && !h.startsWith("//")))),
    );
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of hrefs) {
      const r = await request.get(href);
      expect(r.status(), `Link ${href} returned ${r.status()}`).toBe(200);
    }
  });
});
