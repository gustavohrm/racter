import { defineConfig } from "vitest/config";

// No test needs a DOM yet. The first component test adds `environment: "jsdom"` here.
export default defineConfig({
  test: {
    name: "app",
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
