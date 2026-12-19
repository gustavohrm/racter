import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/browser/**/*.test.ts"],
    // Vitest owns retries in Browser Mode, including when Playwright drives the browser.
    retry: process.env.CI ? 1 : 0,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [
        { name: "app-chromium", browser: "chromium" },
        { name: "app-firefox", browser: "firefox" },
        { name: "app-webkit", browser: "webkit" },
      ],
    },
  },
});
