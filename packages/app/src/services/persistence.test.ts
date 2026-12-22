import { afterEach, describe, expect, it, vi } from "vitest";

import { requestPersistence } from "./persistence";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("asking the browser to keep storage", () => {
  it("calls persist once", async () => {
    const persist = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("navigator", { storage: { persist } });

    await requestPersistence();

    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("does nothing in a browser without the storage API", async () => {
    vi.stubGlobal("navigator", {});

    await expect(requestPersistence()).resolves.toBeUndefined();
  });

  it("does not fail when the browser refuses", async () => {
    vi.stubGlobal("navigator", { storage: { persist: vi.fn().mockRejectedValue(new Error("no")) } });

    await expect(requestPersistence()).resolves.toBeUndefined();
  });
});
