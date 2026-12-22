import { randomInt, randomUUID } from "node:crypto";
import { join } from "node:path";

import { ProviderError, type ModelInfo, type TextProvider } from "@racter/app/ai/types";
import type { Embedder } from "@racter/app/memory/types";
import { PIPELINE_VERSIONS, STARTING_VALUES, type StoryEngineOptions } from "@racter/app/simulation";
import { recentMessageBudget } from "@racter/app/simulation/window";

import { estimateJudgments, estimatePlay, meter, price } from "./cost.ts";
import type { RunConfig, Transcript, Version } from "./data.ts";
import { EvalError, save } from "./files.ts";
import { contextFor, judge, orderPair, requireCalibration, type RunPair } from "./judge.ts";
import { buildMemory, cacheFile, probeReply, readCache, appSourceHash, type Session } from "./memory.ts";
import { renderReport, type Reply, type Comparison } from "./report.ts";
import { withRetries, type Wait } from "./retry.ts";
import type { SpendTracker } from "./spend.ts";
import { exactWin, matches, score } from "./stats.ts";

interface RunOptions {
  wait?: Wait;
  spend: SpendTracker;
  root: string;
  config: RunConfig;
  transcripts: Transcript[];
  provider: TextProvider;
  embedder: Embedder;
  now: () => Date;
  print: (line: string) => void;
  confirm: () => Promise<boolean>;
}

export function findModel(models: ModelInfo[], id: string): ModelInfo {
  const model = models.find((m) => m.id === id);
  if (!model) {
    throw new EvalError("Selected model missing from the provider's model list.");
  }
  return model;
}
interface Play extends Session {
  version: Version;
  file: string;
  cached: boolean;
}

async function prepare(options: RunOptions, source: string) {
  const { root, config, embedder, transcripts } = options;
  const wallet = meter(options.provider, { budget: config.budget, refused: options.spend.blocked });
  const provider = withRetries(wallet.provider, {
    wait: options.wait,
    blocked: wallet.stopAtBudget,
    takeFailure: options.spend.takeFailure,
  });
  const models = await provider.listModels();
  const judgeModel = findModel(models, config.judge);
  const panel = config.panel.map((id) => findModel(models, id));
  for (const model of [...panel, judgeModel]) {
    price(model, { input: 0, output: 0 });
  }
  const plays: Play[] = [];
  let estimate = 0;
  for (const transcript of transcripts) {
    for (const model of panel) {
      estimate += estimateJudgments(judgeModel, transcript) * (config.versions.length - 1);
      for (const version of config.versions) {
        const settings: StoryEngineOptions = { ...PIPELINE_VERSIONS[version], values: config.values?.[version] };
        const file = cacheFile(root, {
          transcript: transcript.hash,
          version,
          options: settings,
          model: model.id,
          embedder: embedder.model,
          source,
        });
        // Inspect one potentially large vector cache at a time.
        // oxlint-disable-next-line no-await-in-loop
        const cached = (await readCache(file, transcript)) !== undefined;
        const play = {
          transcript,
          model,
          options: settings,
          embedder,
          provider,
          file,
          version,
          cached,
        };
        plays.push(play);
        estimate += estimatePlay(play, cached);
      }
    }
  }
  const noteBudgets = panel.map((model) => ({
    model: model.id,
    characters: recentMessageBudget(model.contextLength, { ...STARTING_VALUES, ...config.values?.baseline }),
  }));
  return { wallet, plays, estimate, judgeModel, provider, noteBudgets };
}

async function restore(play: Play) {
  const memory = play.cached ? await readCache(play.file, play.transcript) : await buildMemory(play, play.file);
  if (!memory) {
    throw new EvalError("The cache changed after confirmation. Re-estimate before continuing.");
  }
  return { ...play, memory };
}

function evidence(seed: number, context: { model: ModelInfo; provider: TextProvider }) {
  const replies: Reply[] = [];
  const comparisons: Comparison[] = [];
  const pairs: RunPair[] = [];
  const judgments: { swapped: boolean; answer: Awaited<ReturnType<typeof judge>> }[] = [];
  const completed: string[] = [];
  async function answer(session: Awaited<ReturnType<typeof restore>>, index: number) {
    const { transcript, model, version } = session;
    const probe = transcript.probes[index]!;
    const saved = await probeReply(session, probe);
    const expected = probe.expected;
    const correct = expected ? matches(saved.text, typeof expected === "string" ? [expected] : expected) : undefined;
    const reply = { story: transcript.name, index, model: model.id, version, ...saved, kind: probe.kind, correct };
    replies.push(reply);
    return reply;
  }
  async function compare(transcript: Transcript, full: Reply, other: Reply) {
    const { index, model, story, kind } = full;
    const probe = transcript.probes[index]!;
    let point: number;
    if (full.correct !== undefined) {
      point = exactWin(full.correct, other.correct!);
    } else {
      const swapped = orderPair(seed, pairs.length);
      const pair = {
        ...contextFor(transcript, probe),
        A: swapped ? other.text : full.text,
        B: swapped ? full.text : other.text,
      };
      pairs.push({ story, model, kind, pair });
      const answer = await judge(context, pair);
      judgments.push({ swapped, answer });
      point = answer.choice === "tie" ? 0.5 : Number((answer.choice === "A") !== swapped);
    }
    comparisons.push({ index, model, story, kind, opponent: other.version, point });
  }
  return { replies, comparisons, pairs, judgments, completed, answer, compare };
}

async function playComparison(opponent: Play, state: { plays: Play[]; data: ReturnType<typeof evidence> }) {
  const { plays, data } = state;
  const { transcript, model, version } = opponent;
  const fullPlay = plays.find((p) => p.transcript === transcript && p.model === model && p.version === "full")!;
  const full = version === "baseline" ? await restore(fullPlay) : undefined;
  const label = transcript.name + "/" + model.id + "/";
  if (full) {
    data.completed.push(label + "full");
  }
  const other = await restore(opponent);
  data.completed.push(label + version);
  const previous = data.replies.filter(
    (r) => r.version === "full" && r.story === transcript.name && r.model === model.id,
  );
  // Keep each comparison together so a budget stop leaves as many complete pairs as possible.
  /* oxlint-disable no-await-in-loop */
  for (const index of transcript.probes.keys()) {
    const first = full ? await data.answer(full, index) : previous[index]!;
    const second = await data.answer(other, index);
    await data.compare(transcript, first, second);
  }
  /* oxlint-enable no-await-in-loop */
}

function failureReason(error: unknown): string {
  if (error instanceof ProviderError) {
    return "Provider failure (" + error.kind + ").";
  }
  if (error instanceof EvalError) {
    return error.message;
  }
  return "Unexpected failure during evaluation.";
}

export async function run(options: RunOptions) {
  const { root, config, print, transcripts } = options;
  await requireCalibration(root, config.judge);
  const source = await appSourceHash();
  const date = options.now().toISOString().slice(0, 10);
  const seed = config.seed ?? randomInt(2 ** 32);
  const slug = date + "-" + config.transcripts[0] + "-" + randomUUID().slice(0, 8);
  const raw = join(root, ".out", slug);
  const report = join(root, "reports", slug + ".md");
  const metadata = { date, config, source, seed, transcripts, embedder: options.embedder.model };
  let prepared;
  try {
    prepared = await prepare(options, source);
  } catch (error) {
    await save(
      report,
      renderReport({
        ...metadata,
        spent: 0,
        stopReason: "Preflight failed. " + failureReason(error),
        ablations: false,
        replies: [],
        comparisons: [],
        completed: [],
      }),
    );
    print("Report saved in reports/" + slug + ".md");
    throw error;
  }
  const { wallet, plays, judgeModel, estimate, provider, noteBudgets } = prepared;
  print(`Estimated cost USD ${estimate.toFixed(6)} including requested ablations. Budget USD ${config.budget}.`);
  if (!(await options.confirm())) {
    return undefined;
  }
  const data = evidence(seed, { provider, model: judgeModel });
  let ablations = false;
  const { spend } = options;
  let spending;
  let failure: { error: unknown; reason: string } | undefined;
  await spend.start(config.budget);
  try {
    for (const opponent of plays.filter((p) => p.version === "baseline")) {
      // One shared budget, checked between paid requests.
      // oxlint-disable-next-line no-await-in-loop
      await playComparison(opponent, { plays, data });
    }
    ablations = score(data.comparisons.map((c) => c.point)).winner === "first";
    if (ablations) {
      for (const opponent of plays.filter((p) => p.version !== "baseline" && p.version !== "full")) {
        // Reuse the same full replies and the remaining budget.
        // oxlint-disable-next-line no-await-in-loop
        await playComparison(opponent, { plays, data });
      }
    }
  } catch (error) {
    if (!wallet.blocked() && !spend.blocked()) {
      failure = { error, reason: failureReason(error) };
    }
  } finally {
    spending = await spend.finish();
  }
  try {
    await Promise.all([
      save(join(raw, "replies.json"), data.replies),
      save(join(raw, "pairs.json"), { seed, pairs: data.pairs }),
      save(join(raw, "judgments.json"), data.judgments),
      save(join(raw, "comparisons.json"), data.comparisons),
    ]);
  } catch (error) {
    failure ??= { error, reason: "Could not save raw results." };
  }
  await save(
    report,
    renderReport({
      ...metadata,
      noteBudgets,
      estimate,
      spent: wallet.spent(),
      spending,
      stopReason: failure?.reason ?? (wallet.blocked() || spend.blocked() ? "Budget reached." : undefined),
      ablations,
      ...data,
    }),
  );
  print("Report saved in reports/" + slug + ".md");
  if (failure) {
    throw failure.error;
  }
  return { report, estimate };
}
