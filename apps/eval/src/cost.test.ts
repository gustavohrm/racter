import { createScriptedProvider } from "@racter/app/ai/scripted";
import { createFakeEmbedder } from "@racter/app/memory/fake";
import { PIPELINE_VERSIONS } from "@racter/app/simulation";
import { expect, it } from "vitest";

import { estimatePlay, meter, price } from "./cost.ts";
import { loadTranscript } from "./data.ts";
import { models, temporary } from "./fixtures.ts";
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
it("allows the baseline's notes the memory Reflect may have written by each probe, up to their budget", async () => {
  const transcript = await loadTranscript(await temporary(), "harbour");
  const baseline = (recentMessagesContextShare: number) => ({
    transcript,
    model: models[0]!,
    options: { ...PIPELINE_VERSIONS.baseline, values: { recentMessagesContextShare } },
    provider: createScriptedProvider(),
    embedder: createFakeEmbedder(),
  });

  // A 16,000-token window gives notes 1,000 characters at a share of 1/64, and 64,000 at a share of 1. The probes
  // follow one and two replies, whose reflections may write 2,000 characters each: capped, the notes hold 1,000
  // and 1,000; open, 2,000 and 4,000. The 4,000 characters between them cost USD 0.001 at USD 1 per million tokens.
  const capped = estimatePlay(baseline(1 / 64), true);
  const open = estimatePlay(baseline(1), true);

  expect(open - capped).toBeCloseTo(0.001, 10);
});

it("does not estimate reflection, belief revision or summary work after a probe", async () => {
  const root = await temporary();
  const transcript = await loadTranscript(root, "harbour");
  const base = {
    transcript: { ...transcript, probes: [transcript.probes[1]!] },
    model: models[0]!,
    options: { ...PIPELINE_VERSIONS.baseline },
    provider: createScriptedProvider(),
    embedder: createFakeEmbedder(),
  };
  const withDefaultInterval = estimatePlay(base, true);
  const withRevisionAtProbe = estimatePlay(
    { ...base, options: { ...base.options, values: { beliefRevisionInterval: 3 } } },
    true,
  );
  expect(withRevisionAtProbe).toBe(withDefaultInterval);
});
