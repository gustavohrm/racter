import { copyFile } from "node:fs/promises";
import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { createFakeEmbedder } from "@racter/app/memory/fake";
import { expect, it } from "vitest";

import { loadTranscript } from "./data.ts";
import { models, temporary, reflection } from "./fixtures.ts";
import { buildMemory, cacheFile, probeReply, readCache, simulationHash } from "./memory.ts";

it("changes cache identity for every input to memory", async () => {
  const key = {
    transcript: "abc",
    version: "baseline" as const,
    options: {},
    model: "a/cheap",
    source: await simulationHash(),
  };
  const variants = [
    key,
    { ...key, transcript: "def" },
    { ...key, version: "full" as const },
    { ...key, options: { values: { minRecentMessages: 7 } } },
    { ...key, model: "b/mid" },
    { ...key, source: "changed" },
  ];
  expect(new Set(variants.map((item) => cacheFile("root", item))).size).toBe(6);
});
it("restores the early snapshot from disk without future facts, messages or another probe", async () => {
  const root = await temporary();
  const transcript = await loadTranscript(root, "harbour");
  const provider = createScriptedProvider({
    objects: [
      reflection,
      { ...reflection, facts: [{ ref: "", text: "Future fact" }] },
      reflection,
      reflection,
      reflection,
    ],
    streams: [{ chunks: ["First probe reply"] }, { chunks: ["Second reply"] }, { chunks: ["Late reply"] }],
  });
  const prompts: string[] = [];
  const session = {
    transcript,
    model: models[0]!,
    options: { design: "baseline" as const },
    embedder: createFakeEmbedder(),
    provider: {
      ...provider,
      streamText(request: Parameters<typeof provider.streamText>[0]) {
        prompts.push(JSON.stringify(request.messages));
        return provider.streamText(request);
      },
    },
  };
  const file = cacheFile(root, {
    transcript: transcript.hash,
    model: session.model.id,
    options: session.options,
    version: "baseline",
    source: "code",
  });
  expect(await readCache(file, transcript)).toBeUndefined();
  await buildMemory(session, file);
  const wrongFile = join(root, "different-model.json");
  await copyFile(file, wrongFile);
  expect(await readCache(wrongFile, transcript)).toBeUndefined();
  const memory = await readCache(file, transcript);
  expect(memory).toBeDefined();
  const run = { ...session, memory: memory! };
  expect(await probeReply(run, transcript.probes[0]!)).toBe("First probe reply");
  await probeReply(run, transcript.probes[0]!);
  await probeReply(run, transcript.probes[1]!);
  expect(prompts[0]).toContain("Kestrel");
  expect(prompts[0]).not.toMatch(/Future fact|shipwreck/);
  expect(prompts[1]).not.toContain("First probe reply");
  expect(prompts[2]).toContain("Future fact");
  expect(prompts[2]).toContain("shipwreck");
  expect(provider.log.filter((x) => x.operation === "generateObject")).toHaveLength(5);
});
