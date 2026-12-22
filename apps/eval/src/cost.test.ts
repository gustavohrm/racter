import { createScriptedProvider } from "@racter/app/ai/scripted";
import { expect, it } from "vitest";

import { meter, price } from "./cost.ts";
import { models } from "./fixtures.ts";
it("rounds prompt and answer separately at four characters per token", () => {
  expect(price(models[0]!, { input: 5, output: 4 })).toBeCloseTo(0.000004, 10);
});
it("does not charge an estimated prompt when a key usage check prevents dispatch", async () => {
  const provider = createScriptedProvider();
  const wallet = meter(
    {
      ...provider,
      streamText() {
        throw new Error("blocked before dispatch");
      },
    },
    { budget: 1 },
  );
  async function consume() {
    for await (const event of wallet.provider.streamText({ model: models[0]!, instructions: "abcd", messages: [] })) {
      expect(event).toBeDefined();
    }
  }
  await expect(consume()).rejects.toThrow("blocked");
  expect(wallet.spent()).toBe(0);
});
it("meters each provider call, even within a single reply", async () => {
  const provider = createScriptedProvider({ streams: [{ chunks: ["abcd"] }] });
  const wallet = meter(provider, { budget: 0.000003 });
  const request = { model: models[0]!, instructions: "abcd", messages: [] };
  async function consume() {
    for await (const event of wallet.provider.streamText(request)) {
      expect(event).toBeDefined();
    }
  }
  await consume();
  expect(wallet.spent()).toBeCloseTo(0.000003, 10);
  await expect(consume()).rejects.toMatchObject({ kind: "aborted" });
  expect(provider.log).toHaveLength(1);
});
