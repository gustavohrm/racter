import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest's globals are off, so Testing Library cannot register its own cleanup. The browser state a test
// leaves behind, the stored consent and the address, goes too, so the next test starts on a first visit.
// A test file that opts into the Node environment has no window, and nothing of the browser's to clean.
afterEach(() => {
  if (typeof window === "undefined") {
    return;
  }
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});
