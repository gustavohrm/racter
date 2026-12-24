import { copyFile, mkdir, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { createFakeEmbedder } from "@racter/app/memory/fake";
import { expect, it } from "vitest";

import { loadTranscript } from "./data.ts";
import { files, models, temporary, reflection } from "./fixtures.ts";
import { buildMemory, cacheFile, memoryInputs, probeReply, readCache, appSourceHash, cleanCache } from "./memory.ts";

async function importGraph() {
  const root = await temporary();
  const entry = join(root, "cli.ts");
  const pkg = join(root, "node_modules", "@racter", "app");
  const dir = join(pkg, "src");
  await mkdir(join(dir, "simulation"), { recursive: true });
  const exports = {
    "./simulation": "./src/simulation/index.ts",
    "./memory": "./src/model.ts",
    "./ai": "./src/provider.ts",
    "./ui": "./src/ui.ts",
  };
  await Promise.all([
    writeFile(join(pkg, "package.json"), JSON.stringify({ name: "@racter/app", type: "module", exports })),
    writeFile(entry, 'import "./run.ts"; void import("@racter/app/ai");'),
    writeFile(join(root, "run.ts"), 'import { play } from "@racter/app/simulation";'),
    writeFile(join(root, "run.test.ts"), 'import "@racter/app/ui";'),
    writeFile(join(dir, "simulation", "index.ts"), 'export { play } from "./engine";'),
    writeFile(join(dir, "simulation", "engine.ts"), 'import "@racter/app/memory"; export function play() {}'),
    writeFile(join(dir, "model.ts"), 'import manifest from "./model.json"; import "./simulation/index";'),
    writeFile(join(dir, "model.json"), '{"revision":1}'),
    writeFile(join(dir, "provider.ts"), "export const version=1;"),
    writeFile(join(dir, "ui.ts"), 'export const label="first";'),
  ]);
  async function key() {
    const source = await appSourceHash(dir, entry);
    return cacheFile(root, {
      source,
      memoryHash: "abc",
      ...memoryInputs({}),
      model: "a/cheap",
      embedder: "mini",
    });
  }
  return { dir, entry, key };
}

it("keeps cached memory when only UI code, tests or host text change", async () => {
  const { dir, entry, key } = await importGraph();
  const original = await key();
  await Promise.all([
    writeFile(join(dir, "ui.ts"), 'export const label="changed";'),
    writeFile(join(dir, "model.test.ts"), "export {};"),
    writeFile(entry, 'import "./run.ts"; void import("@racter/app/ai"); // import "@racter/app/ui";'),
  ]);
  expect(await key()).toBe(original);
});
it.each([
  ["simulation/engine.ts", 'import "@racter/app/memory"; export function play(){return 1;}'],
  ["provider.ts", "export const version=2;"],
  ["model.json", '{"revision":2}'],
])("invalidates memory when a transitive app import changes in %s", async (file, change) => {
  const { dir, key } = await importGraph();
  const original = await key();
  await writeFile(join(dir, file), change);
  expect(await key()).not.toBe(original);
});
it("cleans only generated memory files including caches no longer in any run", async () => {
  const root = await temporary();
  expect(await cleanCache(root)).toBe(0);
  const dir = join(root, ".out", "cache");
  await mkdir(dir, { recursive: true });
  const file = "a".repeat(64) + ".json";
  await Promise.all([
    writeFile(join(dir, file), "{}"),
    writeFile(join(dir, "notes.json"), "{}"),
    writeFile(join(root, ".out", file), "{}"),
  ]);
  expect(await cleanCache(root)).toBe(1);
  expect(await readdir(dir)).toEqual(["notes.json"]);
  expect(await readdir(join(root, ".out"))).toContain(file);
});

it("changes cache identity for every input to memory", async () => {
  const key = {
    memoryHash: "abc",
    values: {
      recentMessagesContextShare: 0.25,
      charactersPerToken: 4,
      minRecentMessages: 12,
      maxRelationshipChange: 1,
      driftAfterQuietReplies: 6,
      driftFromEndAfterQuietReplies: 2,
      beliefRevisionInterval: 5,
      maxRecallQueries: 4,
      recalledMemories: 6,
      maxNewEpisodes: 3,
      maxNewFacts: 3,
      maxNewIntentions: 2,
      maxNewGrudges: 1,
      maxRoundMessages: 3,
      turnMessages: 12,
      maxQuietMessages: 12,
      maxAppraisalRevisions: 1,
    },
    boundedEmotions: true,
    model: "a/cheap",
    source: await appSourceHash(),
    embedder: "mini",
  };
  const variants = [
    key,
    { ...key, memoryHash: "def" },
    { ...key, values: { ...key.values, minRecentMessages: 7 } },
    { ...key, boundedEmotions: false },
    { ...key, model: "b/mid" },
    { ...key, source: "changed" },
    { ...key, embedder: "other" },
  ];
  expect(new Set(variants.map((item) => cacheFile("root", item))).size).toBe(7);
});
it("keeps the memory cache identity when probes or manifest text changes", async () => {
  const root = await temporary();
  const before = await loadTranscript(root, "harbour");
  const file = cacheFile(root, {
    memoryHash: before.memoryHash,
    ...memoryInputs({}),
    model: "a/cheap",
    source: "code",
    embedder: "mini",
  });
  await writeFile(
    join(root, "transcripts", "harbour", "probes.json"),
    JSON.stringify([{ ...files["probes.json"][1], checks: "Changed check." }]),
  );
  await writeFile(
    join(root, "transcripts", "harbour", "manifest.json"),
    JSON.stringify({
      ...files["manifest.json"],
      items: [{ ...files["manifest.json"].items[0], text: "Changed event." }],
    }),
  );
  const after = await loadTranscript(root, "harbour");
  expect(
    cacheFile(root, {
      memoryHash: after.memoryHash,
      ...memoryInputs({}),
      model: "a/cheap",
      source: "code",
      embedder: "mini",
    }),
  ).toBe(file);
});

it("does not reflect after a probe reply is done", async () => {
  const root = await temporary();
  const transcript = await loadTranscript(root, "harbour");
  const provider = createScriptedProvider({
    objects: [reflection, reflection],
    streams: [{ chunks: ["Saved reply"] }],
  });
  const session = {
    transcript,
    model: models[0]!,
    options: { design: "baseline" as const },
    embedder: createFakeEmbedder(),
    provider,
  };
  const file = cacheFile(root, {
    memoryHash: transcript.memoryHash,
    values: {
      recentMessagesContextShare: 0.25,
      charactersPerToken: 4,
      minRecentMessages: 12,
      maxRelationshipChange: 1,
      driftAfterQuietReplies: 6,
      driftFromEndAfterQuietReplies: 2,
      beliefRevisionInterval: 5,
      maxRecallQueries: 4,
      recalledMemories: 6,
      maxNewEpisodes: 3,
      maxNewFacts: 3,
      maxNewIntentions: 2,
      maxNewGrudges: 1,
      maxRoundMessages: 3,
      turnMessages: 12,
      maxQuietMessages: 12,
      maxAppraisalRevisions: 1,
    },
    boundedEmotions: true,
    model: session.model.id,
    source: "code",
    embedder: session.embedder.model,
  });
  const memory = await buildMemory(session, file);
  const before = provider.log.filter((entry) => entry.operation === "generateObject").length;

  await expect(probeReply({ ...session, memory }, transcript.probes[1]!)).resolves.toEqual({
    text: "Saved reply",
    isFiltered: false,
    isStopped: false,
  });
  expect(provider.log.filter((entry) => entry.operation === "streamText")).toHaveLength(1);
  expect(provider.log.filter((entry) => entry.operation === "generateObject")).toHaveLength(before);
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
    memoryHash: transcript.memoryHash,
    ...memoryInputs(session.options),
    model: session.model.id,
    source: "code",
    embedder: session.embedder.model,
  });
  expect(await readCache(file, transcript)).toBeUndefined();
  await buildMemory(session, file);
  const wrongFile = join(root, "different-model.json");
  await copyFile(file, wrongFile);
  expect(await readCache(wrongFile, transcript)).toBeUndefined();
  const memory = await readCache(file, transcript);
  expect(memory).toBeDefined();
  const run = { ...session, memory: memory! };
  expect(await probeReply(run, transcript.probes[0]!)).toEqual({
    text: "First probe reply",
    isFiltered: false,
    isStopped: false,
  });
  await probeReply(run, transcript.probes[0]!);
  await probeReply(run, transcript.probes[1]!);
  expect(prompts[0]).toContain("Kestrel");
  expect(prompts[0]).not.toMatch(/Future fact|shipwreck/);
  expect(prompts[1]).not.toContain("First probe reply");
  expect(prompts[2]).toContain("Future fact");
  expect(prompts[2]).toContain("shipwreck");
  expect(provider.log.filter((x) => x.operation === "generateObject")).toHaveLength(2);
});
