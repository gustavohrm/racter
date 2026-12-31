import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// Testing Library waits one second by default, too short for the page to settle when the machine is busy.
configure({ asyncUtilTimeout: 5000 });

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
