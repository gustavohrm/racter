import type { ModelInfo, TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import { isPinned } from "../memory/pins";
import type { MemoryEntryOf, MemoryVersion } from "../memory/schema";
import { EmbedderError, type Embedder } from "../memory/types";
import { isInForce, listDirectionsFor } from "../stories/directions";
import { MessageSchema, USER, type Direction, type Message, type Relationship, type Thoughts } from "../stories/schema";
import {
  DIRECTION_EARLIER_VERSIONS,
  MAX_APPRAISAL_TOOL_CALLS,
  MAX_ENTRIES_SHOWN,
  RECALLED_EARLIER_VALUES,
  RECALLED_EPISODES_WITH_SOURCES,
  RECALLED_SOURCE_CHARACTERS,
  type SimulationValues,
} from "./constants";
import { boundChange, createInitialEmotions, type Emotions } from "./emotions";
import { SimulationError } from "./errors";
import { foldMemory, listPins, listSearchableEntries, type CurrentMemory } from "./fold";
import { listHeldGrudges, listKnownGrudges, resolveGrudges } from "./grudges";
import { findPerson, nameOf, type StoryCast } from "./people";
import {
  composePrompt,
  writeAppraiseTask,
  writeBaselineReference,
  writeCheckTask,
  writeRecallTask,
  writeSpeakTask,
  type DirectionNote,
  type Moment,
  type PromptNotes,
  type RecalledNote,
} from "./prompts";
import { LATEST_MESSAGE_WEIGHT, rankMemories, type RankedMemory } from "./recall";
import { cleanRef, directionRef } from "./refs";
import { findSceneThrough } from "./replies";
import {
  appraisalSchemaFor,
  CheckAnswerSchema,
  RecallAnswerSchema,
  StoredAppraisalSchema,
  type Appraisal,
  type AppraisalAnswer,
} from "./schemas";
import { clip, createAppraisalTools } from "./tools";
import { fitsContext, recentMessageBudget, selectRecentMessages } from "./window";

/*
 * One reply, as docs/specs/simulation.md#a-reply lays it out: Recall, Appraise, Check, and Speak, or, for the
 * evaluation's baseline, one request with the memory in the prompt. Reflect runs afterwards, from the engine.
 */

/** The steps a run can turn off, for the evaluation's ablations. Each is on unless a run says otherwise. */
export interface PipelineSteps {
  /** Recall searches memory before Appraise. Off, Appraise works from the scene and intentions alone. */
  recall: boolean;
  /** Appraise decides before Speak writes. Off, Speak decides and writes at once, and Check cannot run. */
  appraise: boolean;
  /** Check reads the appraisal and may send it back once. */
  check: boolean;
  /** Appraise may call the tools, when the model supports them. */
  tools: boolean;
  /** Speak's instruction repeats the voice and the limits right before the reply. */
  repeatVoice: boolean;
  /** Emotions move at most one step per level per reply, and drift back toward temperament. */
  boundedEmotions: boolean;
}

/** Which design a reply runs: the pipeline, or the single request Simulation rejected, kept as a baseline. */
export type PipelineDesign = "pipeline" | "baseline";

export interface PipelineSettings {
  design: PipelineDesign;
  steps: PipelineSteps;
  values: SimulationValues;
}

/** A step before the reply, which the story shows as the character thinking. */
export type ThinkingStep = "catch-up" | "recall" | "appraise" | "check" | "revise";

export type PipelineEvent = { type: "thinking"; step: ThinkingStep } | { type: "text"; text: string };

export interface PipelineDependencies {
  provider: TextProvider;
  embedder: Embedder;
  ids: IdSource;
  now: () => number;
}

export interface PipelineInput {
  cast: StoryCast;
  model: ModelInfo;
  /** The messages the character heard or said, oldest first; they answer the last, or go on when it is theirs. */
  messages: readonly Message[];
  /** The character's memory, and the scene. */
  versions: readonly MemoryVersion[];
  /** Whether the character interrupts, as Turn decided. */
  isCuttingIn: boolean;
  /** The characters the reply is saved as heard by. */
  heardBy: readonly string[];
  settings: PipelineSettings;
  signal: AbortSignal | undefined;
  /** Told whether each use of the embedder worked, for the story's status. */
  onEmbedder: (hasFailed: boolean) => void;
}

/** How a reply ended. `stopped` replies keep what was written; nothing when nothing was. */
export type PipelineOutcome =
  | { kind: "finished"; message: Message }
  | { kind: "stopped"; message: Message | undefined };

const MAX_MESSAGE_TEXT = 100_000;
const MAX_THOUGHT_APPRAISAL = 10_000;
const MAX_THOUGHT_RECALLED = 2000;

/** The most of an appraisal's room its grudges may take. A reply moves one or two, which take far less. */
const MAX_THOUGHT_GRUDGES = MAX_THOUGHT_APPRAISAL / 2;

/**
 * Keeps an appraisal for the details panel and for Reflect, as JSON in the message's thoughts, shortened field by
 * field when it would not fit. Grudges are kept whole or, past their share, left out, and Reflect's own are used.
 */
export function serializeAppraisal(appraisal: Appraisal): string {
  const fitted = { ...appraisal };
  if (JSON.stringify(fitted.grudges ?? []).length > MAX_THOUGHT_GRUDGES) {
    delete fitted.grudges;
  }
  const textFields = ["notices", "feeling", "wants", "action", "changeCause", "mood"] as const;
  let json = JSON.stringify(fitted);
  while (json.length > MAX_THOUGHT_APPRAISAL) {
    const longest = textFields.reduce((a, b) => (fitted[a].length >= fitted[b].length ? a : b));
    fitted[longest] = clip(fitted[longest], Math.floor(fitted[longest].length / 2));
    json = JSON.stringify(fitted);
  }
  return json;
}

/**
 * Reads back the appraisal a reply's thoughts keep, for the details panel.
 *
 * @returns The appraisal, or `undefined` for a reply without one, such as one written by the baseline.
 */
export function parseAppraisal(thoughts: Thoughts | undefined): Appraisal | undefined {
  if (!thoughts?.appraisal) {
    return undefined;
  }
  try {
    const checked = StoredAppraisalSchema(JSON.parse(thoughts.appraisal));
    return checked.ok ? checked.value : undefined;
  } catch {
    // Thoughts are read from storage, which a hand edit or an older version may have written; text that is
    // not an appraisal shows as none.
    return undefined;
  }
}

/** A change to what the character feels toward one person. */
export interface RelationshipChange {
  person: string;
  relationshipChange: Relationship;
}

/** Every change an appraisal or a reflection proposes, the one toward the user's character first. */
export function listChanges({ relationshipChange, others = [] }: Pick<Appraisal, "relationshipChange" | "others">) {
  return [{ person: USER, relationshipChange }, ...others] satisfies RelationshipChange[];
}

/** The changes toward the rest of the cast, by id; a name that is nobody else's in it is dropped. */
export function findOthers(cast: StoryCast, others: NonNullable<AppraisalAnswer["others"]>): RelationshipChange[] {
  const found = new Map<string, RelationshipChange>();
  for (const { name, relationshipChange } of others) {
    const person = findPerson(cast, name);
    if (person && person !== USER && person !== cast.character.id && !found.has(person)) {
      found.set(person, { person, relationshipChange });
    }
  }
  return [...found.values()];
}

function findMoment({ cast, messages, isCuttingIn }: PipelineInput): Moment {
  const latest = messages.at(-1);
  if (!latest) {
    return { kind: "open" };
  }
  return latest.author === cast.character.id
    ? { kind: "go-on" }
    : { kind: "answer", to: nameOf(cast, latest.author), isCuttingIn };
}

function currentEmotions(memory: CurrentMemory, cast: StoryCast): Emotions {
  return memory.emotions?.entry ?? createInitialEmotions(cast.character.personality);
}

function openIntentions(memory: CurrentMemory) {
  return memory.intentions.filter(({ entry }) => entry.status === "open").map(({ entry }) => entry);
}

// The baseline's notes, in the order docs/specs/evaluation.md#versions gives: what is pinned, the scene, the emotional
// state, and the grudges, then the facts and open intentions, the beliefs, and the episodes, each kind newest first,
// until the next entry does not fit. Entries are measured by their text, headings aside; each kind keeps the order it
// was written in.
function selectBaselineMemory(
  memory: CurrentMemory,
  { budget, notes }: { budget: number; notes: PromptNotes },
): { facts: string[]; intentions: MemoryEntryOf<"intention">[]; beliefs: string[]; episodes: string[] } {
  const { scene, emotions, grudges = [], pinned = [] } = notes;
  let left =
    budget -
    (scene ? scene.place.length + scene.time.length + scene.situation.length + scene.present.join().length : 0) -
    (emotions?.mood.length ?? 0) -
    grudges.reduce((sum, { text, mends }) => sum + text.length + mends.length, 0) -
    pinned.join("").length;
  let isFull = false;
  function fill<T extends { text: string }>(entries: readonly T[]): T[] {
    const kept: T[] = [];
    for (let index = entries.length - 1; index >= 0 && !isFull; index--) {
      const entry = entries[index]!;
      if (entry.text.length > left) {
        isFull = true;
      } else {
        left -= entry.text.length;
        kept.push(entry);
      }
    }
    return kept.reverse();
  }
  const texts = (entries: readonly { text: string }[]) => entries.map(({ text }) => text);
  const facts = fill(memory.facts.map(({ entry }) => entry).filter((entry) => !isPinned(entry)));
  const intentions = fill(notes.intentions ?? []);
  const beliefs = fill(memory.beliefs.map(({ entry }) => entry));
  const episodes = fill(memory.episodes.map(({ entry }) => entry).filter((entry) => !isPinned(entry)));
  return { facts: texts(facts), intentions, beliefs: texts(beliefs), episodes: texts(episodes) };
}

async function embedQueries(
  embedder: Embedder,
  queries: readonly string[],
  input: PipelineInput,
): Promise<Float32Array[] | undefined> {
  try {
    const vectors = await embedder.embed(queries, input.signal);
    input.onEmbedder(false);
    return vectors;
  } catch (error) {
    input.signal?.throwIfAborted();
    if (error instanceof EmbedderError) {
      // Search by words still runs; the story's status says search by meaning is down.
      input.onEmbedder(true);
      return undefined;
    }
    throw error;
  }
}

/** How long ago something stopped being true, by the messages the character heard since. */
function writeUntil(messagesSince: number): string {
  return messagesSince === 0
    ? "until the latest message"
    : `until ${messagesSince} message${messagesSince === 1 ? "" : "s"} ago`;
}

/** What a character's directions said before, beside what they say now, for the appraisal alone. */
function writeDirectionHistory(directions: readonly Direction[], messages: readonly Message[]): DirectionNote[] {
  return directions.map(({ text, earlier = [] }) => ({
    text,
    earlier: earlier
      .slice(-DIRECTION_EARLIER_VERSIONS)
      .map(
        (version) =>
          `${writeUntil(messages.filter(({ createdAt }) => createdAt > version.until).length)}: ${version.text}`,
      ),
  }));
}

/** The directions an appraisal says it followed, each once, whatever else it answered with. */
function findFollowed(inForce: readonly { text: string }[], refs: readonly string[]): string[] {
  const texts = refs.flatMap((ref) => {
    const index = inForce.findIndex((_, at) => directionRef(at) === cleanRef(ref));
    return index < 0 ? [] : [inForce[index]!.text];
  });
  return [...new Set(texts)];
}

function writeRecalledNotes(
  ranked: readonly RankedMemory[],
  messages: readonly Message[],
  recent: readonly Message[],
): RecalledNote[] {
  const inRecent = new Set(recent.map(({ id }) => id));
  const byId = new Map(messages.map((message) => [message.id, message]));
  let withSources = 0;
  return ranked.map(({ item }) => {
    if ("earlier" in item) {
      const earlier = item.earlier.slice(-RECALLED_EARLIER_VALUES).map(({ text, untilMessageId }) => {
        return `${writeUntil(messages.filter(({ id }) => id > untilMessageId).length)}: ${text}`;
      });
      return { text: item.entry.text, sources: [], earlier };
    }
    if (item.entry.kind !== "episode" || withSources >= RECALLED_EPISODES_WITH_SOURCES) {
      return { text: item.entry.text, sources: [] };
    }
    const sources = item.entry.messageIds
      .filter((id) => !inRecent.has(id))
      .flatMap((id) => {
        const source = byId.get(id);
        return source ? [clip(source.text, RECALLED_SOURCE_CHARACTERS)] : [];
      })
      .slice(-2);
    if (sources.length > 0) {
      withSources++;
    }
    return { text: item.entry.text, sources };
  });
}

/**
 * Runs one reply up to the saved message: the steps before it, then Speak, streamed.
 *
 * @remarks
 * Yields a `thinking` event as each step before the reply starts, and `text` events as the reply streams. A
 * signal aborted before Speak ends the reply as stopped, with nothing saved; aborted during Speak, the reply is
 * saved with what was written and `isStopped`, as is a reply that reaches the length a message keeps, which ends
 * there, or the longest answer the model may give. A reply the provider's content filter ended is saved with `isFiltered`. Saving is the engine's.
 *
 * @throws {@link SimulationError} `simulation.pins-too-long`, before anything is asked, when what the user pinned
 * keeps the reply from fitting the model, {@link ProviderError} when a step fails, and {@link EmbedderError} never: search by meaning that cannot
 * run gives way to search by words.
 * @yields Each step before the reply as it starts, then the reply's text as it streams.
 */
export async function* runPipeline(
  deps: PipelineDependencies,
  input: PipelineInput,
): AsyncGenerator<PipelineEvent, PipelineOutcome> {
  const { cast, model, messages, settings, signal } = input;
  const { steps, values } = settings;
  const memory = foldMemory(input.versions);
  const summary = memory.summary?.entry;
  const recent = selectRecentMessages({
    messages,
    summaryThroughMessageId: summary?.throughMessageId,
    contextLength: model.contextLength,
    values,
  });
  const base = { cast, summary: summary?.text, recent };
  const moment = findMoment(input);
  const directions = listDirectionsFor(cast.story.directions, cast.character.id);
  const inForce = directions.filter(isInForce);
  const hasDirections = inForce.length > 0;
  const known = listKnownGrudges(memory);
  const sceneThrough = findSceneThrough(input.versions);
  const notes: PromptNotes = {
    scene: memory.scene?.entry,
    messagesSinceScene: messages.filter(({ id }) => id > sceneThrough).length,
    intentions: openIntentions(memory),
    grudges: listHeldGrudges(memory).map(({ entry }) => entry),
    emotions: currentEmotions(memory, cast),
    directions: inForce.map(({ text }) => ({ text })),
  };
  const pinned = listPins(memory).map(({ entry }) => entry.text);
  const withPins: PromptNotes = { ...notes, pinned };
  const fits = (stable: PromptNotes) =>
    fitsContext(composePrompt({ ...base, notes: stable, task: "" }), model.contextLength, values);
  if (pinned.length > 0 && !fits(withPins) && fits(notes)) {
    throw new SimulationError("simulation.pins-too-long");
  }

  let appraisal: Appraisal | undefined;
  /** The directions the appraisal followed. */
  let followed: string[] = [];
  let recalled: RecalledNote[] = [];
  let speakNotes: PromptNotes;
  let speakTask: string;

  if (settings.design === "baseline") {
    const { intentions, ...reference } = selectBaselineMemory(memory, {
      budget: recentMessageBudget(model.contextLength, values),
      notes: withPins,
    });
    speakNotes = { ...withPins, intentions, reference: writeBaselineReference(cast, reference) };
    speakTask = writeSpeakTask(cast, { moment, hasAppraisal: false, repeatsVoice: false });
  } else {
    if (steps.recall) {
      yield { type: "thinking", step: "recall" };
      const prompt = composePrompt({ ...base, notes, task: writeRecallTask(cast, moment, values.maxRecallQueries) });
      const answer = await deps.provider.generateObject({
        model,
        name: "recall",
        schema: RecallAnswerSchema,
        ...prompt,
        signal,
      });
      const queries = answer.queries
        .map((query) => query.trim())
        .filter(Boolean)
        .slice(0, values.maxRecallQueries);
      const latest = messages.at(-1)?.text.trim();
      const searches = latest ? [...queries, latest] : queries;
      // What is pinned is in front of them already, and takes no place from the rest.
      const items = listSearchableEntries(memory).filter(({ entry }) => !isPinned(entry));
      const ranked =
        searches.length && items.length
          ? rankMemories({
              items,
              queries: searches,
              weights: searches.map((_, index) => (index < queries.length ? 1 : LATEST_MESSAGE_WEIGHT)),
              queryVectors: await embedQueries(deps.embedder, searches, input),
              embedderModel: deps.embedder.model,
              messageIds: messages.map(({ id }) => id),
              limit: values.recalledMemories,
            })
          : [];
      recalled = writeRecalledNotes(ranked, messages, recent);
    }
    const recallNotes: PromptNotes = { ...withPins, recalled };
    // What Appraise and Check can open again is there too.
    const decisionNotes: PromptNotes = { ...recallNotes, grudges: known.map(({ entry }) => entry) };

    if (steps.appraise) {
      const hasTools = steps.tools && model.supports.tools;
      const tools = hasTools
        ? createAppraisalTools({ cast, messages, episodes: memory.episodes, embedder: deps.embedder })
        : undefined;
      const appraise = async (revision?: { appraisal: Appraisal; note: string }): Promise<Appraisal> => {
        const prompt = composePrompt({
          ...base,
          notes: { ...decisionNotes, directions: writeDirectionHistory(directions, messages) },
          task: writeAppraiseTask(cast, {
            moment,
            hasTools,
            hasDirections,
            maxNewGrudges: values.maxNewGrudges,
            revision,
          }),
        });
        const {
          others,
          grudges,
          directions: refs = [],
          ...decided
        } = await deps.provider.generateObject({
          model,
          name: "appraisal",
          schema: appraisalSchemaFor({ isOfSeveral: cast.others.length > 0, hasDirections }),
          ...prompt,
          ...(tools ? { tools, maxToolCalls: MAX_APPRAISAL_TOOL_CALLS } : {}),
          signal,
        });
        followed = findFollowed(inForce, refs);
        return {
          ...decided,
          ...(others ? { others: findOthers(cast, others) } : {}),
          // Settled here, so Check judges, Speak writes to, and Reflect applies the same moves.
          grudges: resolveGrudges(cast, {
            known,
            changes: grudges,
            limit: values.maxNewGrudges,
            ids: deps.ids,
          }),
        };
      };
      yield { type: "thinking", step: "appraise" };
      appraisal = await appraise();

      if (steps.check) {
        for (let revisions = 0; revisions < values.maxAppraisalRevisions; revisions++) {
          yield { type: "thinking", step: "check" };
          const facts = memory.facts
            .filter(({ entry }) => !isPinned(entry))
            .slice(-MAX_ENTRIES_SHOWN)
            .map(({ entry }) => entry.text);
          const prompt = composePrompt({
            ...base,
            notes: { ...decisionNotes, facts, appraisal },
            task: writeCheckTask(cast, { hasDirections }),
          });
          // Each check reads the appraisal the previous one sent back, so they run in turn.
          // oxlint-disable-next-line no-await-in-loop
          const verdict = await deps.provider.generateObject({
            model,
            name: "check",
            schema: CheckAnswerSchema,
            ...prompt,
            signal,
          });
          if (verdict.verdict === "ok") {
            break;
          }
          yield { type: "thinking", step: "revise" };
          // oxlint-disable-next-line no-await-in-loop
          appraisal = await appraise({ appraisal, note: verdict.note });
        }
      }
      if (steps.boundedEmotions) {
        // Speak writes to the change that will apply, and Reflect applies this same change from the thoughts, so
        // what the character says and what memory keeps never disagree.
        appraisal = {
          ...appraisal,
          relationshipChange: boundChange(appraisal.relationshipChange, values.maxRelationshipChange),
          ...(appraisal.others
            ? {
                others: appraisal.others.map(({ person, relationshipChange }) => ({
                  person,
                  relationshipChange: boundChange(relationshipChange, values.maxRelationshipChange),
                })),
              }
            : {}),
        };
      }
    }
    speakNotes = { ...recallNotes, appraisal };
    speakTask = writeSpeakTask(cast, {
      moment,
      hasAppraisal: appraisal !== undefined,
      repeatsVoice: steps.repeatVoice,
    });
  }

  const thoughts: Thoughts | undefined =
    appraisal || recalled.length
      ? {
          appraisal: appraisal ? serializeAppraisal(appraisal) : "",
          recalled: recalled.map(({ text }) => clip(text, MAX_THOUGHT_RECALLED)),
          ...(appraisal && hasDirections ? { directions: followed } : {}),
        }
      : undefined;
  const prompt = composePrompt({ ...base, notes: speakNotes, task: speakTask });
  let text = "";
  let isFiltered = false;
  const writeReply = (flags: { isStopped?: true; isFiltered?: true }): Message => {
    const message: Message = {
      id: deps.ids(),
      storyId: cast.story.id,
      author: cast.character.id,
      heardBy: [...input.heardBy],
      text,
      createdAt: deps.now(),
      ...flags,
      ...(thoughts ? { thoughts } : {}),
    };
    return MessageSchema(message).ok ? message : { ...message, thoughts: undefined };
  };
  let isCut = false;
  try {
    for await (const event of deps.provider.streamText({ model, ...prompt, signal })) {
      if (event.type === "text") {
        // A reply longer than storage keeps ends at the limit, as if stopped there, so the story shows exactly
        // what it saves; one that failed the schema would be lost entirely.
        const more = fitText(event.text, MAX_MESSAGE_TEXT - text.length);
        isCut = more.length < event.text.length;
        if (more) {
          text += more;
          yield { type: "text", text: more };
        }
        if (isCut) {
          break;
        }
      } else {
        isFiltered = event.reason === "content-filter";
        isCut = event.reason === "length";
      }
    }
  } catch (error) {
    if (signal?.aborted) {
      return { kind: "stopped", message: text ? writeReply({ isStopped: true }) : undefined };
    }
    throw error;
  }
  if (isCut) {
    return { kind: "stopped", message: writeReply({ isStopped: true }) };
  }
  return { kind: "finished", message: writeReply(isFiltered ? { isFiltered: true } : {}) };
}

/** At most `room` characters of `text`, never ending on half of a surrogate pair. */
function fitText(text: string, room: number): string {
  if (text.length <= room) {
    return text;
  }
  const cut = text.slice(0, Math.max(0, room));
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}
