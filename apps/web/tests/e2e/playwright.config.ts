import { defineConfig, devices } from "@playwright/test";

// The smoke test of the built site in a real browser. It is not part of `pnpm test`: it builds the site, serves
// it, and drives Chromium, so it runs with `pnpm --filter @racter/web test:e2e`. Nothing leaves the machine:
// the test answers every request to OpenRouter itself.
const ORIGIN = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  // One retry in CI, as docs/stack-tests.md sets for browser tests; a test that needs it shows as flaky.
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL: ORIGIN, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // The working directory is apps/web, where the build and the preview are.
    command: "pnpm build && pnpm preview --host 127.0.0.1 --port 4173 --strictPort",
    cwd: "../..",
    url: ORIGIN,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
