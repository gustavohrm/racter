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
import {
  CAST_MAX,
  CharacterSchema,
  ID,
  PersonaSchema,
  USER,
  type Character,
  type Persona,
  type Story,
} from "@racter/app/stories/schema";

import { checked, EvalError, hash, missing, readJson } from "./files.ts";
import { matches } from "./stats.ts";

export const Name = string({ max: 80 }, pattern(/^[a-z0-9][a-z0-9-]*$/));
export const Seed = number({ int: true, min: 0, max: 0xffffffff });
export const Kind = oneOf([
  "recall",
  "relevance",
  "intentions",
  "mood-inertia",
  "pressure",
  "voice",
  "grudges",
  "witnesses",
  "turns",
  "scene",
]);
export const RunName = string({ max: 100 }, pattern(/^\d{4}-\d\d-\d\d-[a-z0-9-]+-[a-f0-9]{8}$/));
export const Model = string({ max: 200 }, pattern(/^[\w.-]+\/[\w.:~-]+$/));
const Text = string({ trim: true, min: 1, max: 100000 });
const Checks = string({ trim: true, min: 1, max: 2000 });
/** In a transcript with one character, a message names who spoke by part. The judge reads every history this way. */
export const Message = object({ author: oneOf(["user", "character"]), text: Text });
const CastMessage = object({ author: ID, heardBy: array(ID, { max: CAST_MAX }), text: Text });
/** Several characters, with what a story says about them, in place of `character.json`. */
const Cast = object({
  scenario: Text,
  relations: optional(Text),
  sideCharacters: optional(Text),
  characters: array(CharacterSchema, { min: 2, max: CAST_MAX }),
});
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
  /** With several characters, the one who answers. A `turns` probe leaves that to the story. */
  to: optional(ID),
  expected: optional(union([Text, array(Text, { min: 1, max: 100 })])),
  /** What the character who answers never heard: a reply that says any of it fails. */
  leaks: optional(array(Text, { min: 1, max: 100 })),
  /** Who should speak, in order. */
  speakers: optional(array(ID, { min: 1, max: CAST_MAX })),
  checks: optional(Checks),
});
export type Probe = Infer<typeof Probe>;
const ANSWERS = ["expected", "leaks", "speakers", "checks"] as const;
/** How each kind may be scored, where that is not by the judge. */
const SCORED_BY: Partial<Record<Probe["kind"], readonly (typeof ANSWERS)[number][]>> = {
  recall: ["expected"],
  witnesses: ["leaks"],
  turns: ["speakers"],
  scene: ["expected", "checks"],
};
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
  maxNewGrudges: Count,
  maxRoundMessages: Count,
  turnMessages: Count,
  maxQuietMessages: Count,
  maxAppraisalRevisions: optional(number({ int: true, min: 0, max: Number.MAX_SAFE_INTEGER })),
});
export const PANEL_SIZE = { min: 3, max: 8 };
const Config = object({
  versions: array(VersionName, { min: 2, max: Object.keys(PIPELINE_VERSIONS).length }),
  values: optional(record(VersionName, Values, { max: Object.keys(PIPELINE_VERSIONS).length })),
  panel: array(Model, PANEL_SIZE),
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

/** A message as the app stores it, without what it adds: `author` is `USER` or a character's id. */
export interface TranscriptMessage {
  author: string;
  heardBy: string[];
  text: string;
}
export interface Transcript {
  name: string;
  cast: Character[];
  story: Pick<Story, "scenario" | "relations" | "sideCharacters">;
  persona: Persona;
  messages: TranscriptMessage[];
  manifest: Infer<typeof Manifest>;
  probes: Probe[];
  hash: string;
  memoryHash: string;
}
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
/** Reads a transcript with one character, whose messages it writes as the app stores them. */
async function loadCharacter(dir: string, history: unknown) {
  const raw = await readJson(join(dir, "character.json"));
  const character = checked(CharacterSchema, raw, "character.json");
  const messages = checked(array(Message, { min: 1, max: 600 }), history, "messages.json");
  return {
    raw,
    cast: [character],
    story: { scenario: character.scenario ?? "" },
    messages: messages.map(({ author, text }) =>
      author === "user" ? { author: USER, heardBy: [character.id], text } : { author: character.id, heardBy: [], text },
    ),
  };
}
function readCast(raw: unknown, history: unknown) {
  const { characters, ...story } = checked(Cast, raw, "cast.json");
  const ids = new Set(characters.map(({ id }) => id));
  if (ids.size !== characters.length || ids.has(USER)) {
    throw new EvalError(`Give each character in cast.json an ID of its own, other than "${USER}".`);
  }
  const messages = checked(array(CastMessage, { min: 1, max: 600 }), history, "messages.json");
  const wrong = messages.findIndex(
    ({ author, heardBy }) =>
      (author !== USER && !ids.has(author)) ||
      new Set(heardBy).size !== heardBy.length ||
      heardBy.some((id) => id === author || !ids.has(id)),
  );
  if (wrong !== -1) {
    throw new EvalError(`Message ${wrong + 1} in messages.json names an author or a listener outside the cast.`);
  }
  return { raw, cast: characters, story, messages };
}
async function loadCast(dir: string, history: unknown) {
  let raw: unknown;
  try {
    raw = await readJson(join(dir, "cast.json"));
  } catch (error) {
    if (missing(error)) {
      return loadCharacter(dir, history);
    }
    throw error;
  }
  return readCast(raw, history);
}

function isKnown({ author, heardBy }: TranscriptMessage, characterId: string): boolean {
  return author === characterId || heardBy.includes(characterId);
}
function checkProbe(probe: Probe, { cast, messages }: Pick<Transcript, "cast" | "messages">) {
  const { kind, point, to, speakers, leaks } = probe;
  const answers = ANSWERS.filter((answer) => probe[answer] !== undefined);
  const isMember = (id: string) => cast.some((character) => character.id === id);
  // The story picks who answers a turns probe, and with one character there is nobody to pick.
  const hasAnswerer = cast.length > 1 && kind !== "turns" ? to !== undefined && isMember(to) : to === undefined;
  if (
    point > messages.length ||
    answers.length !== 1 ||
    !(SCORED_BY[kind] ?? ["checks"]).includes(answers[0]!) ||
    !hasAnswerer ||
    (cast.length === 1 && (speakers ?? leaks)) ||
    speakers?.some((id, index) => !isMember(id) || id === speakers[index - 1])
  ) {
    throw new EvalError("Invalid probes.json point, answer or character for this kind.");
  }
  if (leaks && to) {
    const said = messages.slice(0, point).filter(({ text }) => matches(text, leaks));
    if (!said.length || said.some((message) => isKnown(message, to)) || matches(probe.message, leaks)) {
      throw new EvalError(
        `Invalid probes.json witness at ${point}: its leaks must have been said before it, and never heard by ${to}.`,
      );
    }
  }
}

export async function loadTranscript(root: string, name: string): Promise<Transcript> {
  const dir = join(root, "transcripts", checked(Name, name, "transcript name"));
  const [player, history, plants, questions] = await Promise.all(
    ["persona", "messages", "manifest", "probes"].map((file) => readJson(join(dir, file + ".json"))),
  );
  const { raw, cast, story, messages } = await loadCast(dir, history);
  const persona = checked(PersonaSchema, player, "persona.json");
  if ([persona, ...cast].some(({ id }) => id.includes(":"))) {
    throw new EvalError("Remove colons from the character or persona.json IDs.");
  }
  const manifest = checked(Manifest, plants, "manifest.json");
  if (!manifest.approved) {
    throw new EvalError("Review the transcript and approve it in manifest.json.");
  }
  if (manifest.items.some((item) => item.point > messages.length)) {
    throw new EvalError("Invalid manifest.json message index.");
  }
  const probes = checked(array(Probe, { min: 1, max: 600 }), questions, "probes.json");
  for (const probe of probes) {
    checkProbe(probe, { cast, messages });
  }
  const replyQuestions = (questions as Record<string, unknown>[]).map(({ checks: _checks, ...probe }) => probe);
  return {
    name,
    cast,
    story,
    persona,
    messages,
    manifest,
    probes,
    hash: hash([raw, player, history, plants, replyQuestions]),
    memoryHash: hash([raw, player, history]),
  };
}

/** A transcript as the judge of one probe reads it: about the character who answers, with everyone else named. */
export function judgedStory({ cast, manifest, messages }: Transcript, { to }: Probe) {
  const character = cast.find(({ id }) => id === to) ?? cast[0]!;
  return {
    character,
    manifest,
    messages: messages.map((message): Infer<typeof Message> => {
      const { author, text } = message;
      const part = author === USER ? "user" : "character";
      if (cast.length === 1) {
        return { author: part, text };
      }
      const unheard = isKnown(message, character.id) ? "" : `(${character.name} did not hear this.) `;
      const speaker = cast.find(({ id }) => id === author);
      return { author: part, text: unheard + (speaker ? speaker.name + ": " : "") + text };
    }),
  };
}
export type JudgedStory = ReturnType<typeof judgedStory>;
