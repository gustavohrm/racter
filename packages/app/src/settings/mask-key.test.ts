import { describe, expect, it } from "vitest";

import { maskKey } from "./mask-key";

describe("maskKey", () => {
  it("keeps the OpenRouter prefix and the last four characters", () => {
    expect(maskKey("sk-or-fake-key-for-tests-abcd")).toBe("sk-or-…abcd");
  });

  it("keeps only the last four characters of a key with another start", () => {
    expect(maskKey("fake-key-for-tests-0000")).toBe("…0000");
  });

  it("shows nothing of a key too short to show a part of safely", () => {
    expect(maskKey("short-key")).toBe("…");
  });
});
