import { randomInt, randomUUID } from "node:crypto";
import { join } from "node:path";

import { ProviderError, type ModelInfo, type TextProvider } from "@racter/app/ai/types";
import type { Embedder } from "@racter/app/memory/types";
import { PIPELINE_VERSIONS, STARTING_VALUES, type StoryEngineOptions } from "@racter/app/simulation";
import { recentMessageBudget } from "@racter/app/simulation/window";

import { estimateJudgments, estimatePlay, meter, price } from "./cost.ts";
import type { RunConfig, Transcript, Version } from "./data.ts";
import { EvalError, save } from "./files.ts";
import { contextFor, judge, orderPair, calibrated, type RunPair } from "./judge.ts";
import { buildMemory, cacheFile, probeReply, readCache, appSourceHash, type Session } from "./memory.ts";
import { renderReport, type Reply, type Comparison, type PhaseCost } from "./report.ts";
import { withRetries, type Wait } from "./retry.ts";
import type { SpendTracker } from "./spend.ts";
import { exactWin, matches, score } from "./stats.ts";

interface Services {
  wait?: Wait;
  spend: SpendTracker;
  root: string;
  provider: TextProvider;
  embedder: Embedder;
  print: (line: string) => void;
  confirm: () => Promise<boolean>;
}

interface RunOptions extends Services {
  config: RunConfig;
  transcripts: Transcript[];
  now: () => Date;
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

function paid(options: Services, budget: number) {
  const wallet = meter(options.provider, { budget, refused: options.spend.blocked });
  const provider = withRetries(wallet.provider, {
    wait: options.wait,
    blocked: wallet.stopAtBudget,
    takeFailure: options.spend.takeFailure,
  });
  return { wallet, provider };
}

async function prepare(options: RunOptions, source: string) {
  const { root, config, embedder, transcripts } = options;
  const { wallet, provider } = paid(options, config.budget);
  const ready = await calibrated(root, config.judge);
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
      if (ready) {
        estimate += estimateJudgments(judgeModel, transcript) * (config.versions.length - 1);
      }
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
  return { wallet, plays, estimate, judgeModel, provider, noteBudgets, ready };
}

async function restore(play: Play) {
  const memory = play.cached ? await readCache(play.file, play.transcript) : await buildMemory(play, play.file);
  if (!memory) {
    throw new EvalError("The cache changed after confirmation. Re-estimate before continuing.");
  }
  return { ...play, memory };
}

function evidence(seed: number) {
  const replies: Reply[] = [];
  const exact: Comparison[] = [];
  const pairs: RunPair[] = [];
  const targets: Omit<Comparison, "point">[] = [];
  const judgments: { swapped: boolean; answer: Awaited<ReturnType<typeof judge>> }[] = [];
  const completed: string[] = [];
  function compare(transcript: Transcript, full: Reply, other: Reply) {
    const { index, model, story, kind } = full;
    const target = { index, model, story, kind, opponent: other.version };
    if (full.correct !== undefined) {
      exact.push({ ...target, point: exactWin(full.correct, other.correct!) });
      return;
    }
    const swapped = orderPair(seed, pairs.length);
    const pair = {
      ...contextFor(transcript, transcript.probes[index]!),
      A: swapped ? other.text : full.text,
      B: swapped ? full.text : other.text,
    };
    pairs.push({ story, model, kind, pair });
    targets.push(target);
  }
  return { seed, replies, exact, pairs, targets, judgments, completed, compare };
}
type Evidence = ReturnType<typeof evidence>;

async function answer(session: Awaited<ReturnType<typeof restore>>, index: number): Promise<Reply> {
  const { transcript, model, version } = session;
  const probe = transcript.probes[index]!;
  const saved = await probeReply(session, probe);
  const expected = probe.expected;
  const correct = expected ? matches(saved.text, typeof expected === "string" ? [expected] : expected) : undefined;
  return { story: transcript.name, index, model: model.id, version, ...saved, kind: probe.kind, correct };
}

async function playComparison(opponent: Play, state: { plays: Play[]; data: Evidence }) {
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
    const first = full ? await answer(full, index) : previous[index]!;
    if (full) {
      data.replies.push(first);
    }
    const second = await answer(other, index);
    data.replies.push(second);
    data.compare(transcript, first, second);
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

function results(data: Evidence, complete: boolean) {
  const comparisons = [...data.exact];
  data.judgments.forEach(({ answer, swapped }, index) => {
    const point = answer.choice === "tie" ? 0.5 : Number((answer.choice === "A") !== swapped);
    comparisons.push({ ...data.targets[index]!, point });
  });
  const baseline = comparisons.filter((c) => c.opponent === "baseline");
  const pending = data.targets.slice(data.judgments.length);
  const ablations =
    complete && pending[0]?.opponent !== "baseline" && score(baseline.map((c) => c.point)).winner === "first";
  return { comparisons: ablations ? comparisons : baseline, ablations };
}

async function judgeRemaining(data: Evidence, context: { provider: TextProvider; model: ModelInfo; raw: string }) {
  // Baseline pairs come first. Decide whether to pay for ablations only once all baseline scores are in.
  let startedAblations = false;
  for (let index = data.judgments.length; index < data.pairs.length; index++) {
    if (!startedAblations && data.targets[index]!.opponent !== "baseline") {
      if (!results(data, true).ablations) {
        break;
      }
      startedAblations = true;
    }
    // Persist each verdict before paying for the next one.
    /* oxlint-disable no-await-in-loop */
    const answer = await judge(context, data.pairs[index]!.pair);
    data.judgments.push({ swapped: orderPair(data.seed, index), answer });
    await save(join(context.raw, "judgments.json"), data.judgments);
    /* oxlint-enable no-await-in-loop */
  }
}

function zeroCost(): PhaseCost {
  return { spent: 0, actual: 0, fallback: false };
}

async function phase(options: {
  spend: SpendTracker;
  wallet: ReturnType<typeof meter>;
  budget: number;
  work: () => Promise<void>;
}) {
  const { spend, wallet, budget, work } = options;
  const before = wallet.spent();
  let failure;
  let stopped = false;
  await spend.start(budget);
  try {
    await work();
  } catch (error) {
    stopped = true;
    if (!wallet.blocked() && !spend.blocked()) {
      failure = { error, reason: failureReason(error) };
    }
  }
  const cost = { ...(await spend.finish()), spent: wallet.spent() - before };
  return { cost, failure, stopped };
}

export async function run(options: RunOptions) {
  const { root, config, print, transcripts, spend } = options;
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
  const { wallet, plays, judgeModel, estimate, provider, noteBudgets, ready } = prepared;
  print(`Estimated cost USD ${estimate.toFixed(6)} including requested ablations. Budget USD ${config.budget}.`);
  if (!(await options.confirm())) {
    return undefined;
  }
  const data = evidence(seed);
  const play = await phase({
    spend,
    wallet,
    budget: config.budget,
    work: async () => {
      const baseline = plays.filter((p) => p.version === "baseline");
      const ablations = plays.filter((p) => p.version !== "baseline" && p.version !== "full");
      for (const opponent of [...baseline, ...ablations]) {
        // Play baseline first to reuse the full replies, sharing one budget.
        // oxlint-disable-next-line no-await-in-loop
        await playComparison(opponent, { plays, data });
      }
    },
  });
  const replyCost = play.cost;
  let judgeCost = zeroCost();
  const { stopped } = play;
  let { failure } = play;
  let stopReason = stopped ? "Budget reached." : undefined;
  try {
    await Promise.all([
      save(join(raw, "replies.json"), data.replies),
      save(join(raw, "pairs.json"), { seed, pairs: data.pairs }),
      save(join(raw, "judgments.json"), data.judgments),
    ]);
    if (!stopped && !ready) {
      stopReason = `Judge ${config.judge} needs calibration. Run \`pnpm eval calibrate --judge ${config.judge} --run ${slug}\`, then \`pnpm eval run --resume ${slug}\`.`;
    } else if (!stopped && data.pairs.length) {
      const budget = config.budget - (replyCost.actual ?? 0);
      if (budget <= 0 || wallet.stopAtBudget()) {
        stopReason = "Budget reached.";
      } else {
        const judging = await phase({
          spend,
          wallet,
          budget,
          work: () => judgeRemaining(data, { provider, model: judgeModel, raw }),
        });
        judgeCost = judging.cost;
        failure = judging.failure;
        if (judging.stopped) {
          stopReason = "Budget reached.";
        }
      }
    }
  } catch (error) {
    failure ??= { error, reason: "Could not save raw results." };
  }
  const scores = results(data, !stopped);
  await save(join(raw, "comparisons.json"), scores.comparisons);
  await save(
    report,
    renderReport({
      ...metadata,
      ...scores,
      noteBudgets,
      estimate,
      replyCost,
      judgeCost,
      stopReason: failure?.reason ?? stopReason,
      replies: data.replies,
      completed: data.completed,
    }),
  );
  print("Report saved in reports/" + slug + ".md");
  if (failure) {
    throw failure.error;
  }
  return { report, estimate };
}
