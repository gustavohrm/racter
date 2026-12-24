import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { ProviderError, type ObjectRequest, type TextProvider } from "@racter/app/ai/types";
import { createFakeEmbedder } from "@racter/app/memory/fake";
import { afterEach, expect, it, vi } from "vitest";

import { parseConfig, loadConfig, loadTranscript } from "./data.ts";
import { readJson, save } from "./files.ts";
import { config, files, models, pair, temporary, reflection } from "./fixtures.ts";
import { calibrate, sampleRun } from "./judge.ts";
import { run, resume } from "./run.ts";
import { trackSpend } from "./spend.ts";
import { readRun } from "./state.ts";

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
    grudges: [],
    mood: "alert",
  },
  { verdict: "ok", note: "" },
  reflection,
];

async function pass(root: string) {
  await calibrate({
    root,
    provider: createScriptedProvider({ objects: Array(30).fill(verdict) }),
    model: models[3]!,
    pairs: Array(30).fill(pair),
    ask: async () => "A",
  });
}
async function setup(calibrated = true, voices = 1) {
  const root = await temporary({
    "probes.json": [files["probes.json"][0], ...Array(voices).fill(files["probes.json"][1])],
  });
  const configFile = join(root, "run.json");
  await save(configFile, config);
  if (calibrated) {
    await pass(root);
  }
  const logs: string[] = [];
  const provider = scripted(false, voices);
  return {
    root,
    ...(await loadConfig(configFile)),
    provider,
    spend: trackSpend(randomUUID(), async () => Response.json({ data: { usage: 0 } })),
    transcripts: [await loadTranscript(root, "harbour")],
    embedder: createFakeEmbedder(),
    logs,
    print: (line: string) => logs.push(line),
    confirm: async () => true,
    now: () => new Date("2026-12-19T00:00:00Z"),
  };
}
function scripted(cached = false, voices = 1, ablation = false) {
  const history = cached ? [] : [reflection, reflection];
  const probes = Array.from({ length: voices + 1 }, () => steps.slice(0, 3)).flat();
  const extra = ablation ? Array.from({ length: 3 }, () => [steps[0], steps[1], steps[0], steps[1]]).flat() : [];
  return createScriptedProvider({
    models,
    objects: [
      ...Array.from({ length: 3 }, () => [...history, ...probes]).flat(),
      ...extra,
      ...Array(3 * voices).fill(verdict),
    ],
    streams: Array.from({ length: 3 }, () => ["Kestrel", "Unknown", ...Array(voices).fill(["Row", "Wait"]).flat()])
      .flat()
      .concat(ablation ? Array(6).fill("Wait") : [])
      .map((text) => ({ chunks: [text] })),
  });
}

it("states the baseline's note budget on each panel model, with the run's overrides", async () => {
  const options = await setup();
  // Half of a 16,000-token window, at four characters per token.
  const values = {
    baseline: { recentMessagesContextShare: 0.5 },
    full: { recentMessagesContextShare: 0.5 },
  };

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
  expect(options.provider.log.length - provider.log.length).toBe(6);
  expect(second!.report).not.toBe(first!.report);
});
it("builds one memory for full and baseline when Reflect inputs match", async () => {
  const options = await setup();
  const names: string[] = [];
  const base = options.provider;
  const provider: TextProvider = {
    ...base,
    generateObject<T>(request: ObjectRequest<T>) {
      names.push(request.name);
      return base.generateObject(request);
    },
  };
  await run({ ...options, provider });
  expect(names.filter((name) => name === "reflection")).toHaveLength(6);
});
it("estimates a shared memory build once and separates changed Reflect inputs", async () => {
  const shared = await setup(false);
  await run({
    ...shared,
    confirm: async () => false,
    config: parseConfig({
      ...config,
      values: { full: { minRecentMessages: 12 }, baseline: { minRecentMessages: 12 } },
    }),
  });
  const separate = await setup(false);
  await run({
    ...separate,
    confirm: async () => false,
    config: parseConfig({
      ...config,
      values: { full: { minRecentMessages: 12 }, baseline: { minRecentMessages: 11 } },
    }),
  });
  const estimate = (lines: string[]) => Number(lines.join(" ").match(/Estimated cost USD ([0-9.]+)/)![1]);
  expect(estimate(shared.logs)).toBeLessThan(estimate(separate.logs));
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
  expect(report).toContain("Real spending unavailable (replies unavailable, judging 0.000000)");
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
  expect(report).toContain("12 probe replies, 3 comparisons");
  expect(report).toContain("harbour");
  expect([report, ...options.logs].some((line) => line.includes(marker))).toBe(false);
});
it("saves replies and exact results before calibration and gives both next commands without judging", async () => {
  const options = await setup(false);
  const result = await run(options);
  const slug = basename(result!.report, ".md");
  const dir = join(options.root, ".out", slug);
  const report = await readFile(result!.report, "utf8");
  expect(report).toContain("Partial results");
  expect(report).toContain("pnpm eval calibrate --judge d/judge --run " + slug);
  expect(report).toContain("pnpm eval run --resume " + slug);
  expect(report).toContain("12 probe replies, 3 comparisons");
  expect(report).toContain("| baseline | all | recall | 3 | 100.0%");
  expect(await readJson(join(dir, "replies.json"))).toContainEqual(expect.objectContaining({ correct: true }));
  expect(await readJson(join(dir, "judgments.json"))).toEqual([]);
  expect(options.provider.log.filter((entry) => entry.request?.modelId === config.judge)).toHaveLength(0);
});
it("saves what Recall searched for with each full reply, and nothing for the baseline", async () => {
  const options = await setup(false);
  const provider: TextProvider = {
    ...options.provider,
    async generateObject<T>(request: ObjectRequest<T>) {
      const answer = await options.provider.generateObject(request);
      return request.name === "recall" ? ({ queries: ["the ship's name"] } as T) : answer;
    },
  };
  const result = await run({ ...options, provider });
  const dir = join(options.root, ".out", basename(result!.report, ".md"));
  const replies = (await readJson(join(dir, "replies.json"))) as { version: string; queries?: string[] }[];
  expect(replies.filter((reply) => reply.version === "full").map((reply) => reply.queries)).toEqual(
    Array(6).fill(["the ship's name"]),
  );
  expect(replies.filter((reply) => reply.version === "baseline").some((reply) => "queries" in reply)).toBe(false);
  expect((await readRun({ root: options.root, raw: dir, embedder: options.embedder.model })).replies).toEqual(replies);
});
it("calibrates from the first run's own blind pairs and seed", async () => {
  const options = await setup(false, 10);
  const result = await run(options);
  const slug = basename(result!.report, ".md");
  const sample = sampleRun(await readJson(join(options.root, ".out", slug, "pairs.json")));
  expect(sample.seed).toBe(config.seed);
  expect(sample.pairs).toHaveLength(30);
  const resultOfCalibration = await calibrate({
    root: options.root,
    model: models[3]!,
    provider: createScriptedProvider({ objects: Array(30).fill(verdict) }),
    ...sample,
    ask: async ({ A, B }) => {
      expect([A, B].sort()).toEqual(["Row", "Wait"]);
      return "A";
    },
  });
  expect(resultOfCalibration.passed).toBe(true);
});
it("charges the same command's reply and judge phases separately and saves each judgment before the next call", async () => {
  const options = await setup();
  const readings = [10, 12, 12, 15];
  const spend = trackSpend(randomUUID(), async () => Response.json({ data: { usage: readings.shift() } }));
  const checkpoints: unknown[] = [];
  const provider: TextProvider = {
    ...options.provider,
    async generateObject<T>(request: ObjectRequest<T>) {
      if (request.name === "judgment") {
        const dir = join(options.root, ".out");
        const slug = (await readdir(dir)).find((name) => name.startsWith("2026-"))!;
        checkpoints.push(await readJson(join(dir, slug, "judgments.json")));
      }
      return options.provider.generateObject(request);
    },
  };
  const result = await run({ ...options, provider, spend });
  expect(checkpoints.map((saved) => Array.isArray(saved) && saved.length)).toEqual([0, 1, 2]);
  expect(await readFile(result!.report, "utf8")).toMatch(
    /Real spending: USD 5.000000.*replies 2.000000.*judging 3.000000/,
  );
});
it("stops before judging when measured reply spending uses the shared budget", async () => {
  const options = await setup();
  const readings = [10, 30];
  const spend = trackSpend(randomUUID(), async () => Response.json({ data: { usage: readings.shift() } }));
  const result = await run({ ...options, spend });
  expect(await readFile(result!.report, "utf8")).toMatch(/Budget reached.*Partial results/);
  expect(await readJson(join(options.root, ".out", basename(result!.report, ".md"), "judgments.json"))).toEqual([]);
});
it("prints the estimate and makes no paid request if declined", async () => {
  const options = await setup();
  expect(await run({ ...options, confirm: async () => false })).toBeUndefined();
  expect(options.logs.join("")).toMatch(/Estimated.*USD/);
  expect(options.provider.log.map((x) => x.operation)).toEqual(["listModels"]);
});

function judgeOnly(count: number) {
  return createScriptedProvider({ models: [models[3]!], objects: Array(count).fill(verdict) });
}

async function paused() {
  const options = await setup(false);
  const result = await run(options);
  const slug = basename(result!.report, ".md");
  return { ...options, slug, report: result!.report, raw: join(options.root, ".out", slug), provider: judgeOnly(3) };
}

it("keeps per-request usage across resume and charges tool rounds and judging once", async () => {
  const options = await setup(false);
  const usage = {
    prompt_tokens: 100,
    completion_tokens: 20,
    cost: 0.002,
    prompt_tokens_details: { cached_tokens: 60, cache_write_tokens: 10 },
    completion_tokens_details: { reasoning_tokens: 5 },
  };
  const spend = trackSpend(randomUUID(), async (input) =>
    String(input).endsWith("/key")
      ? Response.json({ data: { usage: 0 } })
      : Response.json({ choices: [{ message: { content: "ignored" } }], usage }),
  );
  const post = (role: string) =>
    spend.fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      body: JSON.stringify({ messages: [{ role, content: "ignored" }] }),
    });
  function measured(provider: TextProvider): TextProvider {
    return {
      ...provider,
      async generateObject<T>(request: ObjectRequest<T>) {
        await post("user");
        if (request.name === "appraisal") {
          await post("tool");
        }
        return provider.generateObject(request);
      },
      async *streamText(request) {
        await post("user");
        yield* provider.streamText(request);
      },
    };
  }
  const result = await run({ ...options, spend, provider: measured(options.provider) });
  const slug = basename(result!.report, ".md");
  await pass(options.root);
  await resume({ ...options, slug, spend, provider: measured(judgeOnly(3)) });
  const records = await readJson(join(options.root, ".out", slug, "usage.json"));
  expect(records).toHaveLength(45);
  expect(records).toContainEqual({
    model: "a/cheap",
    version: "full",
    step: "appraise",
    toolRound: true,
    input: 100,
    cached: 60,
    written: 10,
    output: 20,
    reasoning: 5,
    cost: 0.002,
  });
  const report = await readFile(result!.report, "utf8");
  expect(report).toContain("Reported cost USD 0.090000 across 45 requests");
  expect(report).toContain("### a/cheap / full");
  expect(report).toContain("| appraise | 4 | 2 | 400 | 240 | 60.0% | 40 | 80 | 20 | 0.008000 |");
  expect(report).toContain("### " + config.judge + " / baseline");
  expect(report).toContain("| judge | 3 | 0 | 300 |");
}, 20000);

it("replaces the partial report in place with the same results as a calibrated run", async () => {
  const options = await paused();
  await pass(options.root);
  const direct = await run(await setup());
  const result = await resume(options);
  expect(result!.report).toBe(options.report);
  const report = await readFile(options.report, "utf8");
  expect(report).toContain("Completed.");
  expect(report.split("## Paired wins")[1]).toEqual(
    (await readFile(direct!.report, "utf8")).split("## Paired wins")[1],
  );
  expect(options.provider.log.map((x) => x.request?.modelId)).toEqual([undefined, ...Array(3).fill(config.judge)]);
}, 20000);

it("resumes a run on the largest panel a config accepts", async () => {
  const options = await setup(false);
  const panel = Array.from({ length: 8 }, (_, index) => `m${index}/x`);
  await save(options.configFile, { ...config, panel });
  const provider = createScriptedProvider({
    models: [...panel.map((id) => ({ ...models[0]!, id })), models[3]!],
    objects: panel.flatMap(() => [reflection, reflection, ...steps.slice(0, 3), ...steps.slice(0, 3)]),
    streams: panel.flatMap(() => ["Kestrel", "Unknown", "Row", "Wait"]).map((text) => ({ chunks: [text] })),
  });
  const result = await run({ ...options, ...(await loadConfig(options.configFile)), provider });
  const slug = basename(result!.report, ".md");
  await pass(options.root);

  await resume({ ...options, slug, provider: judgeOnly(panel.length) });

  expect(await readFile(result!.report, "utf8")).toContain("Completed.");
}, 20000);

it("rebuilds pending pairs with edited checks before judging", async () => {
  const options = await setup(false);
  const result = await run(options);
  const slug = basename(result!.report, ".md");
  await save(join(options.root, "transcripts", "harbour", "probes.json"), [
    files["probes.json"][0],
    { ...files["probes.json"][1], checks: "Use the newly approved voice check." },
  ]);
  await pass(options.root);
  await resume({ ...options, slug, provider: judgeOnly(3) });
  const savedPairs = (await readJson(join(options.root, ".out", slug, "pairs.json"))) as {
    pairs: Array<{ pair: { checks?: string } }>;
  };
  expect(savedPairs.pairs.map((entry) => entry.pair.checks)).toEqual(
    Array(3).fill("Use the newly approved voice check."),
  );
}, 20000);

it("refuses a check edit after an affected pair has been judged", async () => {
  const options = await paused();
  await pass(options.root);
  await resume({ ...options, budget: 0.00000001 });
  const requests = options.provider.log.filter((entry) => entry.request).length;
  await save(join(options.root, "transcripts", "harbour", "probes.json"), [
    files["probes.json"][0],
    { ...files["probes.json"][1], checks: "Changed after judging started." },
  ]);
  await expect(resume(options)).rejects.toThrow(/Changed transcript: harbour/);
  expect(options.provider.log.filter((entry) => entry.request)).toHaveLength(requests);
}, 20000);

it("requires calibration on resume before listing models", async () => {
  const options = await paused();
  await expect(resume(options)).rejects.toThrow(/calibrat/);
  expect(options.provider.log).toHaveLength(0);
});

it("keeps the generated seed and the initial budget override when resuming", async () => {
  const options = await setup(false);
  await save(options.configFile, { ...config, seed: undefined });
  const runOptions = await loadConfig(options.configFile, 7);
  const result = await run({ ...options, ...runOptions });
  const slug = basename(result!.report, ".md");
  const initial = await readFile(result!.report, "utf8");
  await pass(options.root);
  const logs: string[] = [];
  await resume({ ...options, slug, provider: judgeOnly(3), print: (line) => logs.push(line) });
  const report = await readFile(result!.report, "utf8");
  expect(report).toContain(initial.match(/- Seed: \d+/)![0]);
  expect(logs.join(" ")).toContain("Budget USD 7.");
}, 15000);

it("keeps saved judgments and flags missing usage if the judge process stopped before its final reading", async () => {
  const options = await paused();
  await pass(options.root);
  await resume({ ...options, budget: 0.00000001 });
  const file = join(options.raw, "state.json");
  const saved = await readJson(file);
  await save(file, { ...Object(saved), judging: true, judgeCost: { spent: 0, actual: 0, fallback: false } });
  await resume(options);
  expect(options.provider.log.filter((x) => x.request)).toHaveLength(3);
  const report = await readFile(options.report, "utf8");
  expect(report).toContain("Real spending unavailable (replies 0.000000, judging unavailable)");
  expect(report).toContain("Completed.");
}, 20000);

it("quotes only missing judgments and waits for confirmation after a judge budget stop", async () => {
  const options = await paused();
  await pass(options.root);
  const readings = [20, 21, 30, 32];
  const spend = trackSpend(randomUUID(), async () => Response.json({ data: { usage: readings.shift() } }));
  const first = await resume({ ...options, spend, budget: 0.00000001 });
  expect(await readFile(options.report, "utf8")).toContain("Budget reached");
  expect(await readJson(join(options.raw, "judgments.json"))).toHaveLength(1);
  const logs: string[] = [];
  expect(
    await resume({ ...options, spend, print: (line) => logs.push(line), confirm: async () => false }),
  ).toBeUndefined();
  expect(logs.join(" ")).toMatch(/Estimated.*USD.*2.*judg/);
  expect(options.provider.log.filter((x) => x.request)).toHaveLength(1);
  const last = await resume({ ...options, spend });
  expect(last!.estimate).toBeLessThan(first!.estimate);
  expect(options.provider.log.filter((x) => x.request)).toHaveLength(3);
  const report = await readFile(options.report, "utf8");
  expect(report).toContain("Completed.");
  expect(report).toMatch(/Real spending: USD 3.000000.*replies 0.000000.*judging 3.000000/);
}, 20000);

it("resumes a calibrated run after a judge failure without repeating the first verdict", async () => {
  const options = await setup();
  let count = 0;
  const provider: TextProvider = {
    ...options.provider,
    generateObject<T>(request: ObjectRequest<T>) {
      if (request.name === "judgment" && ++count === 2) {
        throw new ProviderError({ provider: "openrouter", kind: "auth" });
      }
      return options.provider.generateObject(request);
    },
  };
  await expect(run({ ...options, provider })).rejects.toMatchObject({ kind: "auth" });
  const slug = basename((await readdir(join(options.root, "reports")))[0]!, ".md");
  const remaining = judgeOnly(2);
  const result = await resume({ ...options, slug, provider: remaining });
  expect(remaining.log.filter((x) => x.request)).toHaveLength(2);
  expect(await readFile(result!.report, "utf8")).toContain("6 comparisons");
}, 15000);

it.each(["judge", "seed", "transcript", "source", "embedding"])(
  "refuses a changed %s before paid work",
  async (change) => {
    const options = await paused();
    await pass(options.root);
    if (change === "seed" || change === "judge") {
      await save(options.configFile, { ...config, [change]: change === "seed" ? 99 : "d/other" });
    } else if (change === "transcript") {
      await save(join(options.root, "transcripts", "harbour", "probes.json"), [files["probes.json"][0]]);
    } else if (change === "source") {
      const file = join(options.raw, "state.json");
      await save(file, { ...Object(await readJson(file)), source: "0".repeat(64) });
    } else {
      options.embedder = createFakeEmbedder({ model: "replacement-vectors" });
    }
    const reason = change === "judge" || change === "seed" ? /config/i : new RegExp(change, "i");
    await expect(resume(options)).rejects.toThrow(reason);
    expect(options.provider.log).toHaveLength(0);
  },
  15000,
);

it("refuses to resume a slug with no saved state", async () => {
  const options = await setup();
  await expect(resume({ ...options, slug: "2026-12-19-harbour-00000000" })).rejects.toThrow(/no saved/i);
  expect(options.provider.log).toHaveLength(0);
});
it.each(["state", "replies", "pairs", "judgments"])(
  "rejects malformed saved %s without quoting it",
  async (file) => {
    const options = await paused();
    await pass(options.root);
    const marker = randomUUID();
    await save(join(options.raw, file + ".json"), [{ text: marker }]);
    const attempt = resume(options);
    await expect(attempt).rejects.toThrow(/invalid/i);
    await expect(attempt).rejects.not.toThrow(marker);
    expect(options.provider.log).toHaveLength(0);
  },
  15000,
);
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
it("saves ablation replies but skips their judgments when full has not won", async () => {
  const options = await setup();
  const provider = scripted(false, 1, true);
  const result = await run({
    ...options,
    provider,
    config: parseConfig({ ...config, versions: [...config.versions, "without-check"] }),
  });
  expect(provider.log.filter((x) => x.operation === "streamText")).toHaveLength(18);
  expect(await readJson(join(options.root, ".out", basename(result!.report, ".md"), "judgments.json"))).toHaveLength(3);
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
    ...steps.slice(0, 3),
    ...steps.slice(0, 3),
  ]).flat();
  const second = Array.from({ length: 3 }, () => [steps[0], steps[1], steps[0], steps[1]]).flat();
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
