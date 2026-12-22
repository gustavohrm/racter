import { describe, expect, it } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import type { ModelInfo, TextProvider } from "../ai/types";
import { ProviderError } from "../ai/types";
import { createModelCatalog } from "./model-catalog";

function listCalls(provider: ReturnType<typeof createScriptedProvider>) {
  return provider.log.filter((entry) => entry.operation === "listModels").length;
}

describe("the model catalog", () => {
  it("asks the provider once for any number of loads", async () => {
    const provider = createScriptedProvider();
    const catalog = createModelCatalog(provider);

    await Promise.all([catalog.load(), catalog.load()]);
    await catalog.load();

    expect(listCalls(provider)).toBe(1);
  });

  it("returns the provider's models", async () => {
    const models: ModelInfo[] = [
      {
        id: "test/one",
        name: "One",
        contextLength: 8000,
        pricing: { input: 1, output: 2 },
        supports: { tools: false, structuredOutputs: false, jsonMode: false },
      },
    ];

    expect(await createModelCatalog(createScriptedProvider({ models })).load()).toEqual(models);
  });

  it("asks again after a failed load", async () => {
    let calls = 0;
    const flaky: TextProvider = {
      ...createScriptedProvider(),
      async listModels() {
        calls += 1;
        if (calls === 1) {
          throw new ProviderError({ provider: "openrouter", kind: "network" });
        }
        return [];
      },
    };
    const catalog = createModelCatalog(flaky);

    await expect(catalog.load()).rejects.toBeInstanceOf(ProviderError);
    await expect(catalog.load()).resolves.toEqual([]);
    expect(calls).toBe(2);
  });
});
