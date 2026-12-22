import { afterEach, describe, expect, it, vi } from "vitest";

import { isStorageKept, requestPersistence } from "./persistence";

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

describe("asking whether the browser keeps storage", () => {
  it("says what the browser answers", async () => {
    vi.stubGlobal("navigator", { storage: { persisted: vi.fn().mockResolvedValue(true) } });

    await expect(isStorageKept()).resolves.toBe(true);
  });

  it("says nothing in a browser that has no answer or fails to give one", async () => {
    vi.stubGlobal("navigator", {});
    await expect(isStorageKept()).resolves.toBeUndefined();

    vi.stubGlobal("navigator", { storage: { persisted: vi.fn().mockRejectedValue(new Error("no")) } });
    await expect(isStorageKept()).resolves.toBeUndefined();
  });
});
