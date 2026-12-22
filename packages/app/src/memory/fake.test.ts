import { describe, expect, it } from "vitest";

import { describeEmbedderContract } from "./contract";
import { createFakeEmbedder } from "./fake";

describeEmbedderContract("fake", () => ({
  embedder: createFakeEmbedder(),
  createBroken: () => createFakeEmbedder({ failToLoad: true }),
}));

describe("createFakeEmbedder", () => {
  it("puts texts that share words closer than texts that share none", async () => {
    const [query, shared, unrelated] = await createFakeEmbedder().embed([
      "the stolen ledger",
      "Mara hid the ledger",
      "rain over the harbour",
    ]);
    const dot = (a: Float32Array, b: Float32Array) => a.reduce((sum, value, index) => sum + value * b[index]!, 0);
    expect(dot(query!, shared!)).toBeGreaterThan(dot(query!, unrelated!));
  });

  it("gives a text without words a unit vector", async () => {
    const [vector] = await createFakeEmbedder().embed(["  ...  "]);
    expect(vector!.reduce((sum, value) => sum + value * value, 0)).toBeCloseTo(1);
  });
});
