import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { createFakeEmbedder } from "@racter/app/memory/fake";
import { afterEach, expect, it, vi } from "vitest";

import { parseConfig, loadTranscript } from "./data.ts";
import { config, models, pair, temporary, reflection } from "./fixtures.ts";
import { calibrate } from "./judge.ts";
import { run } from "./run.ts";

afterEach(() => vi.unstubAllEnvs());
const verdict = { choice: "A", reason: "More consistent." };
const steps = [
  { queries: [] },
  {
    notices: "fog",
    feeling: "alert",
    wants: "leave",
    action: "row",
    relationshipChange: reflection.relationshipChange,
    changeCause: "",
    mood: "alert",
  },
  { verdict: "ok", note: "" },
  reflection,
];

async function setup(cached = false) {
  const root = await temporary();
  await calibrate({
    root,
    provider: createScriptedProvider({ objects: Array(30).fill(verdict) }),
    model: models[3]!,
    pairs: Array(30).fill(pair),
    ask: async () => "A",
  });
  const logs: string[] = [];
  const provider = scripted(cached);
  return {
    root,
    provider,
    config: parseConfig(config),
    transcripts: [await loadTranscript(root, "harbour")],
    embedder: createFakeEmbedder(),
    logs,
    print: (line: string) => logs.push(line),
    confirm: async () => true,
    now: () => new Date("2026-12-19T00:00:00Z"),
  };
}
function scripted(cached = false) {
  const history = cached ? [] : [reflection, reflection, reflection, reflection];
  return createScriptedProvider({
    models,
    objects: Array.from({ length: 3 }, () => [...history, ...steps, reflection, ...steps, reflection, verdict]).flat(),
    streams: Array.from({ length: 3 }, () => ["Kestrel", "Unknown", "Row", "Wait"])
      .flat()
      .map((text) => ({ chunks: [text] })),
  });
}

it("writes paired results, raw evidence and hashes without leaking the environment key", async () => {
  const marker = randomUUID();
  vi.stubEnv("OPENROUTER_API_KEY", marker);
  const options = await setup();
  const result = await run(options);
  const report = await readFile(result!.report, "utf8");
  for (const value of [
    "2026-12-19",
    "full",
    "baseline",
    "a/cheap",
    "b/mid",
    "c/strong",
    "d/judge",
    "harbour",
    "47",
    "recall",
    "voice",
    "100.0%",
    "0.0%",
    "Wilson",
    "Estimated",
    "No difference",
  ]) {
    expect(report).toContain(value);
  }
  expect(report).toMatch(/[a-f0-9]{64}/);
  const files = (await readdir(options.root, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
  expect(files.some((f) => f.name === "pairs.json")).toBe(true);
  expect(files.some((f) => f.name === "replies.json")).toBe(true);
  expect(files.some((f) => f.name === "judgments.json")).toBe(true);
  const texts = await Promise.all(files.map((f) => readFile(join(f.parentPath, f.name), "utf8")));
  expect([...texts, ...options.logs, JSON.stringify(options.provider.log)].some((text) => text.includes(marker))).toBe(
    false,
  );
});

it("reuses cached reflections and removes them from the preflight estimate", async () => {
  const options = await setup();
  const first = await run(options);
  const provider = scripted(true);
  const second = await run({ ...options, provider });
  expect(second!.estimate).toBeLessThan(first!.estimate);
  expect(options.provider.log.length - provider.log.length).toBe(12);
  expect(second!.report).not.toBe(first!.report);
});
it("stops at the first request over budget and reports progress", async () => {
  const options = await setup();
  const result = await run({ ...options, config: { ...options.config, budget: 0.00000001 } });
  expect(options.provider.log.map((x) => x.operation)).toEqual(["listModels", "generateObject"]);
  expect(await readFile(result!.report, "utf8")).toContain("Budget reached");
});
it("does not misreport a provider failure as a normal budget stop", async () => {
  const options = await setup();
  const provider = createScriptedProvider({ models });
  await expect(run({ ...options, provider, config: { ...options.config, budget: 0.00000001 } })).rejects.toMatchObject({
    kind: "invalid-output",
  });
});
it("refuses to run before calibration without requesting models", async () => {
  const options = await setup();
  await expect(run({ ...options, root: await temporary() })).rejects.toThrow(/calibrat/);
  expect(options.provider.log).toHaveLength(0);
});
it("prints the estimate and makes no paid request if declined", async () => {
  const options = await setup();
  expect(await run({ ...options, confirm: async () => false })).toBeUndefined();
  expect(options.logs.join("")).toMatch(/Estimated.*USD/);
  expect(options.provider.log.map((x) => x.operation)).toEqual(["listModels"]);
});
it("refuses missing prices instead of treating them as free", async () => {
  const options = await setup();
  const provider = createScriptedProvider({
    models: models.map((m) => ({ ...m, pricing: { input: null, output: null } })),
  });
  await expect(run({ ...options, provider })).rejects.toThrow(/price/);
});
it("does not play ablations if the full pipeline has not won", async () => {
  const options = await setup();
  const result = await run({
    ...options,
    config: parseConfig({ ...config, versions: [...config.versions, "without-check"] }),
  });
  expect(options.provider.log.filter((x) => x.operation === "streamText")).toHaveLength(12);
  expect(await readFile(result!.report, "utf8")).toContain("Ablations skipped");
});
it("tests ablations against the same full replies once full wins the panel", async () => {
  const options = await setup();
  const root = await temporary({
    "probes.json": [
      { kind: "recall", point: 2, message: "Name?", expected: "Kestrel" },
      { kind: "scene", point: 4, message: "What happened?", expected: "shipwreck" },
    ],
  });
  await calibrate({
    root,
    provider: createScriptedProvider({ objects: Array(30).fill(verdict) }),
    model: models[3]!,
    pairs: Array(30).fill(pair),
    ask: async () => "A",
  });
  const first = Array.from({ length: 3 }, () => [
    reflection,
    reflection,
    reflection,
    reflection,
    ...steps,
    reflection,
    ...steps,
    reflection,
  ]).flat();
  const second = Array.from({ length: 3 }, () => [
    reflection,
    reflection,
    steps[0],
    steps[1],
    reflection,
    steps[0],
    steps[1],
    reflection,
  ]).flat();
  const streams = Array.from({ length: 3 }, () => ["Kestrel", "Unknown", "shipwreck", "Unknown"])
    .flat()
    .concat(Array(6).fill("Unknown"))
    .map((text) => ({ chunks: [text] }));
  const provider = createScriptedProvider({ models, objects: [...first, ...second], streams });
  const result = await run({
    ...options,
    root,
    transcripts: [await loadTranscript(root, "harbour")],
    provider,
    config: parseConfig({ ...config, versions: ["full", "baseline", "without-check"] }),
  });
  expect(provider.log.filter((x) => x.operation === "streamText")).toHaveLength(18);
  const report = await readFile(result!.report, "utf8");
  expect(report).toMatch(/without-check \| all \| all \| 6 \| 100.0%.*\| full \|/);
});
