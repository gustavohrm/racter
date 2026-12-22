import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { ProviderError } from "@racter/app/ai/types";
import { createTransformersEmbedder } from "@racter/app/memory/transformers";

import { Model, RunName, loadConfig, loadCorpus } from "./data.ts";
import { draft } from "./draft.ts";
import { checked, EvalError, missing, readJson, safe } from "./files.ts";
import { calibrate, Pairs, sampleRun, serializePair, type Choice, type Pair } from "./judge.ts";
import { cleanCache } from "./memory.ts";
import { withRetries } from "./retry.ts";
import { findModel, resume, run } from "./run.ts";
import { trackSpend, describeSpending } from "./spend.ts";

const ROOT = resolve(import.meta.dirname, "..");
const USAGE = [
  "pnpm eval run --config FILE [--budget USD] [--yes]    Save replies and judge them if calibrated.",
  "pnpm eval run --resume SLUG [--budget USD] [--yes]    Judge remaining pairs with a fresh judging budget.",
  "pnpm eval calibrate --judge VENDOR/MODEL (--pairs FILE | --run SLUG)    Score 30 or more blind pairs.",
  "pnpm eval draft --plan FILE --model VENDOR/MODEL    Generate an unapproved transcript.",
  "pnpm eval clean    Delete generated memory snapshots without making paid requests.",
  "Set OPENROUTER_API_KEY for paid commands. See apps/eval/README.md for formats.",
];
function print(line: string) {
  process.stdout.write(safe(line) + "\n");
}

function required(value: string | undefined, option: string): string {
  if (!value?.trim()) {
    throw new EvalError("Missing --" + option + ". See --help.");
  }
  return value;
}
function argumentsFor(args: string[]) {
  const [command, ...rest] = args;
  const value = { type: "string" } as const;
  const flag = { type: "boolean" } as const;
  if (command === "run") {
    const { values } = parseArgs({ args: rest, options: { config: value, resume: value, budget: value, yes: flag } });
    if (values.config !== undefined && values.resume !== undefined) {
      throw new EvalError("Choose either --config or --resume.");
    }
    const budget = values.budget === undefined ? undefined : Number(values.budget);
    if (
      budget !== undefined &&
      (!/^\d*\.?\d+$/.test(values.budget!) || !(budget > 0 && budget <= Number.MAX_SAFE_INTEGER))
    ) {
      throw new EvalError("Use a positive decimal USD amount for --budget.");
    }
    if (values.resume !== undefined) {
      return { command, slug: checked(RunName, values.resume, "run name"), budget, yes: values.yes } as const;
    }
    return { command, config: required(values.config, "config"), budget, yes: values.yes } as const;
  }
  if (command === "calibrate") {
    const { values } = parseArgs({ args: rest, options: { judge: value, pairs: value, run: value } });
    if (values.run !== undefined && values.pairs !== undefined) {
      throw new EvalError("Choose either --pairs or --run.");
    }
    const pairs =
      values.run === undefined
        ? required(values.pairs, "pairs")
        : resolve(ROOT, ".out", checked(RunName, values.run, "run name"), "pairs.json");
    return {
      command,
      model: checked(Model, required(values.judge, "judge"), "judge"),
      pairs,
      fromRun: values.run !== undefined,
    } as const;
  }
  if (command === "draft") {
    const { values } = parseArgs({ args: rest, options: { model: value, plan: value } });
    return {
      command,
      model: checked(Model, required(values.model, "model"), "model"),
      plan: required(values.plan, "plan"),
    } as const;
  }
  throw new EvalError("Unknown command. See --help.");
}

async function execute(args: string[]) {
  if (args.length === 1 && args[0] === "clean") {
    print(`Removed ${await cleanCache(ROOT)} cached memory files.`);
    return;
  }
  const input = argumentsFor(args);
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    throw new EvalError("Set OPENROUTER_API_KEY before making paid requests.");
  }
  const { createOpenRouterProvider } = await import("@racter/app/ai/openrouter");
  const spend = trackSpend(key, fetch);
  const router = createOpenRouterProvider({
    getKey: async () => key,
    fetch: spend.fetch,
  });
  const provider = input.command === "run" ? router : withRetries(router, spend);
  let terminal: ReturnType<typeof createInterface> | undefined;
  async function question(text: string) {
    terminal ??= createInterface({ input: process.stdin, output: process.stdout });
    return (await terminal.question(text)).trim().toLowerCase();
  }
  async function ask(pair: Pair): Promise<Choice> {
    print(serializePair(pair));
    for (;;) {
      // Wait for a valid choice before showing the next pair.
      // oxlint-disable-next-line no-await-in-loop
      const choice = await question("A, B or tie? ");
      if (choice === "a") {
        return "A";
      }
      if (choice === "b") {
        return "B";
      }
      if (choice === "tie") {
        return "tie";
      }
    }
  }
  try {
    if (input.command === "run") {
      const embedder = createTransformersEmbedder({ modelPath: resolve(ROOT, "../../.cache/models") });
      const services = {
        spend,
        root: ROOT,
        provider,
        embedder,
        print,
        confirm: async () => input.yes === true || (await question("Continue? [y/N] ")) === "y",
      };
      if (input.slug !== undefined) {
        await resume({ ...services, slug: input.slug, budget: input.budget });
      } else {
        const settings = await loadConfig(resolve(input.config), input.budget);
        await run({
          ...services,
          ...settings,
          transcripts: await loadCorpus(ROOT, settings.config.transcripts),
          now: () => new Date(),
        });
      }
      return;
    }
    await spend.start();
    try {
      if (input.command === "draft") {
        const plan = await readJson(input.plan);
        const model = findModel(await provider.listModels(), input.model);
        await draft({ root: ROOT, provider, model, plan });
        print("Draft saved. Review the manifest, write probes and approve the transcript before running.");
        return;
      }
      const raw = await readJson(input.pairs);
      const sample = input.fromRun ? sampleRun(raw) : { pairs: checked(Pairs, raw, "pairs file (at least 30 pairs)") };
      const model = findModel(await provider.listModels(), input.model);
      const result = await calibrate({ root: ROOT, provider, model, ...sample, ask });
      print(
        `Agreement ${result.matched}/${result.total} excluding human ties. Calibration ${result.passed ? "passed" : "failed"}.`,
      );
      if (!result.passed) {
        process.exitCode = 1;
      }
    } finally {
      print(describeSpending(await spend.finish()));
    }
  } finally {
    terminal?.close();
  }
}

export async function main(args: string[]): Promise<void> {
  if (args.includes("--help") || !args.length) {
    print(USAGE.join("\n"));
    return;
  }
  try {
    await execute(args);
  } catch (error) {
    let message = "Evaluation failed. Check input files, the local embedding model and output permissions.";
    if (error instanceof EvalError) {
      message = error.message;
    } else if (error instanceof ProviderError) {
      message = "OpenRouter request failed (" + error.kind + ").";
    } else if (missing(error)) {
      message = "Missing input file. Check the paths in the command and transcript directory.";
    } else if (error instanceof TypeError) {
      message = "Invalid arguments. See --help.";
    }
    process.stderr.write(safe(message + "\n"));
    process.exitCode = 1;
  }
}
