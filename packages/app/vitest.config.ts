import { defineConfig } from "vitest/config";

// jsdom gives component tests a DOM. The tests that need none (storage, ai) run unchanged under it.
export default defineConfig({
  test: {
    name: "app",
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
    // Above the wait src/test/setup.ts sets, so a missing element is reported by name, not as a timeout.
    testTimeout: 15_000,
  },
});
