import { randomInt, randomUUID } from "node:crypto";
import { join, relative } from "node:path";

import { ProviderError, type ModelInfo, type TextProvider } from "@racter/app/ai/types";
import type { MemoryVersion } from "@racter/app/memory/schema";
import type { Embedder } from "@racter/app/memory/types";
import { PIPELINE_VERSIONS, STARTING_VALUES, type StoryEngineOptions } from "@racter/app/simulation";
import { recentMessageBudget } from "@racter/app/simulation/window";

import { estimateJudgments, estimatePlay, estimateSavedPair, meter, price } from "./cost.ts";
import { RunName, type RunConfig, type Transcript, type Version } from "./data.ts";
import { checked, EvalError, hash, save } from "./files.ts";
import { contextFor, judge, orderPair, calibrated, requireCalibration, type Pair, type RunPair } from "./judge.ts";
import { buildMemory, cacheFile, memoryInputs, probeReply, readCache, appSourceHash, type Session } from "./memory.ts";
import { renderReport, type Reply, type Comparison, type PhaseCost } from "./report.ts";
import { withRetries, type Wait } from "./retry.ts";
import type { SpendTracker } from "./spend.ts";
import { readRun, type SavedRun } from "./state.ts";
import { exactWin, matches, score } from "./stats.ts";
import { labelSteps, previousUsage, withUsage, type RequestUsage } from "./usage.ts";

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
  configFile: string;
  configHash: string;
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
  return { wallet, provider: labelSteps(provider) };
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
  const estimatedMemory = new Set<string>();
  let estimate = 0;
  for (const transcript of transcripts) {
    for (const model of panel) {
      if (ready) {
        estimate += estimateJudgments(judgeModel, transcript) * (config.versions.length - 1);
      }
      for (const version of config.versions) {
        const settings: StoryEngineOptions = { ...PIPELINE_VERSIONS[version], values: config.values?.[version] };
        const file = cacheFile(root, {
          memoryHash: transcript.memoryHash,
          ...memoryInputs(settings),
          model: model.id,
          embedder: embedder.model,
          source,
        });
        // Inspect one potentially large vector cache at a time.
        // oxlint-disable-next-line no-await-in-loop
        const cached = (await readCache(file, transcript)) !== undefined;
        const cachedForEstimate = cached || estimatedMemory.has(file);
        if (!cached) {
          estimatedMemory.add(file);
        }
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
        estimate += estimatePlay(play, cachedForEstimate);
      }
    }
  }
  const noteBudgets = panel.map((model) => ({
    model: model.id,
    characters: recentMessageBudget(model.contextLength, { ...STARTING_VALUES, ...config.values?.baseline }),
  }));
  return { wallet, plays, estimate, judgeModel, provider, noteBudgets, ready };
}

async function restore(play: Play, memories: Map<string, Promise<MemoryVersion[]>>) {
  let pending = memories.get(play.file);
  if (!pending) {
    pending = (async () => {
      const existing = await readCache(play.file, play.transcript);
      const memory = existing ?? (await withUsage(play.model.id, play.version, () => buildMemory(play, play.file)));
      return memory;
    })();
    memories.set(play.file, pending);
  }
  const memory = await pending;
  if (!memory) {
    throw new EvalError("The cache changed after confirmation. Re-estimate before continuing.");
  }
  return { ...play, memory };
}

function evidence(seed: number) {
  const usage: RequestUsage[] = [];
  const replies: Reply[] = [];
  const exact: Comparison[] = [];
  const pairs: RunPair[] = [];
  const targets: Omit<Comparison, "point">[] = [];
  const judgments: { index: number; spent: number; swapped: boolean; answer: Awaited<ReturnType<typeof judge>> }[] = [];
  const completed: string[] = [];
  function compare(transcript: Transcript, full: Reply, other: Reply) {
    const { index, model, story, kind } = full;
    const target = { index, model, story, kind, opponent: other.version };
    if (full.correct !== undefined) {
      exact.push({ ...target, point: exactWin(full.correct, other.correct!) });
      return;
    }
    const swapped = orderPair(seed, pairs.length);
    const context = contextFor(transcript, transcript.probes[index]!);
    if (!context.checks) {
      throw new EvalError("Invalid judged probe checks.");
    }
    const pair: Pair = {
      ...context,
      A: swapped ? other.text : full.text,
      B: swapped ? full.text : other.text,
    };
    pairs.push({ story, model, kind, pair });
    targets.push(target);
  }
  return { seed, replies, exact, pairs, targets, judgments, completed, compare, usage };
}
type Evidence = ReturnType<typeof evidence>;

async function answer(session: Awaited<ReturnType<typeof restore>>, index: number): Promise<Reply> {
  const { transcript, model, version } = session;
  const probe = transcript.probes[index]!;
  const saved = await withUsage(model.id, version, () => probeReply(session, probe));
  const expected = probe.expected;
  const correct = expected ? matches(saved.text, typeof expected === "string" ? [expected] : expected) : undefined;
  return { story: transcript.name, index, model: model.id, version, ...saved, kind: probe.kind, correct };
}

async function playComparison(
  opponent: Play,
  state: { plays: Play[]; data: Evidence; memories: Map<string, Promise<MemoryVersion[]>> },
) {
  const { plays, data, memories } = state;
  const { transcript, model, version } = opponent;
  const fullPlay = plays.find((p) => p.transcript === transcript && p.model === model && p.version === "full")!;
  const full = version === "baseline" ? await restore(fullPlay, memories) : undefined;
  const label = transcript.name + "/" + model.id + "/";
  if (full) {
    data.completed.push(label + "full");
  }
  const other = await restore(opponent, memories);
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

async function saveUsage(raw: string, data: Evidence, spend: SpendTracker) {
  const records = await spend.takeUsage();
  if (records.length) {
    data.usage = data.usage.concat(records);
    await save(join(raw, "usage.json"), data.usage);
  }
}

async function judgeRemaining(
  data: Evidence,
  context: { provider: TextProvider; model: ModelInfo; raw: string; spent: () => number; spend: SpendTracker },
) {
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
    const answer = await withUsage(context.model.id, data.targets[index]!.opponent, () =>
      judge(context, data.pairs[index]!.pair as Pair),
    );
    data.judgments.push({ index, spent: context.spent(), swapped: orderPair(data.seed, index), answer });
    await saveUsage(context.raw, data, context.spend);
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
  const memories = new Map<string, Promise<MemoryVersion[]>>();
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
        await playComparison(opponent, { plays, data, memories });
      }
    },
  });
  const state: SavedRun = {
    configFile: relative(root, options.configFile),
    configHash: hash([options.configHash, config, seed]),
    budget: config.budget,
    seed,
    source,
    embedder: metadata.embedder,
    transcripts: transcripts.map((t) => t.hash),
    repliesHash: hash(data.replies),
    estimate,
    noteBudgets,
    replyCost: play.cost,
    judgeCost: zeroCost(),
    judging: false,
  };
  const session = { slug, raw, report, config, transcripts, state, data, print };
  data.usage = await spend.takeUsage();
  try {
    await Promise.all([
      save(join(raw, "usage.json"), data.usage),
      save(join(raw, "replies.json"), data.replies),
      save(join(raw, "pairs.json"), { seed, pairs: data.pairs }),
      save(join(raw, "judgments.json"), data.judgments),
    ]);
    if (!play.stopped) {
      await save(join(raw, "state.json"), state);
    }
  } catch (error) {
    return finish(session, {
      complete: false,
      failure: play.failure ?? { error, reason: "Could not save raw results." },
    });
  }
  if (play.stopped) {
    return finish(session, { complete: false, failure: play.failure, stopReason: "Budget reached." });
  }
  if (!ready) {
    return finish(session, {
      complete: true,
      stopReason: `Judge ${config.judge} needs calibration. Run \`pnpm eval calibrate --judge ${config.judge} --run ${slug}\`, then \`pnpm eval run --resume ${slug}\`.`,
    });
  }
  return judgeRun(session, {
    provider,
    model: judgeModel,
    wallet,
    spend,
    budget: config.budget - (play.cost.actual ?? 0),
  });
}

interface Evaluation {
  slug: string;
  raw: string;
  report: string;
  config: RunConfig;
  transcripts: Transcript[];
  state: SavedRun;
  data: Evidence;
  print: Services["print"];
}

function pendingPairs(data: Evidence) {
  const pending = data.pairs.slice(data.judgments.length);
  return data.targets[data.judgments.length]?.opponent === "baseline" || results(data, true).ablations ? pending : [];
}

async function judgeRun(
  session: Evaluation,
  options: ReturnType<typeof paid> & { model: ModelInfo; spend: SpendTracker; budget: number },
) {
  const { data, raw, state } = session;
  const { provider, model, wallet, spend, budget } = options;
  if (!pendingPairs(data).length) {
    return finish(session, { complete: true });
  }
  if (budget <= 0 || wallet.stopAtBudget()) {
    return finish(session, { complete: true, stopReason: "Budget reached." });
  }
  const before = wallet.spent();
  const previous = state.judgeCost;
  const spent = () => previous.spent + (wallet.spent() - before);
  const file = join(raw, "state.json");
  await save(file, { ...state, judging: true });
  const judging = await phase({
    spend,
    wallet,
    budget,
    work: () => judgeRemaining(data, { provider, model, raw, spent, spend }),
  });
  const { cost } = judging;
  await saveUsage(raw, data, spend);
  state.judgeCost = {
    spent: previous.spent + cost.spent,
    actual: previous.actual === undefined || cost.actual === undefined ? undefined : previous.actual + cost.actual,
    fallback: previous.fallback || cost.fallback,
  };
  state.judging = false;
  await save(file, state);
  return finish(session, {
    complete: true,
    failure: judging.failure,
    stopReason: judging.stopped ? "Budget reached." : undefined,
  });
}

async function finish(
  session: Evaluation,
  outcome: { complete: boolean; stopReason?: string; failure?: { error: unknown; reason: string } },
) {
  const { slug, raw, report, config, transcripts, state, data, print } = session;
  const scores = results(data, outcome.complete);
  let failure = outcome.failure;
  try {
    await save(join(raw, "comparisons.json"), scores.comparisons);
  } catch (error) {
    failure ??= { error, reason: "Could not save comparisons." };
  }
  await save(
    report,
    renderReport({
      ...state,
      ...scores,
      date: slug.slice(0, 10),
      config,
      transcripts,
      replies: data.replies,
      usage: data.usage,
      completed: data.completed,
      stopReason: failure?.reason ?? outcome.stopReason,
    }),
  );
  print("Report saved in reports/" + slug + ".md");
  if (failure) {
    throw failure.error;
  }
  return { report, estimate: state.estimate };
}

function restoreEvidence(saved: Awaited<ReturnType<typeof readRun>>) {
  const { state, transcripts, replies, pairs, judgments } = saved;
  const data = evidence(state.seed);
  const full = new Map<string, Reply>();
  const completed = new Set<string>();
  for (const reply of replies) {
    const { story, model, index, version } = reply;
    const key = story + "/" + model + "/" + index;
    completed.add(story + "/" + model + "/" + version);
    if (version === "full") {
      full.set(key, reply);
    } else {
      const first = full.get(key);
      const transcript = transcripts.find((t) => t.name === story);
      if (!first || !transcript?.probes[index]) {
        throw new EvalError("Invalid saved reply order.");
      }
      data.compare(transcript, first, reply);
    }
  }
  if (judgments.length > 0) {
    const changed = data.pairs.findIndex((entry, index) => hash(entry) !== hash(pairs[index]));
    if (changed !== -1 || data.pairs.length !== pairs.length) {
      const story = data.pairs[changed]?.story ?? pairs[changed]?.story ?? "unknown";
      throw new EvalError("Changed transcript: " + story + ".");
    }
  }
  return { ...data, judgments, replies, completed: [...completed] };
}

/** Resume only the judge phase. A new approval and budget cover this invocation's outstanding pairs. */
export async function resume(options: Services & { slug: string; budget?: number }) {
  const { root, print, spend } = options;
  const slug = checked(RunName, options.slug, "run name");
  const raw = join(root, ".out", slug);
  const report = join(root, "reports", slug + ".md");
  const saved = await readRun({ root, raw, embedder: options.embedder.model });
  const { config, transcripts, state } = saved;
  if (state.source !== (await appSourceHash())) {
    throw new EvalError("The app source hash changed.");
  }
  const data = restoreEvidence(saved);
  await save(join(raw, "pairs.json"), { seed: state.seed, pairs: data.pairs });
  data.usage = await previousUsage(raw);
  await requireCalibration(root, config.judge);
  const budget = options.budget ?? config.budget;
  const { provider, wallet } = paid(options, budget);
  const model = findModel(await provider.listModels(), config.judge);
  const pairs = pendingPairs(data);
  const estimate = pairs.reduce((sum, entry) => sum + estimateSavedPair(model, entry.pair as Pair), 0);
  print(`Estimated cost USD ${estimate.toFixed(6)} for ${pairs.length} remaining judgments. Budget USD ${budget}.`);
  if (!(await options.confirm())) {
    return undefined;
  }
  await judgeRun(
    { slug, raw, report, config, transcripts, state, data, print },
    { provider, wallet, model, spend, budget },
  );
  return { report, estimate };
}
