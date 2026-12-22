import { describe, expect, it } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import { ProviderError } from "../ai/types";
import { createModelCatalog } from "./model-catalog";
import { createModelResolver } from "./resolve-model";

const MODEL = {
  id: "acme/haiku",
  name: "Acme Haiku",
  contextLength: 8000,
  pricing: { input: 1, output: 2 },
  supports: { tools: true, structuredOutputs: true, jsonMode: true },
};

function setup() {
  const provider = createScriptedProvider({ models: [MODEL] });
  return { provider, resolve: createModelResolver(createModelCatalog(provider), provider.id) };
}

describe("resolving a story's model", () => {
  it("finds the model the provider lists", async () => {
    const { resolve } = setup();

    await expect(resolve("acme/haiku", undefined)).resolves.toEqual(MODEL);
  });

  it("refuses a model the provider does not list, as an invalid request", async () => {
    const { resolve } = setup();

    await expect(resolve("acme/gone", undefined)).rejects.toMatchObject({
      constructor: ProviderError,
      kind: "invalid-request",
    });
  });

  it("asks the provider for its list once, however many stories resolve", async () => {
    const { provider, resolve } = setup();

    await resolve("acme/haiku", undefined);
    await resolve("acme/haiku", undefined);

    expect(provider.log.filter(({ operation }) => operation === "listModels")).toHaveLength(1);
  });

  it("does not answer for a reply the user already stopped", async () => {
    const { resolve } = setup();
    const stopped = new AbortController();
    stopped.abort();

    await expect(resolve("acme/haiku", stopped.signal)).rejects.toBeDefined();
  });
});
