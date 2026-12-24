import { join, resolve } from "node:path";

import {
  array,
  boolean,
  number,
  optional,
  pattern,
  strictObject as object,
  string,
  type Infer,
} from "@codenhub/validation";

import { Kind, Model, Name, PANEL_SIZE, Seed, VersionName, loadConfig, loadTranscript } from "./data.ts";
import { checked, EvalError, hash, missing, readJson } from "./files.ts";
import { RunPairs, Verdict, orderPair } from "./judge.ts";

const Digest = string({ min: 64, max: 64 }, pattern(/^[a-f0-9]{64}$/));
const Amount = number({ min: 0, max: Number.MAX_SAFE_INTEGER });
const Cost = object({ spent: Amount, actual: optional(Amount), fallback: boolean() });
const State = object({
  configFile: string({ min: 1, max: 32767 }),
  configHash: Digest,
  budget: number({ min: Number.MIN_VALUE, max: Number.MAX_SAFE_INTEGER }),
  seed: Seed,
  source: Digest,
  embedder: string({ min: 1, max: 200 }),
  transcripts: array(Digest, { min: 1, max: 5 }),
  repliesHash: Digest,
  estimate: Amount,
  noteBudgets: array(object({ model: Model, characters: Amount }), PANEL_SIZE),
  replyCost: Cost,
  judgeCost: Cost,
  judging: boolean(),
});
export type SavedRun = Infer<typeof State>;
const Replies = array(
  object({
    story: Name,
    index: number({ int: true, min: 0, max: 599 }),
    model: Model,
    kind: Kind,
    version: VersionName,
    text: string({ max: 100000 }),
    isFiltered: boolean(),
    isStopped: boolean(),
    correct: optional(boolean()),
    speakers: optional(array(string({ min: 1, max: 64 }), { max: 100 })),
    queries: optional(array(string({ max: 10000 }), { max: 100 })),
  }),
  { min: 1, max: 100000 },
);
const Judgments = array(
  object({
    index: number({ int: true, min: 0, max: 99999 }),
    swapped: boolean(),
    answer: Verdict,
    spent: Amount,
  }),
  { max: 100000 },
);

async function saved(file: string) {
  try {
    return await readJson(file);
  } catch (error) {
    if (missing(error)) {
      throw new EvalError("No saved run state or missing evidence. Complete the reply phase before resuming.");
    }
    throw error;
  }
}

export async function readRun(options: { root: string; raw: string; embedder: string }) {
  const { root, raw, embedder } = options;
  const state = checked(State, await saved(join(raw, "state.json")), "saved run state");
  if (state.embedder !== embedder) {
    throw new EvalError("The embedding model changed.");
  }
  let settings;
  try {
    settings = await loadConfig(resolve(root, state.configFile), state.budget);
  } catch {
    throw new EvalError("The original run config is missing or invalid.");
  }
  const { config, configHash } = settings;
  if (hash([configHash, config, state.seed]) !== state.configHash) {
    throw new EvalError("The run config, judge or seed changed.");
  }
  const transcripts = await Promise.all(
    config.transcripts.map(async (name, index) => {
      let transcript;
      try {
        transcript = await loadTranscript(root, name);
      } catch {
        throw new EvalError("Missing or invalid transcript: " + name + ".");
      }
      if (transcript.hash !== state.transcripts[index]) {
        throw new EvalError("Changed transcript: " + name + ".");
      }
      return transcript;
    }),
  );
  const rawReplies = await saved(join(raw, "replies.json"));
  const replies = checked(Replies, rawReplies, "saved replies");
  const { seed, pairs } = checked(RunPairs, await saved(join(raw, "pairs.json")), "saved run pairs");
  const judgments = checked(Judgments, await saved(join(raw, "judgments.json")), "saved judgments");
  if (seed !== state.seed || hash(rawReplies) !== state.repliesHash) {
    throw new EvalError("Invalid saved replies or pair seed.");
  }
  if (
    judgments.length > pairs.length ||
    judgments.some((entry, index) => entry.index !== index || entry.swapped !== orderPair(seed, index))
  ) {
    throw new EvalError("Invalid saved judgment order.");
  }
  // A process killed between requests cannot supply a final usage reading.
  if (state.judging) {
    state.judgeCost = { spent: Math.max(state.judgeCost.spent, judgments.at(-1)?.spent ?? 0), fallback: true };
  }
  return { state, config, transcripts, replies, pairs, judgments };
}
