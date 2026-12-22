import { randomUUID } from "node:crypto";

import { object, string } from "@codenhub/validation";
import { createOpenRouterProvider } from "@racter/app/ai/openrouter";
import { createScriptedProvider } from "@racter/app/ai/scripted";
import { ProviderError, type ObjectRequest, type TextProvider, type TextEvent } from "@racter/app/ai/types";
import { expect, it } from "vitest";

import { meter } from "./cost.ts";
import { models } from "./fixtures.ts";
import { withRetries } from "./retry.ts";
import { trackSpend } from "./spend.ts";

const request = {
  model: models[0]!,
  instructions: "abcd",
  messages: [],
  name: "answer",
  schema: object({ value: string({ max: 10 }) }),
};
function failure(status: number) {
  return new ProviderError({
    provider: "openrouter",
    kind: status === 429 ? "rate-limit" : status === 0 ? "network" : "unknown",
    cause: { status },
    retryAfterMs: status === 429 ? 1500 : undefined,
  });
}
function delays() {
  const values: number[] = [];
  return {
    values,
    wait: async (ms: number) => {
      values.push(ms);
    },
  };
}
async function collect(events: AsyncIterable<TextEvent>) {
  let result = "";
  for await (const event of events) {
    if (event.type === "text") {
      result += event.text;
    }
  }
  return result;
}
it.each([429, 503, 599, 0])("retries a real adapter request on HTTP or transport failure %i", async (status) => {
  const key = randomUUID();
  let calls = 0;
  const tracker = trackSpend(key, async () => {
    calls++;
    if (status === 0) {
      throw new TypeError("offline");
    }
    return Response.json({ error: { code: status, message: "failed" } }, { status });
  });
  const provider = withRetries(createOpenRouterProvider({ getKey: async () => key, fetch: tracker.fetch }), {
    ...tracker,
    ...delays(),
  });
  await expect(
    provider.generateObject({ ...request, messages: [{ role: "user", content: "line" }] }),
  ).rejects.toBeInstanceOf(ProviderError);
  expect(calls).toBe(7);
  calls = 0;
  await expect(
    collect(provider.streamText({ ...request, messages: [{ role: "user", content: "line" }] })),
  ).rejects.toBeInstanceOf(ProviderError);
  expect(calls).toBe(7);
});
it("retries rate limits, every 5xx and network errors with doubling backoff", async () => {
  const waits = delays();
  const base = createScriptedProvider({ models });
  const errors = [failure(429), failure(599), failure(0)];
  const provider = withRetries(
    {
      ...base,
      async listModels() {
        if (errors.length) {
          throw errors.shift();
        }
        return models;
      },
    },
    waits,
  );
  expect(await provider.listModels()).toEqual(models);
  expect(waits.values).toEqual([1500, 2000, 4000]);
});
it("stops after seven attempts on persistent provider unavailability", async () => {
  let calls = 0;
  const waits = delays();
  const provider = withRetries(
    {
      ...createScriptedProvider(),
      async generateObject() {
        calls++;
        throw new ProviderError({ provider: "openrouter", kind: "unavailable" });
      },
    },
    waits,
  );
  await expect(provider.generateObject(request)).rejects.toMatchObject({ kind: "unavailable" });
  expect(calls).toBe(7);
  expect(waits.values).toEqual([1000, 2000, 4000, 8000, 16000, 32000]);
});
it("does not retry permanent errors", async () => {
  const waits = delays();
  const provider = withRetries(
    {
      ...createScriptedProvider(),
      async generateObject() {
        throw failure(400);
      },
    },
    waits,
  );
  await expect(provider.generateObject(request)).rejects.toMatchObject({ kind: "unknown" });
  expect(waits.values).toHaveLength(0);
});
it("does not send a queued summary after reflection exhausts its retries", async () => {
  const names: string[] = [];
  const provider = withRetries(
    {
      ...createScriptedProvider(),
      async generateObject<T>(r: ObjectRequest<T>) {
        names.push(r.name);
        throw failure(503);
      },
    },
    delays(),
  );
  const outcomes = await Promise.allSettled([
    provider.generateObject(request),
    provider.generateObject({ ...request, name: "summary" }),
  ]);
  expect(outcomes.map((o) => o.status)).toEqual(["rejected", "rejected"]);
  expect(names).toEqual(Array(7).fill("answer"));
});
it("discards interrupted stream text and charges for each attempted prompt and partial answer", async () => {
  const source = createScriptedProvider({
    streams: [{ chunks: ["bad", "next"], failure: { kind: "network", at: 1 } }, { chunks: ["good"] }],
  });
  const wallet = meter(source, { budget: 1 });
  const provider = withRetries(wallet.provider, delays());
  expect(await collect(provider.streamText(request))).toBe("good");
  expect(wallet.spent()).toBeCloseTo(0.000006, 10);
});
it("charges failed structured attempts and checks the estimate before dispatching a retry", async () => {
  let attempts = 0;
  const source: TextProvider = {
    ...createScriptedProvider(),
    async generateObject<T>(_req: ObjectRequest<T>) {
      attempts++;
      throw failure(503);
    },
  };
  const wallet = meter(source, { budget: 0.000002 });
  const provider = withRetries(wallet.provider, delays());
  await expect(provider.generateObject(request)).rejects.toMatchObject({ kind: "aborted" });
  expect(attempts).toBe(2);
  expect(wallet.blocked()).toBe(true);
  expect(wallet.spent()).toBeCloseTo(0.000002, 10);
});
