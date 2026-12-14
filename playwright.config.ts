import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

// Other engines run only when asked for: E2E_BROWSERS=webkit (or firefox, or both, comma separated) with
// --project=webkit. WebKit needs the forwarder in scripts/e2e-forwarder.mjs, see docs/testing.md.
const extraBrowsers = (process.env.E2E_BROWSERS ?? "").split(",").map((b) => b.trim());

export default defineConfig({
  testDir: "./e2e",
  // Visual snapshots have per-OS baselines, so they only run when asked for (pnpm run e2e:visual).
  grepInvert: process.argv.some((a) => a.includes("visual")) ? undefined : /@visual/,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    acceptDownloads: true,
    serviceWorkers: "allow",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /(responsive|home)\.spec\.ts/ },
    ...(extraBrowsers.includes("webkit") ? [{ name: "webkit", use: { ...devices["Desktop Safari"] } }] : []),
    ...(extraBrowsers.includes("firefox") ? [{ name: "firefox", use: { ...devices["Desktop Firefox"] } }] : []),
  ],
  // Tests run against the production build, which is what users get (CSP, service worker and all).
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "pnpm run build && pnpm run start",
        env: { PORT: String(PORT) },
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 300_000,
        stdout: "ignore",
        stderr: "pipe",
      },
});
