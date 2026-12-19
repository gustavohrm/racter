import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { ProviderError, type ObjectRequest, type TextProvider } from "@racter/app/ai/types";
import { createFakeEmbedder } from "@racter/app/memory/fake";
import { afterEach, expect, it, vi } from "vitest";

import { parseConfig, loadTranscript } from "./data.ts";
import { config, models, pair, temporary, reflection } from "./fixtures.ts";
import { calibrate } from "./judge.ts";
import { run } from "./run.ts";
import { trackSpend } from "./spend.ts";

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
    spend: trackSpend(randomUUID(), async () => Response.json({ data: { usage: 0 } })),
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

it("states the baseline's note budget on each panel model, with the run's overrides", async () => {
  const options = await setup();
  // Half of a 16,000-token window, at four characters per token.
  const values = { baseline: { recentMessagesContextShare: 0.5 } };

  const result = await run({ ...options, config: parseConfig({ ...config, values }) });

  const report = await readFile(result!.report, "utf8");
  expect(report).toContain("- Baseline notes: up to 32000 characters on a/cheap, 32000 on b/mid, 32000 on c/strong.");
});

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
  expect(report.split("\n").slice(0, 6).join(" ")).toMatch(/first run.*fewer.*only whether full beats baseline/i);
  expect(report).toContain("| baseline | all | Story: harbour | 6 |");
  const files = (await readdir(options.root, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
  expect(files.some((f) => f.name === "pairs.json")).toBe(true);
  expect(files.some((f) => f.name === "replies.json")).toBe(true);
  expect(files.some((f) => f.name === "judgments.json")).toBe(true);
  const texts = await Promise.all(files.map((f) => readFile(join(f.parentPath, f.name), "utf8")));
  expect([...texts, ...options.logs, JSON.stringify(options.provider.log)].some((text) => text.includes(marker))).toBe(
    false,
  );
});

it("judges exactly the filtered and stopped text visible in the app and counts each per model", async () => {
  const options = await setup();
  const streams = createScriptedProvider({
    streams: [
      { chunks: ["Kestrel"] },
      { chunks: ["No"] },
      { chunks: [], finishReason: "content-filter" },
      { chunks: ["x".repeat(100001)] },
      ...Array.from({ length: 8 }, () => ({ chunks: ["next"] })),
    ],
  });
  const seen: string[] = [];
  const base = options.provider;
  const provider: TextProvider = {
    ...base,
    streamText: streams.streamText,
    generateObject<T>(request: ObjectRequest<T>) {
      if (request.name === "judgment") {
        seen.push(request.messages[0]!.content);
      }
      return base.generateObject(request);
    },
  };
  const result = await run({ ...options, provider });
  const { A, B } = JSON.parse(seen[0]!);
  expect([A, B].sort()).toEqual(["", "x".repeat(100000)]);
  const report = await readFile(result!.report, "utf8");
  expect(report).toContain("| Version | Model | Replies | Filtered | Stopped |");
  expect(report).toContain("| full | a/cheap | 2 | 1 | 0 |");
  expect(report).toContain("| baseline | a/cheap | 2 | 0 | 1 |");
  expect(report).toContain("| full | b/mid | 2 | 0 | 0 |");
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
it("rebuilds all snapshots on an embedding model change and records the new model", async () => {
  const options = await setup();
  const first = await run(options);
  const second = await run({
    ...options,
    provider: scripted(),
    embedder: createFakeEmbedder({ model: "replacement-vectors" }),
  });
  expect(second!.estimate).toEqual(first!.estimate);
  expect(await readFile(second!.report, "utf8")).toContain("replacement-vectors");
});
it("stops at the first request over budget and reports progress", async () => {
  const options = await setup();
  const result = await run({ ...options, config: { ...options.config, budget: 0.00000001 } });
  expect(options.provider.log.map((x) => x.operation)).toEqual(["listModels", "generateObject"]);
  expect(await readFile(result!.report, "utf8")).toContain("Budget reached");
});
it("stops on key usage even when token estimates are below budget and reports the final delta", async () => {
  const options = await setup();
  const usage = [23, 44, 45];
  const spend = trackSpend(randomUUID(), async (input) =>
    String(input).endsWith("/key") ? Response.json({ data: { usage: usage.shift() } }) : Response.json({}),
  );
  const post = () => spend.fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST" });
  const provider: TextProvider = {
    ...options.provider,
    async generateObject<T>(request: ObjectRequest<T>) {
      await post();
      return options.provider.generateObject(request);
    },
    async *streamText(request) {
      await post();
      yield* options.provider.streamText(request);
    },
  };
  const result = await run({ ...options, provider, spend });
  const report = await readFile(result!.report, "utf8");
  expect(options.provider.log.filter((entry) => entry.operation !== "listModels")).toHaveLength(20);
  expect(report).toContain("Budget reached");
  expect(report).toContain("Estimated spending");
  expect(report).toContain("Real spending: USD 22.000000");
});
it("reports estimate-only fallback when final usage is unavailable and never prints the body", async () => {
  const options = await setup();
  const marker = randomUUID();
  let reads = 0;
  const spend = trackSpend(randomUUID(), async () =>
    ++reads === 1 ? Response.json({ data: { usage: 10 } }) : new Response(marker, { status: 500 }),
  );
  const result = await run({ ...options, spend, config: { ...options.config, budget: 0.00000001 } });
  const report = await readFile(result!.report, "utf8");
  expect(report).toContain("Budget reached");
  expect(report).toContain("Real spending unavailable");
  expect(report).toContain("estimate alone");
  expect([report, ...options.logs].some((line) => line.includes(marker))).toBe(false);
  expect(reads).toBe(2);
});
it("does not misreport a provider failure as a normal budget stop", async () => {
  const options = await setup();
  const provider = createScriptedProvider({ models });
  await expect(run({ ...options, provider, config: { ...options.config, budget: 0.00000001 } })).rejects.toMatchObject({
    kind: "invalid-output",
  });
});
it("recovers a transient error within a run and counts the retry", async () => {
  const options = await setup();
  let attempts = 0;
  const provider: TextProvider = {
    ...options.provider,
    generateObject<T>(request: ObjectRequest<T>) {
      if (attempts++ === 0) {
        throw new ProviderError({ kind: "rate-limit", provider: "openrouter" });
      }
      return options.provider.generateObject(request);
    },
  };
  const waits: number[] = [];
  const result = await run({
    ...options,
    provider,
    wait: async (ms) => {
      waits.push(ms);
    },
  });
  expect(waits).toEqual([1000]);
  expect(await readFile(result!.report, "utf8")).toContain("12 probe replies, 6 comparisons");
});
it("ends immediately when a failed attempt consumes the remaining budget", async () => {
  const options = await setup();
  let attempts = 0;
  const waits: number[] = [];
  const provider = {
    ...options.provider,
    async generateObject() {
      attempts++;
      throw new ProviderError({ kind: "rate-limit", provider: "openrouter", retryAfterMs: 60000 });
    },
  };
  const result = await run({
    ...options,
    config: { ...options.config, budget: 0.00000001 },
    provider,
    wait: async (ms) => {
      waits.push(ms);
    },
  });
  expect(waits).toHaveLength(0);
  expect(attempts).toBe(1);
  expect(await readFile(result!.report, "utf8")).toContain("Budget reached");
});
it("writes a partial report with the last completed comparison and a safe reason on terminal failure", async () => {
  const options = await setup();
  const marker = randomUUID();
  const provider: TextProvider = {
    ...options.provider,
    generateObject<T>(request: ObjectRequest<T>) {
      if (request.name === "judgment") {
        throw new ProviderError({ provider: "openrouter", kind: "auth", cause: { detail: marker } });
      }
      return options.provider.generateObject(request);
    },
  };
  await expect(run({ ...options, provider })).rejects.toMatchObject({ kind: "auth" });
  const dir = join(options.root, "reports");
  const report = await readFile(join(dir, (await readdir(dir))[0]!), "utf8");
  expect(report).toContain("Partial results");
  expect(report).toContain("auth");
  expect(report).toContain("4 probe replies, 1 comparison");
  expect(report).toContain("harbour");
  expect([report, ...options.logs].some((line) => line.includes(marker))).toBe(false);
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
  const dir = join(options.root, "reports");
  const report = await readFile(join(dir, (await readdir(dir))[0]!), "utf8");
  expect(report).toMatch(/Preflight.*price.*Partial results/);
  expect(report).toContain("No paid requests");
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
