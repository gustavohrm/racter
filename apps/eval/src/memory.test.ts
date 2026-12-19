import { copyFile, mkdir, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { createFakeEmbedder } from "@racter/app/memory/fake";
import { expect, it } from "vitest";

import { loadTranscript } from "./data.ts";
import { models, temporary, reflection } from "./fixtures.ts";
import { buildMemory, cacheFile, probeReply, readCache, appSourceHash, cleanCache } from "./memory.ts";

it("invalidates memory for app sources outside simulation but excludes tests and TSX", async () => {
  const dir = join(await temporary(), "app");
  await mkdir(join(dir, "memory"), { recursive: true });
  const file = join(dir, "memory", "model.ts");
  await writeFile(file, "first");
  const original = await appSourceHash(dir);
  await Promise.all([writeFile(join(dir, "app.tsx"), "ui"), writeFile(join(dir, "model.test.ts"), "test")]);
  expect(await appSourceHash(dir)).toBe(original);
  await writeFile(file, "changed");
  expect(await appSourceHash(dir)).not.toBe(original);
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
    transcript: "abc",
    version: "baseline" as const,
    options: {},
    model: "a/cheap",
    source: await appSourceHash(),
    embedder: "mini",
  };
  const variants = [
    key,
    { ...key, transcript: "def" },
    { ...key, version: "full" as const },
    { ...key, options: { values: { minRecentMessages: 7 } } },
    { ...key, model: "b/mid" },
    { ...key, source: "changed" },
    { ...key, embedder: "other" },
  ];
  expect(new Set(variants.map((item) => cacheFile("root", item))).size).toBe(7);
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
  expect(provider.log.filter((x) => x.operation === "generateObject")).toHaveLength(5);
});
