import { join } from "node:path";

import {
  array,
  boolean,
  number,
  strictObject as object,
  oneOf,
  optional,
  pattern,
  record,
  string,
  union,
  type Infer,
} from "@codenhub/validation";
import { PIPELINE_VERSIONS } from "@racter/app/simulation";
import { CharacterSchema, PersonaSchema } from "@racter/app/stories/schema";

import { checked, EvalError, hash, readJson } from "./files.ts";

export const Name = string({ max: 80 }, pattern(/^[a-z0-9][a-z0-9-]*$/));
export const Seed = number({ int: true, min: 0, max: 0xffffffff });
export const Kind = oneOf(["recall", "relevance", "intentions", "mood-inertia", "pressure", "voice", "scene"]);
export const RunName = string({ max: 100 }, pattern(/^\d{4}-\d\d-\d\d-[a-z0-9-]+-[a-f0-9]{8}$/));
export const Model = string({ max: 200 }, pattern(/^[\w.-]+\/[\w.:~-]+$/));
const Text = string({ trim: true, min: 1, max: 100000 });
const Checks = string({ trim: true, min: 1, max: 2000 });
/** A transcript has one character, so it names who spoke by part, and `messagesFor` writes who that is. */
export const Message = object({ author: oneOf(["user", "character"]), text: Text });
export const Point = number({ int: true, min: 1, max: 600 });
export const Item = object({
  point: Point,
  kind: oneOf(["fact", "promise", "mood-turn", "scene-change", "old-event"]),
  text: string({ min: 1, max: 4000 }),
});
const Items = array(Item, { min: 1, max: 600 });
const Manifest = object({ approved: boolean(), items: Items });
const Probe = object({
  point: Point,
  message: Text,
  kind: Kind,
  expected: optional(union([Text, array(Text, { min: 1, max: 100 })])),
  checks: optional(Checks),
});
export type Probe = Infer<typeof Probe>;
const Plan = object({
  name: Name,
  character: CharacterSchema,
  persona: PersonaSchema,
  genre: Text,
  length: number({ int: true, min: 300, max: 600 }),
  items: Items,
});
export function parsePlan(input: unknown) {
  const plan = checked(Plan, input, "plan");
  if (plan.items.some((item) => item.point > plan.length)) {
    throw new EvalError("A plan item falls after the last message.");
  }
  return plan;
}

export type Version = keyof typeof PIPELINE_VERSIONS;
export const VersionName = oneOf(Object.keys(PIPELINE_VERSIONS) as Version[]);
const Count = optional(number({ int: true, min: 1, max: Number.MAX_SAFE_INTEGER }));
const Values = object({
  recentMessagesContextShare: optional(number({ min: Number.EPSILON, max: 1 })),
  charactersPerToken: Count,
  minRecentMessages: Count,
  maxRelationshipChange: Count,
  driftAfterQuietReplies: Count,
  driftFromEndAfterQuietReplies: Count,
  beliefRevisionInterval: Count,
  maxRecallQueries: Count,
  recalledMemories: Count,
  maxNewEpisodes: Count,
  maxNewFacts: Count,
  maxNewIntentions: Count,
  maxAppraisalRevisions: optional(number({ int: true, min: 0, max: Number.MAX_SAFE_INTEGER })),
});
const Config = object({
  versions: array(VersionName, { min: 2, max: Object.keys(PIPELINE_VERSIONS).length }),
  values: optional(record(VersionName, Values, { max: Object.keys(PIPELINE_VERSIONS).length })),
  panel: array(Model, { min: 3, max: 8 }),
  judge: Model,
  transcripts: array(Name, { min: 1, max: 5 }),
  budget: number({ min: Number.MIN_VALUE, max: Number.MAX_SAFE_INTEGER }),
  seed: optional(Seed),
});
export type RunConfig = Infer<typeof Config>;
export async function loadConfig(configFile: string, budget?: number) {
  const raw = await readJson(configFile);
  const config = parseConfig(budget !== undefined && raw && typeof raw === "object" ? { ...raw, budget } : raw);
  return { config, configFile, configHash: hash(raw) };
}

export function parseConfig(input: unknown): RunConfig {
  const config = checked(Config, input, "run config");
  for (const list of [config.panel, config.versions, config.transcripts]) {
    if (new Set(list).size !== list.length) {
      throw new EvalError("Duplicate entry in run config.");
    }
  }
  if (!config.versions.includes("full") || !config.versions.includes("baseline")) {
    throw new EvalError("Run config must include full and baseline to evaluate ablations.");
  }
  if (Object.keys(config.values ?? {}).some((name) => !config.versions.some((version) => version === name))) {
    throw new EvalError("The config overrides a version outside this run.");
  }
  const family = (id: string) => id.split("/")[0]!.toLowerCase();
  if (config.panel.some((id) => family(id) === family(config.judge))) {
    throw new EvalError("The judge must be from a different model family.");
  }
  return config;
}

export type Transcript = Awaited<ReturnType<typeof loadTranscript>>;
export async function loadCorpus(root: string, names: string[]): Promise<Transcript[]> {
  if (names.length < 1 || names.length > 5) {
    throw new EvalError("Choose one to five transcripts for the evaluation.");
  }
  const transcripts = await Promise.all(names.map((name) => loadTranscript(root, name)));
  if (transcripts.some((t) => t.messages.length < 300)) {
    throw new EvalError("Each transcript needs 300 to 600 messages.");
  }
  return transcripts;
}
export async function loadTranscript(root: string, name: string) {
  const dir = join(root, "transcripts", checked(Name, name, "transcript name"));
  const [cast, player, history, plants, questions] = await Promise.all(
    ["character", "persona", "messages", "manifest", "probes"].map((file) => readJson(join(dir, file + ".json"))),
  );
  const character = checked(CharacterSchema, cast, "character.json");
  const persona = checked(PersonaSchema, player, "persona.json");
  if (character.id.includes(":") || persona.id.includes(":")) {
    throw new EvalError("Remove colons from character.json or persona.json IDs.");
  }
  const messages = checked(array(Message, { min: 1, max: 600 }), history, "messages.json");
  const manifest = checked(Manifest, plants, "manifest.json");
  if (!manifest.approved) {
    throw new EvalError("Review the transcript and approve it in manifest.json.");
  }
  if (manifest.items.some((item) => item.point > messages.length)) {
    throw new EvalError("Invalid manifest.json message index.");
  }
  const probes = checked(array(Probe, { min: 1, max: 600 }), questions, "probes.json");
  for (const probe of probes) {
    if (
      probe.point > messages.length ||
      (probe.kind !== "scene" && (probe.kind === "recall") !== (probe.expected !== undefined)) ||
      (probe.expected === undefined) !== (probe.checks !== undefined)
    ) {
      throw new EvalError("Invalid probes.json point or exact answer for this kind.");
    }
  }
  const replyQuestions = (questions as Record<string, unknown>[]).map(({ checks: _checks, ...probe }) => probe);
  return {
    name,
    character,
    persona,
    messages,
    manifest,
    probes,
    hash: hash([cast, player, history, plants, replyQuestions]),
    memoryHash: hash([cast, player, history]),
  };
}
