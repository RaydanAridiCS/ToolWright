import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "core",
          environment: "node",
          include: ["packages/core/tests/**/*.test.ts"],
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: "db",
          environment: "node",
          include: ["packages/db/tests/**/*.test.ts"],
          testTimeout: 30_000,
        },
      },
      {
        esbuild: { jsx: "automatic" },
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["packages/ui/tests/**/*.test.tsx", "packages/tools/tests/**/*.test.{ts,tsx}", "apps/web/tests/**/*.test.{ts,tsx}"],
          setupFiles: ["./vitest.setup.ts"],
          testTimeout: 30_000,
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.{ts,tsx}"],
      exclude: ["**/*.generated.ts", "**/index.ts"],
      reporter: ["text-summary", "html"],
      // A floor, not a target. Measured 2026-12-13: statements and lines 70.81%, branches 81.06%, functions 64.59%.
      // Each is set just under that, so coverage can go up but not quietly down. Raise a number when coverage rises;
      // lower one only with a reason in the commit message.
      thresholds: { statements: 70.5, lines: 70.5, branches: 80.5, functions: 64 },
    },
  },
});
